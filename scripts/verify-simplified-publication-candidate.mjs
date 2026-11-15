import {createHash} from 'node:crypto'
import {existsSync,lstatSync,mkdtempSync,readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs'
import {dirname,resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
export const reviewedProducerCommit='c66a796900ad405df063d168e12427b8a067153b'
export const reviewedTarballSHA256='6be4a658db7cc048569b7afc325ea8ae8899bca2191782f25c81688f4b9e9df7'
export function validateReviewedPin(commit,sha,allowDirty=false){if(!allowDirty&&(commit!==reviewedProducerCommit||sha!==reviewedTarballSHA256))throw new Error('Candidate differs from the independently reviewed producer/artifact pin')}
export function validateCandidate(actualCommit,bytes,expectedCommit,expectedSHA){
 if(!/^[a-f0-9]{40}$/.test(expectedCommit)||actualCommit.trim()!==expectedCommit)throw new Error('Producer commit mismatch')
 if(!/^[a-f0-9]{64}$/.test(expectedSHA)||createHash('sha256').update(bytes).digest('hex')!==expectedSHA)throw new Error('Candidate artifact checksum mismatch')
}
function run(cwd,command,args,capture=false){const result=spawnSync(command,args,{cwd,encoding:'utf8',stdio:capture?'pipe':'inherit'});if(result.status!==0)throw new Error(`${command} failed (${result.status}): ${capture?result.stderr:''}`);return result.stdout??''}
export function packageDigest(root){const hash=createHash('sha256');function visit(dir){for(const name of readdirSync(dir).sort()){const path=join(dir,name),stat=lstatSync(path);if(stat.isDirectory())visit(path);else if(stat.isFile()){hash.update(path.slice(root.length+1)+'\0');hash.update(readFileSync(path));hash.update('\0')}else throw new Error('Candidate package contains a non-regular entry')}}visit(root);return hash.digest('hex')}
export function verify({source,producer,tarball,expectedCommit,expectedSHA,allowDirty=false,prepareOnly=false}){
 if(process.version!=='v24.22.1')throw new Error('Use the verified Node24.22.1 environment')
 const producerCommit=run(producer,'git',['rev-parse','HEAD'],true).trim(),bytes=readFileSync(tarball)
 validateReviewedPin(expectedCommit,expectedSHA,allowDirty)
 validateCandidate(producerCommit,bytes,expectedCommit,expectedSHA)
 const dirty=Boolean(run(producer,'git',['status','--porcelain','--','packages/hhc-web-client'],true).trim())
 if(dirty&&!allowDirty)throw new Error('Reviewed producer package source must be clean')
 const sourceCommit=run(source,'git',['rev-parse','HEAD'],true).trim(),sourceDirty=Boolean(run(source,'git',['status','--porcelain'],true).trim()),sourceHash=createHash('sha256')
 const destination=mkdtempSync(resolve(tmpdir(),'hhc-admin-simplified-candidate-'))
 const files=run(source,'git',['ls-files','-c','-o','--exclude-standard','-z'],true).split('\0').filter(Boolean).sort()
 for(const file of files){const from=resolve(source,file);if(!existsSync(from))continue;const stat=lstatSync(from);if(!stat.isFile())throw new Error('Consumer source must contain regular files');const copied=readFileSync(from),to=resolve(destination,file);mkdirSync(dirname(to),{recursive:true});writeFileSync(to,copied,{mode:stat.mode&0o777});sourceHash.update(file+'\0'+(stat.mode&0o777)+'\0');sourceHash.update(copied);sourceHash.update('\0')}
 const manifest=readFileSync(resolve(destination,'package.json')),lock=readFileSync(resolve(destination,'pnpm-lock.yaml'))
 if(JSON.parse(manifest).dependencies['@hallelujahhomechurch/hhc-web-client']!=='1.1.36')throw new Error('Formal registry1.1.36 baseline must remain unchanged')
 const copied=resolve(destination,'candidate-sdk.tgz');writeFileSync(copied,bytes)
 const entries=run(destination,'tar',['-tzf',copied],true).trim().split('\n');if(entries.some(e=>!e.startsWith('package/')||e.includes('..')||e.endsWith('/')))throw new Error('Unexpected package archive entry')
 run(destination,'tar',['-xzf',copied]);const expectedPackageDigest=packageDigest(resolve(destination,'package'))
 run(destination,'corepack',['pnpm','install','--frozen-lockfile','--offline','--ignore-scripts'])
 try{run(destination,'corepack',['pnpm','add','--offline','--ignore-scripts','--save-exact','./candidate-sdk.tgz'])}finally{writeFileSync(resolve(destination,'package.json'),manifest);writeFileSync(resolve(destination,'pnpm-lock.yaml'),lock)}
 const installedDigest=packageDigest(resolve(destination,'node_modules/@hallelujahhomechurch/hhc-web-client'))
 if(installedDigest!==expectedPackageDigest)throw new Error('Installed package differs from verified tarball bytes')
 const evidence={sourceCommit,sourceDirty,copiedSourceSHA256:sourceHash.digest('hex'),producerCommit,producerDirty:dirty,tarballSHA256:expectedSHA,installedPackageSHA256:installedDigest,destination,dependencyMode:dirty?'UNREVIEWED DIRTY LOCAL CANDIDATE':'REVIEWED LOCAL PACKED CANDIDATE',registryCI:'Not established: formal publication and exact registry pin/lock are later release gates'}
 writeFileSync(resolve(destination,'candidate-evidence.json'),JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify(evidence))
 if(!prepareOnly){run(destination,'corepack',['pnpm','test:run','--maxWorkers=2']);run(destination,'corepack',['pnpm','lint']);run(destination,'corepack',['pnpm','build'])}
 return destination
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const args=process.argv.slice(2),value=name=>args[args.indexOf(name)+1];for(const flag of ['--source','--producer','--tarball','--producer-commit','--sha256'])if(!args.includes(flag))throw new Error(`Missing ${flag}`);verify({source:resolve(value('--source')),producer:resolve(value('--producer')),tarball:resolve(value('--tarball')),expectedCommit:value('--producer-commit'),expectedSHA:value('--sha256'),allowDirty:args.includes('--allow-dirty'),prepareOnly:args.includes('--prepare-only')})}

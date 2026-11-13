import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

export const sdkCommit='e83a726a39e72006ddf42801393b56e19660fac3'
export const tarballSHA256='32bcd5f8b5b213e6d90739f589e0521f65cc8d8d94badcfca4b52a2c889efbc8'
export function validateCandidate(commit,bytes){
  if(commit.trim()!==sdkCommit)throw new Error('Candidate producer commit differs from the reviewed immutable source.')
  if(createHash('sha256').update(bytes).digest('hex')!==tarballSHA256)throw new Error('Candidate tarball checksum differs from the reviewed artifact.')
}
export function captureFile(path,validate=()=>{}){
 const bytes=readFileSync(path);validate(bytes)
 return {write:target=>writeFileSync(target,bytes),appendToHash:hash=>hash.update(bytes)}
}
function run(cwd,command,args,capture=false){
  const result=spawnSync(command,args,{cwd,encoding:'utf8',stdio:capture?'pipe':'inherit'})
  if(result.status!==0)throw new Error(`${command} failed (${result.status}): ${capture?result.stderr:''}`)
  return result.stdout??''
}
export function verify({source,producer,tarball,prepareOnly=false}){
  const producerCommit=run(producer,'git',['rev-parse','HEAD'],true)
  const artifact=captureFile(tarball,bytes=>validateCandidate(producerCommit,bytes))
  run(producer,'git',['diff','--exit-code',sdkCommit,'--','packages/hhc-web-client'])
  const sourceCommit=run(source,'git',['rev-parse','HEAD'],true).trim()
  const sourceDirty=Boolean(run(source,'git',['status','--porcelain'],true).trim())
  const sourceHash=createHash('sha256')
  const destination=mkdtempSync(resolve(tmpdir(),'hhc-admin-candidate-'))
  const files=run(source,'git',['ls-files','-c','-o','--exclude-standard','-z'],true).split('\0').filter(Boolean).sort()
  for(const file of files){
    const from=resolve(source,file),to=resolve(destination,file)
    if(!existsSync(from))continue
    const snapshot=captureFile(from)
    mkdirSync(dirname(to),{recursive:true});snapshot.write(to)
    sourceHash.update(file+'\0');snapshot.appendToHash(sourceHash);sourceHash.update('\0')
  }
  const manifest=readFileSync(resolve(destination,'package.json'))
  const lock=readFileSync(resolve(destination,'pnpm-lock.yaml'))
  if(JSON.parse(manifest).dependencies['@hallelujahhomechurch/hhc-web-client']!=='1.1.34')throw new Error('Expected unchanged registry SDK1.1.34 manifest.')
  run(destination,'pnpm',['install','--frozen-lockfile','--ignore-scripts'])
  artifact.write(resolve(destination,'candidate-sdk.tgz'))
  try{run(destination,'pnpm',['add','--ignore-scripts','--save-exact','./candidate-sdk.tgz'])}
  finally{writeFileSync(resolve(destination,'package.json'),manifest);writeFileSync(resolve(destination,'pnpm-lock.yaml'),lock)}
  const evidence={sourceCommit,sourceDirty,copiedSourceSHA256:sourceHash.digest('hex'),producerCommit:sdkCommit,tarballSHA256,destination,dependencyMode:'LOCAL PACKED CANDIDATE; restored manifests do not make node_modules a frozen registry installation',registryCI:'blocked until formal publication and actual exact registry pin/lock'}
  writeFileSync(resolve(destination,'candidate-evidence.json'),JSON.stringify(evidence,null,2)+'\n')
  console.log(JSON.stringify(evidence))
  if(!prepareOnly){
    run(destination,'pnpm',['test:run','--maxWorkers=2'])
    run(destination,'pnpm',['lint'])
    run(destination,'pnpm',['build'])
  }
  return destination
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2),value=name=>args[args.indexOf(name)+1]
  if(!args.includes('--source')||!args.includes('--producer')||!args.includes('--tarball'))throw new Error('Usage: node scripts/verify-bulletin-candidate-sdk.mjs --source <Admin> --producer <SDK repo> --tarball <reviewed tgz> [--prepare-only]')
  verify({source:resolve(value('--source')),producer:resolve(value('--producer')),tarball:resolve(value('--tarball')),prepareOnly:args.includes('--prepare-only')})
}

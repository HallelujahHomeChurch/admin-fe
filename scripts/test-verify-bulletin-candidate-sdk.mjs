import {test} from 'node:test'
import assert from 'node:assert/strict'
import {validateCandidate,sdkCommit,captureFile} from './verify-bulletin-candidate-sdk.mjs'

test('rejects producer drift before installing any dependency',()=>{
 assert.throws(()=>validateCandidate('different-source',Buffer.from('invalid artifact')),/producer commit/)
})
test('rejects a changed artifact even at the reviewed producer commit',()=>{
 assert.throws(()=>validateCandidate(sdkCommit,Buffer.from('invalid artifact')),/tarball checksum/)
})

test('the installer receives the verified snapshot even if the original artifact changes',async()=>{
 const {mkdtempSync,writeFileSync,readFileSync,rmSync}=await import('node:fs')
 const {tmpdir}=await import('node:os'),{join}=await import('node:path'),{createHash}=await import('node:crypto')
 const root=mkdtempSync(join(tmpdir(),'candidate-snapshot-test-'))
 try{
  const original=join(root,'source.tgz'),installed=join(root,'installed.tgz')
  writeFileSync(original,'verified artifact')
  let checked=false
  const snapshot=captureFile(original,bytes=>{assert.equal(bytes.toString(),'verified artifact');checked=true})
  assert.equal(checked,true)
  writeFileSync(original,'changed after verification')
  snapshot.write(installed)
  assert.equal(readFileSync(installed,'utf8'),'verified artifact')
  const digest=createHash('sha256');snapshot.appendToHash(digest)
  assert.equal(digest.digest('hex'),createHash('sha256').update(readFileSync(installed)).digest('hex'))
 }finally{rmSync(root,{recursive:true,force:true})}
})

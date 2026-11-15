import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {validateCandidate,validateReviewedPin,reviewedProducerCommit,reviewedTarballSHA256} from './verify-simplified-publication-candidate.mjs'
const commit='a'.repeat(40),bytes=Buffer.from('candidate'),sha=createHash('sha256').update(bytes).digest('hex')
test('exact producer commit and exact artifact bytes are required',()=>{assert.doesNotThrow(()=>validateCandidate(commit,bytes,commit,sha));assert.throws(()=>validateCandidate('b'.repeat(40),bytes,commit,sha),/commit mismatch/);assert.throws(()=>validateCandidate(commit,Buffer.from('changed'),commit,sha),/checksum mismatch/);assert.throws(()=>validateCandidate(commit,bytes,'main',sha),/commit mismatch/)})

test('final acceptance requires the independently reviewed immutable artifact pin',()=>{assert.doesNotThrow(()=>validateReviewedPin(reviewedProducerCommit,reviewedTarballSHA256));assert.throws(()=>validateReviewedPin(commit,sha),/reviewed producer\/artifact pin/)})

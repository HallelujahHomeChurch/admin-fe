import {beforeEach,expect,it} from 'vitest'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {captureSimplifiedRecovery,readSimplifiedRecovery,storeSimplifiedRecovery,simplifiedRecoveryMatches,simplifiedRecoveryStorageKey} from './simplified-publication-recovery'
import {source,target} from './simplified-publication-fixtures'
beforeEach(()=>sessionStorage.clear())
it('captures the immutable published source and whole target proof tuple; mutable source draft is irrelevant',()=>{
 const packet=captureSimplifiedRecovery('actor',target,{...source,local:{revision:7} as OnlineBulletinState['local']})
 expect(packet?.input).toEqual({canonicalVersion:12,targetDocumentId:target.documentId,source:{documentId:source.documentId,revision:6,contentHash:'a'.repeat(64),onlineVersion:8},publicationOperationId:target.derivedPublication!.operationId,revision:4,layoutValidationHash:'b'.repeat(64)})
 expect(packet?.targetVersion).toBe(9)
})
it('accepts the measured final revision from the same operation and conversion, not conversion revision equality',()=>{
 const measured={...target,conversion:{id:'conversion',status:'review_ready',attempts:1,errorCode:''},layout:{...target.layout!,resultRevision:4},derivation:{...target.derivation!,resultRevision:1},derivedPublication:{...target.derivedPublication!,conversionJobId:'conversion',resultRevision:4}} as OnlineBulletinState
 expect(captureSimplifiedRecovery('actor',measured,source)?.input.revision).toBe(4)
 for(const changed of [
  {...measured,layout:{...measured.layout!,resultRevision:null}},
  {...measured,layout:{...measured.layout!,resultRevision:3}},
  {...measured,derivedPublication:{...measured.derivedPublication!,resultRevision:3}},
  {...measured,derivedPublication:{...measured.derivedPublication!,conversionJobId:'different'}},
 ]) expect(captureSimplifiedRecovery('actor',changed as OnlineBulletinState,source)).toBeNull()
})
it.each(['capability','source','proof','operation','incoming','permission'] as const)('fails closed for %s',change=>{
 const changed=change==='capability'?{...target,capabilities:undefined}:change==='proof'?{...target,layout:{status:'failed'}}:change==='source'?{...target,derivedPublication:{...target.derivedPublication!,sourceCurrent:false}}:change==='operation'?{...target,derivedPublication:undefined}:change==='incoming'?{...target,incomingRevision:8}:target
 expect(captureSimplifiedRecovery(change==='permission'?'':'actor',changed as OnlineBulletinState,source)).toBeNull()
})
it('restores only bounded actor issue locale request metadata and keeps original request distinct from changed proof',()=>{
 const packet=captureSimplifiedRecovery('actor',target,source)!
 expect(storeSimplifiedRecovery(packet)).toBe(true)
 expect(readSimplifiedRecovery('actor','issue')).toEqual(packet)
 expect(readSimplifiedRecovery('other','issue')).toBeNull()
 expect(simplifiedRecoveryMatches(packet,'actor',{...target,version:10},source)).toBe(false)
 sessionStorage.setItem(simplifiedRecoveryStorageKey('actor','issue'),JSON.stringify({...packet,token:'secret'}))
 expect(readSimplifiedRecovery('actor','issue')).toBe('invalid')
})

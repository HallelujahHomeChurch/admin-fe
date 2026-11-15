import {expect,it} from 'vitest'
import {source,target} from './simplified-publication-fixtures'
import {simplifiedDraftRetryKind} from './simplified-draft-retry'
it.each(['completed','cancelled','superseded','unknown','human'] as const)('does not resume ended automatic authority (%s)',kind=>{
 const failed={...target,conversion:{id:'c',status:'failed' as const,attempts:1,errorCode:''},derivedPublication:{...target.derivedPublication!,status:kind==='human'?'failed' as const:kind,errorCode:'simplified_conversion_failed' as const,recovery:kind==='human'?{authorizationId:'a',receiptId:'r',revision:4,createdAt:'2026-11-14T10:00:00Z'}:null}}
 expect(simplifiedDraftRetryKind(failed,source)).toBeNull()
})
it('requires the exact observed Published source when resuming known automatic work',()=>{
 const failed={...target,conversion:{id:'c',status:'failed' as const,attempts:1,errorCode:''},derivedPublication:{...target.derivedPublication!,status:'failed' as const,errorCode:'simplified_conversion_failed' as const}}
 expect(simplifiedDraftRetryKind(failed,source)).toBe('conversion')
 expect(simplifiedDraftRetryKind(failed,{...source,publishedRevision:7})).toBeNull()
})

it('does not implicitly resume a plan when the producer supplied no publication intent',()=>{expect(simplifiedDraftRetryKind({...target,derivedPublication:undefined,conversion:{id:'c',status:'failed',attempts:1,errorCode:''}},source)).toBeNull()})

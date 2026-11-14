import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
export function simplifiedDraftRetryKind(target:OnlineBulletinState|null,source?:OnlineBulletinState):'conversion'|'layout'|null{
 if(!target||target.derivation?.stale||target.incomingRevision)return null
 const release=target.derivedPublication
 if(!release)return null
 if(release&&(release.sourceCurrent!==true||release.recovery||!['pending','processing','failed'].includes(release.status)||!['','simplified_conversion_failed','simplified_layout_failed'].includes(release.errorCode)))return null
 if(source){const bound=release?.source??(target.derivation?{documentId:target.derivation.sourceDocumentId,revision:target.derivation.sourceRevision}:null);if(bound?.documentId&&bound.revision&&(source.documentId!==bound.documentId||source.publishedRevision!==bound.revision))return null}
 if(target.conversion?.status==='failed')return 'conversion'
 if(target.conversion?.status==='review_ready'&&target.layout?.status==='failed')return 'layout'
 return null
}

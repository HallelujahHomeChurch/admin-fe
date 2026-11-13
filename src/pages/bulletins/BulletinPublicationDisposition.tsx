import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {usePublicationControlsCopy} from './publication-controls-copy'
const statuses=['authorized','running','completed','cancelled','superseded','failed'] as const
const reasons=['automatic_authorized','automatic_running','automatic_published','pdf_only','source_replaced','canonical_edited','draft_edited','explicit_draft','unpublished','manual_published','recovery_authorized','recovery_started','recovery_published','processing_failed','manual_state_change'] as const
export function BulletinPublicationDisposition({state}:{state:OnlineBulletinState}){
 const c=usePublicationControlsCopy(),value=state.automation?.disposition
 if(!value)return null
 const status=statuses.find(key=>key===value.status),reason=reasons.find(key=>key===value.reasonCode)
 const earlier=value.canonicalVersion!==state.canonicalVersion||Boolean(state.local&&value.sourceChecksum!==state.local.document.sourceAssetChecksum)||Boolean(value.documentId&&value.documentId!==state.documentId)
 return <section className="cms-file-status-hint" aria-label={c.intentHeading}>{earlier&&<p>{c.earlierIntent}</p>}<p>{status?c[status]:c.unknownIntent}</p><p>{reason?c[reason]:c.unknownIntent}</p>{Number.isFinite(Date.parse(value.changedAt))&&<time dateTime={value.changedAt}>{value.changedAt}</time>}</section>
}

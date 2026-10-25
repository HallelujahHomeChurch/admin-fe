import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {useOnlineCopy} from './online-copy'

export function BulletinProductionProgress({state,dirty,comparisonPending,reviewHint}:{state:OnlineBulletinState;dirty:boolean;comparisonPending:boolean;reviewHint?:string}) {
  const c=useOnlineCopy()
  const processing=[state.extraction,state.conversion,state.layout].some(job=>job&&['queued','parsing','converting','validating'].includes(job.status))
  const published=Boolean(state.local&&state.publishedRevision===state.local.revision&&!dirty&&!comparisonPending&&!state.metadataSyncPending)
  const stage=dirty||comparisonPending?2:processing?1:published?4:!state.local?0:state.confirmed?3:2
  const labels=[c.stepSource,c.stepProcessing,c.stepReview,c.stepPreview,c.stepPublished]
  const hint=dirty?c.reviewSaveFirst:comparisonPending?c.comparisonPending:processing?c.processingHint:stage===0?state.extraction?.status==='failed'?c.extractionFailed:state.extraction?.status==='review_ready'?c.extractionBlocked:c.extractHint:stage===2?state.layout?.status==='failed'?c.hint_layout_validation_failed:state.layout?.status!=='ready'?c.reviewWaitLayout:reviewHint??(state.local?.reviewIssues.length?c.reviewChooseFirst:c.reviewConfirmEmpty):stage===3?c.productionReady:c.published
  return <section className="online-production-progress" aria-label={c.productionSteps}>
    <ol>{labels.map((label,index)=><li key={label} aria-current={index===stage?'step':undefined} data-complete={index<stage||undefined}><span aria-hidden="true">{index+1}</span>{label}</li>)}</ol>
    {hint&&<p role="status">{hint}</p>}
    {Boolean(state.publishedRevision)&&!published&&<p className="online-field-hint">{c.publishedKept}</p>}
  </section>
}

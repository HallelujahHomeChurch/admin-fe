import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {bulletinProductionPending,bulletinProductionFailed} from './online-content'
import {useOnlineCopy} from './online-copy'

export function BulletinProductionProgress({state,dirty,comparisonPending,reviewHint,publishing=false}:{state:OnlineBulletinState;dirty:boolean;comparisonPending:boolean;reviewHint?:string;publishing?:boolean}) {
  const c=useOnlineCopy()
  const processing=publishing||bulletinProductionPending(state)
  const published=Boolean(state.local&&state.publishedRevision===state.local.revision&&!dirty&&!comparisonPending&&!state.metadataSyncPending&&!processing&&(!state.automation?.autoPublish||!bulletinProductionFailed(state))&&(!state.automation||state.pdfStatus==='published'))
  const measured=Boolean(state.local&&state.layout?.status==='ready'&&!dirty&&!comparisonPending)
  const stage=published?2:processing?1:measured?2:state.local?1:0
  const labels=[c.stepSource,c.stepProcessing,c.stepReading]
  const hint=dirty?c.reviewSaveFirst:comparisonPending?c.comparisonPending:processing?(state.automation||state.contentLocale==='zh-Hans'?c.automaticProcessingHint:c.processingHint):published?c.published:!state.local?state.extraction?.status==='failed'?c.extractionFailed:state.extraction?.status==='review_ready'?c.extractionBlocked:c.extractHint:state.layout?.status==='failed'?c.hint_layout_validation_failed:!measured?c.reviewWaitLayout:reviewHint??c.overviewDraftHint
  const summary=published&&state.automation?.update?.status==='ready'?state.automation.summary:''
  return <section className="online-production-progress" aria-label={c.productionSteps}>
    <ol>{labels.map((label,index)=><li key={label} aria-current={index===stage?'step':undefined} data-complete={index<stage||published||undefined}><span aria-hidden="true">{index+1}</span>{label}</li>)}</ol>
    {hint&&<p role="status">{hint}</p>}
    {summary&&<p className="online-automatic-summary">{summary}</p>}
    {Boolean(state.publishedRevision)&&!published&&<p className="online-field-hint">{c.publishedKept}</p>}
  </section>
}

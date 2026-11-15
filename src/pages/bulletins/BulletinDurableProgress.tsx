import './bulletin-durable-progress.css'
import type {AssetStatus,OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {useLocale} from '../../preferences/locale-context'
import {bulletinDurableStages,bulletinVerifiedPages} from './bulletin-durable-progress'
import {durableProgressCopy} from './durable-progress-copy'

export function BulletinDurableProgress({state,assetStatus}:{state:OnlineBulletinState;assetStatus?:AssetStatus}) {
 const {locale}=useLocale()
 const c=durableProgressCopy[locale]??durableProgressCopy.en
 const stages=bulletinDurableStages(state,assetStatus),p=state.production,counts=bulletinVerifiedPages(p)
 const extraction=(()=>{switch(p?.status){case 'queued':case 'waiting':return c.waiting;case 'running':return c.running;case 'completed':return c.completed;case 'failed':return c.failed;case 'cancelled':return c.cancelled;case 'superseded':return c.superseded;default:return c.unknown}})()
 const online=state.publishedRevision!==null&&state.publishedRevision>0
 const current=online&&state.local?.revision===state.publishedRevision&&!state.metadataSyncPending
 const pdf=(()=>{switch(state.pdfStatus){case 'draft':return c.draft;case 'published':return c.published;case 'publishing':return c.publishing;case 'unpublishing':return c.unpublishing;case 'unpublish_failed':return c.unpublish_failed;case 'unpublished':return c.unpublished;default:return c.unknown}})()
 const times=[{label:c.started,value:p?.startedAt},{label:c.advanced,value:p?.lastProgressAt},{label:c.heartbeat,value:p?.heartbeatAt},{label:c.observed,value:p?.observedAt}]
 return <section className="bulletin-durable-progress" aria-label={c.title}>
  <ol>{stages.map((stage,index)=><li key={stage.id} data-phase={stage.id} data-status={stage.status} data-complete={stage.status==='completed'||undefined} aria-current={stage.status==='running'?'step':undefined}><span aria-hidden="true">{index+1}</span>{c[stage.id]}<strong>{c[stage.status]}</strong></li>)}</ol>
  <p>{c.pdf}: {pdf}</p>
  <p>{c.online}: {current?c.published:online?c.earlier:c.notPublished}</p>
  {p&&<>
   <p>{c.extraction}: {extraction}</p>
   <p role="status">{counts.verified===null?c.invalidCounts:counts.total===null?`${counts.verified} ${counts.verified===1?c.page:c.pages} · ${c.unknownTotal}`:`${counts.verified} ${c.of} ${counts.total} ${c.verified}`}</p>
   {counts.current!==null&&p.status==='running'&&<p>{c.current}: {counts.current}</p>}
   {counts.reused!==null&&counts.reused>0&&<p>{c.reuse}: {counts.reused}</p>}
   {p.phase==='reconciliation'&&<p className="online-field-hint">{c.assembly}</p>}
   {!p.startedAt&&<p className="online-field-hint">{c.unknownStart}</p>}
   {times.map(({label,value})=>value&&Number.isFinite(Date.parse(value))?<p className="online-field-hint" key={label}>{label}: <time dateTime={value}>{new Date(value).toISOString()}</time></p>:null)}
  </>}
 </section>
}

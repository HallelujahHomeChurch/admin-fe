import type {AssetStatus,OnlineBulletinState,OnlineBulletinProduction} from '@hallelujahhomechurch/hhc-web-client'
import {bulletinProductionPending} from './online-content'

export type DurableStageStatus='unknown'|'waiting'|'running'|'completed'|'failed'|'cancelled'|'superseded'
export type DurableStageId='scan'|'recognition'|'reconciliation'|'layout'|'publication'
export type DurableStage={id:DurableStageId;status:DurableStageStatus}

// The caller resets previous on account/issue navigation. Never merge counts
// across sources or jobs; observation time orders those otherwise unrelated IDs.
export function acceptBulletinSnapshot(previous:OnlineBulletinState|null,incoming:OnlineBulletinState):OnlineBulletinState {
 if(!previous)return incoming
 if(previous.issueId!==incoming.issueId||previous.series!==incoming.series||previous.contentLocale!==incoming.contentLocale)return previous
 if(!Number.isSafeInteger(incoming.canonicalVersion)||incoming.canonicalVersion<1||!Number.isSafeInteger(incoming.version)||incoming.version<0)return previous
 if(incoming.canonicalVersion<previous.canonicalVersion||incoming.version<previous.version)return previous
 const before=previous.production,after=incoming.production
 const advanced=incoming.canonicalVersion>previous.canonicalVersion||incoming.version>previous.version
 if(before&&!after&&!advanced)return previous
 if(before&&after){
  if(!Number.isSafeInteger(after.progressVersion)||after.progressVersion<1)return previous
  const beforeTime=Date.parse(before.observedAt),afterTime=Date.parse(after.observedAt)
  if(!Number.isFinite(afterTime)||Number.isFinite(beforeTime)&&afterTime<beforeTime)return previous
  const same=before.sourceIdentity===after.sourceIdentity&&before.jobId===after.jobId
  if(same&&after.progressVersion<before.progressVersion)return previous
  if(!same&&(!Number.isFinite(beforeTime)||afterTime<=beforeTime))return previous
 }
 return incoming
}

function lifecycle(status:string|undefined):DurableStageStatus {
 switch(status){
  case 'queued':case 'waiting':return 'waiting'
  case 'running':case 'parsing':case 'planning':case 'validating':return 'running'
  case 'ready':return 'completed'
  case 'failed':case 'cancelled':case 'superseded':return status
  default:return 'unknown'
 }
}

const pageCount=(value:unknown,minimum=0):value is number=>Number.isInteger(value)&&Number(value)>=minimum&&Number(value)<=40
export function bulletinVerifiedPages(production:OnlineBulletinProduction|undefined){
 const total=pageCount(production?.totalPages,1)?production.totalPages:null
 const verified=pageCount(production?.verifiedPages)&&(!total||production.verifiedPages<=total)?production.verifiedPages:null
 const current=pageCount(production?.currentPage,1)&&total&&production.currentPage<=total?production.currentPage:null
 const reused=pageCount(production?.verifiedReuseCount)&&verified!==null&&production.verifiedReuseCount<=verified?production.verifiedReuseCount:null
 return {total,verified,current,reused}
}

export function bulletinDurableStages(state:OnlineBulletinState,assetStatus?:AssetStatus):DurableStage[] {
 const p=state.production,counts=bulletinVerifiedPages(p)
 const scan:DurableStageStatus=(()=>{
  if(!assetStatus)return 'unknown'
  if(assetStatus.scanStatus==='infected'||assetStatus.scanStatus==='failed'||assetStatus.processingStatus==='failed'||assetStatus.uploadStatus==='failed')return 'failed'
  if(assetStatus.scanStatus==='pending'||assetStatus.processingStatus==='pending')return 'running'
  if(assetStatus.uploadStatus==='completed'&&assetStatus.scanStatus==='clean'&&['ready','not_required'].includes(assetStatus.processingStatus))return 'completed'
  return 'unknown'
 })()
 const recognized=counts.total!==null&&counts.verified===counts.total
 const recognition:DurableStageStatus=recognized?'completed':p?.phase==='recognition'?lifecycle(p.status):'unknown'
 const reconciliation=lifecycle(state.automation?.update?.status)
 const layout=state.layout?.status==='ready'&&!state.local?'unknown':lifecycle(state.layout?.status)
 const onlineCurrent=Boolean(state.local&&state.publishedRevision===state.local.revision&&!state.metadataSyncPending)
 const pipelinePending=bulletinProductionPending(state)||Boolean(p&&['queued','running','waiting'].includes(p.status))||Boolean(state.incomingRevision)
 const publication:DurableStageStatus=(()=>{switch(state.pdfStatus){case 'published':return onlineCurrent&&!pipelinePending?'completed':'waiting';case 'publishing':case 'unpublishing':return 'running';case 'unpublish_failed':return 'failed';case 'draft':case 'unpublished':return 'waiting';default:return 'unknown'}})()
 return [{id:'scan',status:scan},{id:'recognition',status:recognition},{id:'reconciliation',status:reconciliation},{id:'layout',status:layout},{id:'publication',status:publication}]
}

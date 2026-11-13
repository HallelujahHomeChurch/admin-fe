import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'

export type AutomaticPublicationGate='checking'|'automatic'|'attention'|null
/** Job completion/failure cannot release durable automatic publication authority. */
export function automaticPublicationGate(state:OnlineBulletinState|null,expected:{issueId:string;canonicalVersion:number},options:{refreshError?:boolean;uploadPending?:boolean}={}):AutomaticPublicationGate {
  if(options.uploadPending)return 'checking'
  if(!state||state.issueId!==expected.issueId||state.series!=='general'||state.contentLocale!=='zh-Hant'||state.canonicalVersion!==expected.canonicalVersion||typeof state.automation?.autoPublish!=='boolean')return 'checking'
  if(state.automation.autoPublish)return [state.extraction,state.layout,state.automation.update].some(job=>job?.status==='failed')?'attention':'automatic'
  return options.refreshError?'checking':null
}

export function acceptsPublicationSnapshot(previous:OnlineBulletinState|null,next:OnlineBulletinState,expected:{issueId:string;contentLocale:string}):boolean {
  if(next.issueId!==expected.issueId||next.series!=='general'||next.contentLocale!==expected.contentLocale||!Number.isSafeInteger(next.canonicalVersion)||next.canonicalVersion<1||!Number.isSafeInteger(next.version)||next.version<0)return false
  return !previous||(next.canonicalVersion>=previous.canonicalVersion&&next.version>=previous.version)
}

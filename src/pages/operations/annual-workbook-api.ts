import type {AnnualWorkbookPort,AnnualWorkbookStatus} from './AnnualWorkbookDialog'
import {annualWorkbookCallbackPath,annualWorkbookOAuthMessage,annualWorkbookOAuthReceived,annualWorkbookOAuthChannel,workbookOAuthCode,workbookOAuthState} from '../../lib/annual-workbook-oauth-callback'

export type WorkbookScope = {eventId:string;eventVersion:string;authorityId:string;assignmentId?:string}
type OAuthAction = 'beginCreate'|'reauthorize'|'rebuild'
export type WorkbookRequest = (WorkbookScope & {action:'status'|'syncNow'|'stop'|OAuthAction}) | {action:'complete';state:string;code:string}
type Call = (body:WorkbookRequest,signal:AbortSignal)=>Promise<unknown>
type OAuthRunner = (task:(signal:AbortSignal)=>Promise<void>,signal:AbortSignal)=>Promise<void>
type WorkbookError = 'popup-blocked'|'popup-closed'|'cancelled'|'timeout'|'unavailable'
export class AnnualWorkbookActionError extends Error {
  readonly reason:WorkbookError
  constructor(reason:WorkbookError) {super(reason);this.reason=reason}
}

const statusErrors:Record<string,string>={
  unavailable:'目前無法使用 Google 試算表同步。',
  'authority-revoked':'原有同工授權已失效，請確認年會管理權限。',
  'authorization-required':'Google 授權已失效，請重新授權。',
  missing:'原試算表不存在，請確認狀態後建立替代試算表。',
  'provider-conflict':'試算表狀態有異動，請重新查詢。',
  'creation-uncertain':'系統仍在確認建立結果，請稍後重新整理。',
  'snapshot-invalid':'名冊資料尚待確認，保留上次成功內容。',
  'stop-pending':'正在結束前次同步。',
  'sheet-identity-conflict':'試算表工作頁有衝突，請核對工作頁後重新同步。',
  'sheet-column-conflict':'試算表欄位有衝突，請核對欄位後重新同步。',
  'schema-downgrade':'名冊版本暫時不相容，保留上次成功內容。',
}
const allowedStates = new Set(['unlinked','creating','connected','syncing','stopped','authorization-required','missing','error'])
function status(value: unknown): AnnualWorkbookStatus {
  const result=value as Partial<AnnualWorkbookStatus>|null
  if (!result||!result.state||!allowedStates.has(result.state)||typeof result.canManage!=='boolean') throw Error('Unverified workbook status')
  for(const time of [result.lastCheckedAt,result.lastSyncedAt]){
    if(time!==undefined&&time!==null&&(typeof time!=='string'||!Number.isFinite(Date.parse(time)))) throw Error('Unverified workbook time')
  }
  if(result.count!==undefined&&result.count!==null&&(!Number.isSafeInteger(result.count)||result.count<0))throw Error('Unverified workbook count')
  if(result.sheetUrl!==undefined&&result.sheetUrl!==null&&typeof result.sheetUrl!=='string')throw Error('Unverified workbook link')
  // Provider errors may contain external account data. Present a local status instead of raw text.
  return {state:result.state,canManage:result.canManage,sheetUrl:result.sheetUrl??undefined,lastCheckedAt:result.lastCheckedAt??undefined,
    lastSyncedAt:result.lastSyncedAt??undefined,count:result.count??undefined,stopPending:result.error==='stop-pending',
    error:typeof result.error==='string'&&result.error ? (Object.hasOwn(statusErrors,result.error)?statusErrors[result.error]:'同步異常，請重新查詢狀態。'):undefined}
}

function verifiedAuthorization(value:unknown) {
  const raw=(value as {authorizationUrl?:unknown}|null)?.authorizationUrl
  if(typeof raw!=='string')throw Error('Missing authorization URL')
  const url=new URL(raw)
  const states=url.searchParams.getAll('state')
  if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.username||url.password||url.hash||
      states.length!==1||!workbookOAuthState(states[0])||
      url.searchParams.getAll('redirect_uri').length!==1||url.searchParams.get('redirect_uri')!==location.origin+annualWorkbookCallbackPath) throw Error('Unverified authorization URL')
  return {url:url.href,state:states[0]}
}

function authorizationCode(popup:Window,state:string,url:string,signal:AbortSignal,channel?:BroadcastChannel):Promise<string> {
  return new Promise((resolve,reject)=>{
    let finished=false
    const finish=(error?:unknown,code?:string)=>{
      if(finished)return
      finished=true
      signal.removeEventListener('abort',aborted);window.removeEventListener('message',message)
      channel?.close()
      if(error)reject(error)
      else resolve(code!)
    }
    const aborted=()=>finish(signal.reason||new DOMException('Aborted','AbortError'))
    const accept=(event:MessageEvent,received?:BroadcastChannel)=>{
      if(finished||event.data?.type!==annualWorkbookOAuthMessage||event.data?.state!==state)return
      const cancelled=event.data.cancelled===true&&event.data.code===undefined
      const granted=event.data.cancelled===undefined&&workbookOAuthCode(event.data.code)
      if(!cancelled&&!granted)return
      try { received?.postMessage({type:annualWorkbookOAuthReceived,state}) } catch { /* The response remains valid if the callback has closed. */ }
      if(cancelled)finish(new AnnualWorkbookActionError('cancelled'))
      else finish(undefined,event.data.code)
    }
    const message=(event:MessageEvent)=>{
      if(event.origin===location.origin&&event.source===popup)accept(event)
    }
    if(channel)channel.onmessage=event=>accept(event,channel)
    window.addEventListener('message',message)
    signal.addEventListener('abort',aborted,{once:true})
    if(signal.aborted){aborted();return}
    if(popup.closed){finish(new AnnualWorkbookActionError('popup-closed'));return}
    try{popup.location.replace(url)}catch(error){finish(error)}
  })
}

export async function authorizeAnnualWorkbook(call:Call,scope:WorkbookScope,action:OAuthAction,signal:AbortSignal) {
  signal.throwIfAborted()
  // Open synchronously in the user click (before the server request).
  let popup:Window|null
  try{popup=window.open('about:blank','_blank','popup,width=520,height=720')}catch{throw new AnnualWorkbookActionError('popup-blocked')}
  if(!popup)throw new AnnualWorkbookActionError('popup-blocked')
  const close=()=>{try{if(!popup.closed)popup.close()}catch{/* Window may be unavailable. */}}
  const lifecycle=new AbortController(),requestSignal=AbortSignal.any([signal,lifecycle.signal])
  const checkClosed=setInterval(()=>{if(popup.closed)lifecycle.abort(new AnnualWorkbookActionError('popup-closed'))},300)
  const timeout=setTimeout(()=>lifecycle.abort(new AnnualWorkbookActionError('timeout')),5*60_000)
  requestSignal.addEventListener('abort',close,{once:true})
  try {
    const start=verifiedAuthorization(await call({action,...scope},requestSignal))
    requestSignal.throwIfAborted()
    const channel=annualWorkbookOAuthChannel(start.state)
    // After navigation, COOP may report a live popup as closed. Keep the channel alive.
    if(channel)clearInterval(checkClosed)
    const code=await authorizationCode(popup,start.state,start.url,requestSignal,channel)
    clearInterval(checkClosed)
    requestSignal.throwIfAborted()
    const result=await call({action:'complete',state:start.state,code},requestSignal)
    requestSignal.throwIfAborted()
    if((result as {eventId?:unknown}|null)?.eventId!==scope.eventId)throw Error('Unverified authorization result')
  } catch(error){
    if(requestSignal.aborted)throw requestSignal.reason
    throw error
  } finally {
    clearInterval(checkClosed);clearTimeout(timeout)
    requestSignal.removeEventListener('abort',close);close()
  }
}

export function annualWorkbookCloudPort(call:Call,scope:WorkbookScope,runOAuth:OAuthRunner=(task,signal)=>task(signal)):AnnualWorkbookPort {
  const request=async(body:WorkbookRequest,signal:AbortSignal)=>{
    try{return await call(body,signal)}catch(error){
      if(error&&typeof error==='object'&&'status' in error&&error.status===404)throw new AnnualWorkbookActionError('unavailable')
      throw error
    }
  }
  const manage=async(action:'syncNow'|'stop',signal:AbortSignal)=>{status(await request({action,...scope},signal))}
  const authorize=(action:OAuthAction,signal:AbortSignal)=>runOAuth(authorized=>authorizeAnnualWorkbook(request,scope,action,authorized),signal)
  return {
    getStatus:async signal=>status(await request({action:'status',...scope},signal)),
    beginCreate:signal=>authorize('beginCreate',signal),
    reauthorize:signal=>authorize('reauthorize',signal),
    rebuild:signal=>authorize('rebuild',signal),
    syncNow:signal=>manage('syncNow',signal),
    stop:signal=>manage('stop',signal),
  }
}

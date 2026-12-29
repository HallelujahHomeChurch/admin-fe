import {afterEach,expect,it,vi} from 'vitest'
import {annualWorkbookCloudPort,authorizeAnnualWorkbook,type WorkbookRequest} from './annual-workbook-api'
import {annualWorkbookCallbackPath,annualWorkbookOAuthMessage,annualWorkbookOAuthChannel,finishAnnualWorkbookCallback} from '../../lib/annual-workbook-oauth-callback'
import {AdminApi} from '../../lib/api'

const scope={eventId:'event',eventVersion:'version',authorityId:'authority',assignmentId:'assignment'}
const state='S'.repeat(43)
const code='4/synthetic-code'
const authorization=new URL('https://accounts.google.com/o/oauth2/v2/auth')
authorization.searchParams.set('state',state)
authorization.searchParams.set('redirect_uri',location.origin+annualWorkbookCallbackPath)
const url=authorization.href

function openPopup(){
  let closed=false
  const popup={get closed(){return closed}, location:{replace:vi.fn()},close:vi.fn(()=>{closed=true})}
  const opened=vi.spyOn(window,'open').mockReturnValue(popup as unknown as Window)
  function message(data:unknown,origin=location.origin,source:unknown=popup){
    const event=new MessageEvent('message',{origin,data})
    Object.defineProperty(event,'source',{value:source})
    window.dispatchEvent(event)
  }
  return {popup,opened,message}
}
function createCall(){return vi.fn(async(body:WorkbookRequest,_signal:AbortSignal)=>body.action==='complete'?{eventId:scope.eventId}:{authorizationUrl:url})}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();document.getElementById('root')?.remove()})

it('opens synchronously and only completes the exact known OAuth popup origin, state and source',async()=>{
  const {popup,opened,message}=openPopup()
  const call=createCall()
  const signal=new AbortController().signal
  const auth=authorizeAnnualWorkbook(call,scope,'beginCreate',signal)
  expect(opened).toHaveBeenCalledOnce()
  expect(call).toHaveBeenCalledWith({action:'beginCreate',...scope},expect.any(AbortSignal))
  await vi.waitFor(()=>expect(popup.location.replace).toHaveBeenCalledWith(url))
  const data={type:annualWorkbookOAuthMessage,state,code}
  message(data,'https://untrusted.example')
  message(data,location.origin,{})
  message({...data,state:'other-state'})
  expect(call).toHaveBeenCalledOnce()
  message(data)
  await auth
  expect(call.mock.calls[1][0]).toEqual({action:'complete',state,code})
  expect(popup.close).toHaveBeenCalledOnce()
  message(data)
  expect(call).toHaveBeenCalledTimes(2)
})

it('completes through the state-scoped channel after cross-origin navigation severs the opener',async()=>{
  const {popup}=openPopup()
  const call=createCall()
  const auth=authorizeAnnualWorkbook(call,scope,'beginCreate',new AbortController().signal)
  await vi.waitFor(()=>expect(popup.location.replace).toHaveBeenCalledOnce())
  popup.close() // COOP makes the WindowProxy appear closed while Google remains open.
  const channel=annualWorkbookOAuthChannel(state)!
  try {
    channel.postMessage({type:annualWorkbookOAuthMessage,state:'other-state',code})
    await new Promise(resolve=>setTimeout(resolve,350))
    expect(call).toHaveBeenCalledOnce()
    vi.stubGlobal('opener',null)
    const closeCallback=vi.spyOn(window,'close').mockImplementation(()=>{})
    const root=document.createElement('div');root.id='root';document.body.append(root)
    history.pushState({},'',`${annualWorkbookCallbackPath}?state=${state}&code=${encodeURIComponent(code)}`)
    finishAnnualWorkbookCallback()
    await auth
    await vi.waitFor(()=>expect(root).toHaveTextContent('已收到 Google 授權回應'))
    expect(location.search).toBe('')
    expect(call.mock.calls[1][0]).toEqual({action:'complete',state,code})
    expect(call).toHaveBeenCalledTimes(2)
    expect(closeCallback).toHaveBeenCalledOnce()
  } finally {channel.close()}
})

it('does not create an authorization intent when the popup is blocked',async()=>{
  vi.spyOn(window,'open').mockReturnValue(null)
  const call=createCall()
  await expect(authorizeAnnualWorkbook(call,scope,'beginCreate',new AbortController().signal)).rejects.toMatchObject({reason:'popup-blocked'})
  expect(call).not.toHaveBeenCalled()
})

it.each(['https://untrusted.example', 'https://accounts.google.com/different','https://accounts.google.com/o/oauth2/v2/auth?state=too-short'])(
  'fails closed for an unverified authorization URL (%s)',async invalid=>{
    const {popup}=openPopup()
    const call=vi.fn().mockResolvedValue({authorizationUrl:invalid})
    await expect(authorizeAnnualWorkbook(call,scope,'beginCreate',new AbortController().signal)).rejects.toThrow()
    expect(popup.location.replace).not.toHaveBeenCalled()
    expect(popup.close).toHaveBeenCalled()
    expect(call).toHaveBeenCalledOnce()
  },
)

it('cleans up on abort so delayed callbacks cannot exchange a code',async()=>{
  const {popup,message}=openPopup()
  const call=createCall(),controller=new AbortController()
  const auth=authorizeAnnualWorkbook(call,scope,'rebuild',controller.signal)
  await vi.waitFor(()=>expect(popup.location.replace).toHaveBeenCalledOnce())
  controller.abort()
  await expect(auth).rejects.toThrow()
  message({type:annualWorkbookOAuthMessage,state,code})
  expect(call).toHaveBeenCalledOnce()
  expect(popup.close).toHaveBeenCalledOnce()
})

it('handles provider cancellation and a manually closed popup without completing the intent',async()=>{
  const {popup,message}=openPopup()
  const call=createCall(),controller=new AbortController()
  let auth=authorizeAnnualWorkbook(call,scope,'reauthorize',controller.signal)
  await vi.waitFor(()=>expect(popup.location.replace).toHaveBeenCalledTimes(1))
  message({type:annualWorkbookOAuthMessage,state,cancelled:true})
  await expect(auth).rejects.toMatchObject({reason:'cancelled'})
  expect(call).toHaveBeenCalledOnce()
  vi.restoreAllMocks()
  const next=openPopup()
  vi.stubGlobal('BroadcastChannel',undefined)
  auth=authorizeAnnualWorkbook(call,scope,'reauthorize',controller.signal)
  await vi.waitFor(()=>expect(next.popup.location.replace).toHaveBeenCalledOnce())
  next.popup.close()
  await expect(auth).rejects.toMatchObject({reason:'popup-closed'})
  expect(call).toHaveBeenCalledTimes(2)
})

it('strips callback query before forwarding to the same-origin opener, including denied requests',()=>{
  const postMessage=vi.fn(()=>expect(location.search).toBe(''))
  vi.stubGlobal('opener',{closed:false,postMessage})
  const root=document.createElement('div');root.id='root';document.body.append(root)
  history.pushState({},'',`${annualWorkbookCallbackPath}?state=${state}&code=${encodeURIComponent(code)}#unused`)
  finishAnnualWorkbookCallback()
  expect(location.hash).toBe('')
  expect(postMessage).toHaveBeenCalledWith({type:annualWorkbookOAuthMessage,state,code},location.origin)
  expect(root).not.toHaveTextContent(code)
  history.pushState({},'',`${annualWorkbookCallbackPath}?state=${state}&error=access_denied`)
  finishAnnualWorkbookCallback()
  expect(postMessage).toHaveBeenLastCalledWith({type:annualWorkbookOAuthMessage,state,cancelled:true},location.origin)
  history.pushState({},'',`${annualWorkbookCallbackPath}?state=${state}&state=malformed&code=untrusted`)
  finishAnnualWorkbookCallback()
  expect(location.search).toBe('')
  expect(postMessage).toHaveBeenCalledTimes(2)
})

it('validates status and maps known errors without displaying provider data, including feature-disabled 404',async()=>{
  const call=vi.fn().mockResolvedValue({state:'error',canManage:true,error:'snapshot-invalid',count:0})
  const port=annualWorkbookCloudPort(call,scope)
  const signal=new AbortController().signal
  await expect(port.getStatus!(signal)).resolves.toMatchObject({state:'error',canManage:true,count:0,error:'名冊資料尚待確認，保留上次成功內容。'})
  expect(call).toHaveBeenCalledWith({action:'status',...scope},signal)
  call.mockResolvedValue({state:'error',canManage:true,error:'secret raw error'})
  await expect(port.getStatus!(signal)).resolves.toMatchObject({error:'同步異常，請重新查詢狀態。'})
  call.mockResolvedValue({state:'unknown',canManage:true})
  await expect(port.getStatus!(signal)).rejects.toThrow('Unverified workbook status')
  call.mockRejectedValue({status:404})
  await expect(port.getStatus!(signal)).rejects.toMatchObject({reason:'unavailable'})
})

it('uses authenticated no-store POST and never retries a rejected completion',async()=>{
  const fetcher=vi.fn(async(url:RequestInfo|URL)=>String(url).endsWith('/csrf-token')
    ?new Response(JSON.stringify({csrf_token:'synthetic-csrf'}))
    :new Response(JSON.stringify({error_code:'ACC_CSRF_TOKEN_INVALID'}),{status:403}))
  const api=new AdminApi({baseUrl:'/api/account/v1',fetcher,getAccessToken:()=> 'synthetic-token'})
  const body={action:'complete',state,code},signal=new AbortController().signal
  await expect(api.annualWorkbook(body,signal)).rejects.toMatchObject({status:403})
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(fetcher).toHaveBeenLastCalledWith('/api/account/v1/admin/registrations/annual-workbook',expect.objectContaining({method:'POST',cache:'no-store',redirect:'error',body:JSON.stringify(body),signal}))
})


it.each([
  ['sheet-identity-conflict','試算表工作頁有衝突，請核對工作頁後重新同步。'],
  ['sheet-column-conflict','試算表欄位有衝突，請核對欄位後重新同步。'],
  ['schema-downgrade','名冊版本暫時不相容，保留上次成功內容。'],
])('reports actionable workbook migration errors (%s)',async(error,copy)=>{
  const port=annualWorkbookCloudPort(vi.fn().mockResolvedValue({state:'error',canManage:true,error}),scope)
  await expect(port.getStatus!(new AbortController().signal)).resolves.toMatchObject({state:'error',error:copy})
})

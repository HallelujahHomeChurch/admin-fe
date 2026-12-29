// This entry runs before the Admin app, router, or observability starts.
export const annualWorkbookCallbackPath = '/oauth/google-drive/callback'
export const annualWorkbookOAuthMessage = 'hhc:annual-workbook-google-oauth'
export const annualWorkbookOAuthReceived = annualWorkbookOAuthMessage + ':received'
export function annualWorkbookOAuthChannel(state: string) {
  try { return new BroadcastChannel(annualWorkbookOAuthMessage + ':' + state) } catch { return undefined }
}
export const workbookOAuthState = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
export const workbookOAuthCode = (value: unknown): value is string =>
  typeof value === 'string' && /^[\x21-\x7e]{1,2048}$/.test(value)

export function finishAnnualWorkbookCallback() {
  const query = new URLSearchParams(location.search)
  history.replaceState(null, '', annualWorkbookCallbackPath)
  const state = query.getAll('state')
  const code = query.getAll('code')
  const error = query.getAll('error')
  const root = document.getElementById('root')
  const success = '已收到 Google 授權回應，請回到原年會頁面。'
  const failure = '無法傳回 Google 授權回應，請關閉此視窗並回到原年會頁面重試。'
  const show = (text: string) => { if (root) root.textContent = text }
  const granted = code.length === 1 && workbookOAuthCode(code[0]) && error.length === 0
  const cancelled = error.length === 1 && code.length === 0
  if (state.length !== 1 || !workbookOAuthState(state[0]) || (!granted && !cancelled)) {
    show(failure)
    return
  }
  const data = {type:annualWorkbookOAuthMessage,state:state[0],...(granted?{code:code[0]}:{cancelled:true})}
  const opener = window.opener as Window | null
  if (opener && !opener.closed) {
    try {
      opener.postMessage(data,location.origin)
      show(success)
      return
    } catch { /* A provider navigation may have isolated the opener. */ }
  }
  // COOP can sever the opener. The same-origin channel is scoped to the random OAuth state.
  const channel = annualWorkbookOAuthChannel(state[0])
  if (!channel) { show(failure); return }
  show('正在傳回 Google 授權回應，請回到原年會頁面。')
  const finish = (text: string) => {
    clearInterval(retry)
    clearTimeout(timeout)
    channel.close()
    show(text)
    // The isolated opener cannot close this window. Close locally after its acknowledgement.
    if (text === success) { try { window.close() } catch { /* Keep the return message if blocked. */ } }
  }
  const send = () => {
    try { channel.postMessage(data) } catch { finish(failure) }
  }
  const retry = setInterval(send,1000)
  const timeout = setTimeout(()=>finish(failure),60000)
  channel.onmessage = event => {
    if(event.data?.type === annualWorkbookOAuthReceived && event.data?.state === state[0]) finish(success)
  }
  send()
}

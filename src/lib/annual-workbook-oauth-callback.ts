// This entry runs before the Admin app, router, or observability starts.
export const annualWorkbookCallbackPath = '/oauth/google-drive/callback'
export const annualWorkbookOAuthMessage = 'hhc:annual-workbook-google-oauth'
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
  const opener = window.opener as Window | null
  let handedOff = false
  if (opener && !opener.closed && state.length === 1 && workbookOAuthState(state[0])) {
    const granted = code.length === 1 && workbookOAuthCode(code[0]) && error.length === 0
    const cancelled = error.length === 1 && code.length === 0
    if (granted || cancelled) {
      try {
        opener.postMessage({type:annualWorkbookOAuthMessage,state:state[0],...(granted?{code:code[0]}:{cancelled:true})},location.origin)
        handedOff = true
      } catch { /* The opener may no longer be available. */ }
    }
  }
  const root = document.getElementById('root')
  if (root) root.textContent = handedOff ? '已收到 Google 授權回應，請回到原年會頁面。' : '無法傳回 Google 授權回應，請關閉此視窗並回到原年會頁面重試。'
}

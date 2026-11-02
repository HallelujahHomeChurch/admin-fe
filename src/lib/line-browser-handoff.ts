export const isLineBrowser = (userAgent: string) => /\bLINE\/\d/i.test(userAgent)

export function externalBrowserHref(rawUrl: string): string {
  const url = new URL(rawUrl)
  url.searchParams.set('openExternalBrowser', '1')
  return url.href
}

export function shouldOfferLineHandoff(url = new URL(window.location.href), userAgent = navigator.userAgent): boolean {
  return isLineBrowser(userAgent) && url.pathname.replace(/\/+$/, '') !== '/oauth/callback'
}

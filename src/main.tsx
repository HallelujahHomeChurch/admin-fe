import { shouldOfferLineHandoff } from './lib/line-browser-handoff'
import { startReleaseRefresh } from './lib/start-release-refresh'
import { annualWorkbookCallbackPath, finishAnnualWorkbookCallback } from './lib/annual-workbook-oauth-callback'

if (location.pathname === annualWorkbookCallbackPath) finishAnnualWorkbookCallback()
else {
  startReleaseRefresh(() => /^\/oauth\/callback(?:\/|$)/.test(location.pathname))
  if (shouldOfferLineHandoff()) void import('./line-browser-entry')
  else void import('./admin-entry')
}

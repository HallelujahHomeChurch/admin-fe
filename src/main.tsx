import { shouldOfferLineHandoff } from './lib/line-browser-handoff'
import { startReleaseRefresh } from './lib/start-release-refresh'

startReleaseRefresh(() => /^\/oauth\/callback(?:\/|$)/.test(location.pathname))
if (shouldOfferLineHandoff()) void import('./line-browser-entry')
else void import('./admin-entry')

import { shouldOfferLineHandoff } from './lib/line-browser-handoff'

if (shouldOfferLineHandoff()) void import('./line-browser-entry')
else void import('./admin-entry')

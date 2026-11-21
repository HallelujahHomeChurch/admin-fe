import type { BroadcastView } from '@hallelujahhomechurch/hhc-web-client'

// The CMS reconciles about every 30s. Re-reading the same snapshot cannot extend its lifetime.
const mediaFreshnessMs = 90_000
const publicationLagMs = 30_000

function mediaTime(value: string | null | undefined, now: number) {
  const time = Date.parse(value ?? '')
  // Allow a small difference between browser and server clocks.
  return Number.isFinite(time) && time <= now + 5_000 ? time : null
}

// Called only for a live broadcast whose backend signal is healthy.
export function liveMediaNotice(health: BroadcastView['health'], now: number) {
  const received = mediaTime(health.lastConfirmedAt, now)
  const published = mediaTime(health.lastPublishedAt, now)
  if (received !== null && now - received < mediaFreshnessMs) {
    if (published === null) return 'awaitingPublication'
    return received - published >= publicationLagMs ? 'behind' : null
  }
  if (published !== null && now - published < mediaFreshnessMs) return 'inputUnconfirmed'
  return received === null && published === null ? 'noTimestamps' : 'staleMedia'
}

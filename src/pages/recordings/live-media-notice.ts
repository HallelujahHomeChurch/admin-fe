import type { BroadcastView } from '@hallelujahhomechurch/hhc-web-client'

// The CMS reconciles about every 30s. Re-reading the same snapshot cannot extend its lifetime.
const mediaFreshnessMs = 90_000
const publicationLagMs = 30_000

export function mediaTime(value: string | null | undefined, now: number) {
  const time = Date.parse(value ?? '')
  // Allow a small difference between browser and server clocks.
  return Number.isFinite(time) && time <= now + 5_000 ? time : null
}

// Optional until both the producer and its generated Website client have rolled out.
export type StudioHealth = BroadcastView['health'] & {
  lastConfirmedSequence?: number
  lastPublishedSequence?: number
}

export function mediaSequence(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= -1 ? value : null
}

export interface PublicationProgress {
  recordingId: string
  captureId: string
  epoch: number
  confirmed: number
  published: number
  confirmedAt: number
  // Confirmed input at the first observation of this playable sequence.
  baselineSequence: number
  baselineAt: number
  notice: 'behind' | 'stalled' | 'catchingUp' | 'awaitingPublication' | null
}

// Allow up to two queued segments. Only call publication stalled after at least three
// new inputs AND 30s of input timestamps with the same playable sequence. Poll count
// and elapsed browser time cannot prove a stall at either fast or slow segment cadence.
const backlogThreshold = 3

export function observePublication(
  previous: PublicationProgress | null,
  broadcast: Pick<BroadcastView, 'recordingId' | 'phase' | 'binding'> & {health: StudioHealth},
  now: number,
): PublicationProgress | null {
  const {recordingId, phase, binding, health} = broadcast
  const confirmed = mediaSequence(health.lastConfirmedSequence)
  const published = mediaSequence(health.lastPublishedSequence)
  const confirmedAt = mediaTime(health.lastConfirmedAt, now)
  if (phase !== 'live' || !binding || health.state !== 'healthy' || health.reason === 'signal_grace' ||
      confirmed === null || confirmed < 0 || published === null || published > confirmed || confirmedAt === null) return null

  const sameRun = previous && previous.recordingId === recordingId && previous.captureId === binding.captureId &&
    previous.epoch === binding.epoch && confirmed >= previous.confirmed && published >= previous.published &&
    confirmedAt >= previous.confirmedAt ? previous : null
  if (sameRun && confirmed === sameRun.confirmed && published === sameRun.published) return sameRun

  const samePublication = sameRun?.published === published ? sameRun : null
  const baselineSequence = samePublication?.baselineSequence ?? confirmed
  const baselineAt = samePublication?.baselineAt ?? confirmedAt
  const gap = confirmed - published
  let notice: PublicationProgress['notice'] = null
  if (confirmed - baselineSequence >= backlogThreshold && confirmedAt - baselineAt >= publicationLagMs) notice = 'stalled'
  else if (published === -1) notice = 'awaitingPublication'
  else if (gap >= backlogThreshold) {
    const shrinking = sameRun && sameRun.published >= 0 && published > sameRun.published && gap < sameRun.confirmed - sameRun.published
    notice = shrinking ? 'catchingUp' : 'behind'
  }
  return {recordingId, captureId:binding.captureId, epoch:binding.epoch, confirmed, published, confirmedAt, baselineSequence, baselineAt, notice}
}

// Called only for a live broadcast whose backend signal is healthy.
export function liveMediaNotice(health: StudioHealth, now: number, progress: PublicationProgress | null) {
  const received = mediaTime(health.lastConfirmedAt, now)
  const published = mediaTime(health.lastPublishedAt, now)
  if (received !== null && now - received < mediaFreshnessMs) {
    if (progress && (progress.published === -1 || published !== null)) return progress.notice
    if (published === null) return 'awaitingPublication'
    return received - published >= publicationLagMs ? 'behind' : null
  }
  if (published !== null && now - published < mediaFreshnessMs) return 'inputUnconfirmed'
  return received === null && published === null ? 'noTimestamps' : 'staleMedia'
}

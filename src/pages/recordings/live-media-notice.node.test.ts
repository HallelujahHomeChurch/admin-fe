import {expect, it} from 'vitest'
import {observePublication, liveMediaNotice, type PublicationProgress} from './live-media-notice'

const start = Date.UTC(2026, 10, 20)
function sample(confirmed:number, published:number, seconds:number) {
  const at = new Date(start + seconds * 1000).toISOString()
  return {
    recordingId:'recording', phase:'live' as const,
    binding:{captureId:'capture',epoch:1,actorId:'actor'},
    health:{state:'healthy' as const, reason:null, lastConfirmedAt:at, lastPublishedAt:published === -1 ? null : at,
      verifiedEndSeconds:null, queuedObjects:0, lastConfirmedSequence:confirmed, lastPublishedSequence:published},
  }
}

function step(previous:PublicationProgress|null, confirmed:number, published:number, seconds:number) {
  const broadcast = sample(confirmed, published, seconds)
  const now = start + seconds * 1000
  const progress = observePublication(previous, broadcast, now)
  return {progress, notice:liveMediaNotice(broadcast.health, now, progress)}
}

it('requires both new input segments and sustained media time without a publication', () => {
  const first = step(null, 20, 15, 0)
  expect(first.notice).toBe('behind')
  expect(step(first.progress, 20, 15, 40).notice).toBe('behind')
  expect(step(first.progress, 24, 15, 5).notice).toBe('behind')
  expect(step(first.progress, 21, 15, 40).notice).toBe('behind')
  const stalled = step(first.progress, 23, 15, 30)
  expect(stalled.notice).toBe('stalled')
  expect(step(stalled.progress, 26, 16, 40).notice).toBe('behind')
  expect(step(stalled.progress, 24, 18, 40).notice).toBe('catchingUp')
  expect(step(stalled.progress, 23, 22, 40).notice).toBeNull()
})

it('can detect stalled first publication without treating the starting sequence as elapsed progress', () => {
  const first = step(null, 500, -1, 0)
  expect(first.notice).toBe('awaitingPublication')
  const stalled = step(first.progress, 504, -1, 40)
  expect(stalled.notice).toBe('stalled')
  expect(step(stalled.progress, 504, 500, 45).notice).toBe('behind')
})

it('drops trend on a different room, binding, absent sequences or counter regression', () => {
  const previous = step(null, 20, 15, 0).progress
  const broadcast = sample(25, 15, 40)
  const now = start + 40000
  for (const fresh of [{...broadcast,recordingId:'new'}, {...broadcast,binding:{...broadcast.binding,epoch:2}},
    {...broadcast,binding:{...broadcast.binding,captureId:'other'}}, sample(19, 14, 40)]) {
    expect(observePublication(previous, fresh, now)?.notice).toBe('behind')
  }
  expect(observePublication(previous, {...broadcast,binding:null}, now)).toBeNull()
  expect(observePublication(previous, {...broadcast,health:{...broadcast.health,lastPublishedSequence:undefined}}, now)).toBeNull()
})

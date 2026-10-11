import { expect, it } from 'vitest'
import { MockCmsApi } from './mock-cms-api'

it('keeps preview replay immutable, processes at most fifty and never resets terminal outcomes', async () => {
  const api = new MockCmsApi()
  const input = { entitlementCode: 'video.meeting-recordings.access' as const, audience: { kind: 'all' as const }, excludedMemberIds: [] }
  const preview = await api.previewEntitlementBatch(input, 'preview-key')
  expect(preview.counts.total).toBe(101)
  expect((await api.previewEntitlementBatch(input, 'preview-key')).id).toBe(preview.id)
  await expect(api.previewEntitlementBatch({ ...input, excludedMemberIds: ['one'] }, 'preview-key')).rejects.toMatchObject({ status: 409 })
  await expect(api.executeEntitlementBatch(preview.id)).rejects.toMatchObject({ status: 409 })
  await api.confirmEntitlementBatch(preview.id, preview.version, 'confirm-key')
  const first = await api.executeEntitlementBatch(preview.id)
  expect(first.counts.pending).toBe(49)
  await api.executeEntitlementBatch(preview.id)
  const completed = await api.getEntitlementBatch(preview.id)
  expect(completed.status).toBe('completed')
  expect(completed.counts.failed).toBeGreaterThan(0)
  expect(completed.counts.skippedChanged).toBeGreaterThan(0)
  expect(await api.executeEntitlementBatch(preview.id)).toEqual(completed)
  const page = await api.listEntitlementBatchItems(preview.id)
  expect(page.items).toHaveLength(50)
  expect(page.nextCursor).toBe('50')
})

it('simulates a committed execute response loss and exposes durable progress on the same batch', async () => {
  const api = new MockCmsApi()
  const preview = await api.previewEntitlementBatch({ entitlementCode: 'bulletin.children.en.access', audience: { kind: 'all' }, excludedMemberIds: [] }, 'loss-preview')
  await api.confirmEntitlementBatch(preview.id, preview.version, 'loss-confirm')
  await expect(api.executeEntitlementBatch(preview.id)).rejects.toBeInstanceOf(TypeError)
  expect((await api.getEntitlementBatch(preview.id)).counts.pending).toBe(49)
  expect((await api.executeEntitlementBatch(preview.id)).status).toBe('completed')
})

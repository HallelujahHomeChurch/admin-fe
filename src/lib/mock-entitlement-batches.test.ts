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

it('pages candidates by UUID and searches available secondary identity', async () => {
  const api = new MockCmsApi()
  const query = { entitlementCode: 'video.meeting-recordings.access' as const, audienceKind: 'all' as const, q: 'example.test', limit: 50 }
  const first = await api.listEntitlementBatchCandidates(query)
  expect(first.items).toHaveLength(50)
  expect(first.nextCursor).toBe(first.items.at(-1)?.id)
  const second = await api.listEntitlementBatchCandidates({ ...query, cursor: first.nextCursor })
  expect(second.items).toHaveLength(50)
  expect(second.items.some(member => first.items.some(previous => previous.id === member.id))).toBe(false)
  const last = await api.listEntitlementBatchCandidates({ ...query, cursor: second.nextCursor })
  expect(last.items).toHaveLength(1)
  expect(last.nextCursor).toBeUndefined()
  await expect(api.listEntitlementBatchCandidates({ ...query, q: 'a' })).rejects.toMatchObject({ status: 400 })
  await expect(api.listEntitlementBatchCandidates({ ...query, limit: 51 })).rejects.toMatchObject({ status: 400 })
  await expect(api.listEntitlementBatchCandidates({ ...query, cursor: 'unknown' })).rejects.toMatchObject({ status: 400 })
})
it('rejects an exclusion outside the explicit selection as editable validation', async () => {
  const api = new MockCmsApi()
  await expect(api.previewEntitlementBatch({ entitlementCode: 'video.meeting-recordings.access', audience: { kind: 'members', memberIds: ['one'] }, excludedMemberIds: ['two'] }, 'invalid-subset')).rejects.toMatchObject({ status: 400 })
})

it('validates candidate query bounds as trimmed Unicode code points', async () => {
  const api = new MockCmsApi()
  const query = { entitlementCode: 'video.meeting-recordings.access' as const, audienceKind: 'all' as const }
  await expect(api.listEntitlementBatchCandidates({ ...query, q: ' 𠮷 ' })).rejects.toMatchObject({ status: 400 })
  await expect(api.listEntitlementBatchCandidates({ ...query, q: ' 𠮷𠮷 ' })).resolves.toMatchObject({ items: [] })
  await expect(api.listEntitlementBatchCandidates({ ...query, q: '𠮷'.repeat(200) })).resolves.toMatchObject({ items: [] })
  await expect(api.listEntitlementBatchCandidates({ ...query, q: '𠮷'.repeat(201) })).rejects.toMatchObject({ status: 400 })
  await expect(api.listEntitlementBatchCandidates({ ...query, q: 'a'.repeat(201) })).rejects.toMatchObject({ status: 400 })
})

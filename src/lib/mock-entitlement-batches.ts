import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import type { ChurchUnit, EntitlementBatchCandidateQuery, EntitlementBatchCandidatePage, EntitlementBatch, EntitlementBatchCode, EntitlementBatchItemPage, EntitlementBatchOptions, EntitlementBatchPreviewInput } from './operations-api'

export const mockBatchMembers = Array.from({ length: 101 }, (_, index) => ({ id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`, accountUserId: `demo-${index + 1}`, account: { accountUserId: `demo-${index + 1}`, displayName: `Demo member ${index + 1}`, email: `demo-${index + 1}@example.test` }, version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }))
const codes: EntitlementBatchCode[] = ['bulletin.general.zh-Hant.access', 'bulletin.general.zh-Hans.access', 'bulletin.general.en.access', 'bulletin.children.zh-Hant.access', 'bulletin.children.en.access', 'video.meeting-recordings.access']

export function createMockEntitlementBatches(units: () => ChurchUnit[]) {
  const batches = new Map<string, { batch: EntitlementBatch; items: EntitlementBatchItemPage['items'] }>()
  const previews = new Map<string, { fingerprint: string; id: string }>()
  const confirmations = new Map<string, { id: string; version: number }>()
  function get(id: string) { const value = batches.get(id); if (!value) throw new OperationsApiError(404, 'not_found'); return value }
  function update(id: string) {
    const value = get(id); const counts = value.batch.counts
    Object.assign(counts, { total: value.items.length, pending: 0, granted: 0, alreadyGranted: 0, excluded: 0, ineligible: 0, skippedChanged: 0, failed: 0 })
    for (const item of value.items) counts[item.status === 'already_granted' ? 'alreadyGranted' : item.status === 'skipped_changed' ? 'skippedChanged' : item.status]++
    return structuredClone(value.batch)
  }
  function execute(id: string) {
      const value = get(id)
      if (value.batch.status === 'completed') return structuredClone(value.batch)
      if (value.batch.status !== 'confirmed') throw new OperationsApiError(409, 'not_confirmed')
      for (const item of value.items.filter(item => item.status === 'pending').slice(0, 50)) {
        // Synthetic fixtures include non-retryable changed and failed outcomes; they never call individual grant APIs.
        item.status = item.memberId === mockBatchMembers[2].id ? 'skipped_changed' : item.memberId === mockBatchMembers[3].id ? 'failed' : 'granted'
        if (item.status === 'skipped_changed') item.reasonCode = 'entitlement_changed'
        if (item.status === 'failed') item.reasonCode = 'failed'
      }
      update(id); value.batch.version++
      if (!value.batch.counts.pending) value.batch.status = 'completed'
      return structuredClone(value.batch)
  }
  return {
    async listEntitlementBatchCandidates(params: EntitlementBatchCandidateQuery & { signal?: AbortSignal }): Promise<EntitlementBatchCandidatePage> {
      const queryLength = Array.from(params.q.trim()).length
      const q = params.q.trim().toLocaleLowerCase()
      if (!codes.includes(params.entitlementCode) || queryLength < 2 || queryLength > 200 || (params.limit !== undefined && (params.limit < 1 || params.limit > 50)) || (params.audienceKind === 'all' && params.unitId) || (params.audienceKind === 'church' && !units().some(unit => unit.id === params.unitId && unit.kind === 'church' && unit.status === 'active'))) throw new OperationsApiError(400, 'invalid_request')
      if (params.cursor && !mockBatchMembers.some(member => member.id === params.cursor)) throw new OperationsApiError(400, 'invalid_request')
      const matching = mockBatchMembers.filter(member => (!params.cursor || member.id > params.cursor) && `${member.account.displayName} ${member.account.email}`.toLocaleLowerCase().includes(q))
      const items = matching.slice(0, params.limit ?? 50)
      return { items: structuredClone(items), ...(matching.length > items.length ? { nextCursor: items.at(-1)!.id } : {}) }
    },
    async getEntitlementBatchOptions(_signal?: AbortSignal): Promise<EntitlementBatchOptions> { return { global: true, entitlementCodes: [...codes], audienceKinds: ['all', 'church', 'members'], units: units().filter(unit => unit.status === 'active').map(unit => ({ id: unit.id, kind: unit.kind, name: unit.name, entitlementCodes: [...codes] })) } },
    async previewEntitlementBatch(input: EntitlementBatchPreviewInput, key: string) {
      const fingerprint = JSON.stringify(input); const previous = previews.get(key)
      if (previous) { if (previous.fingerprint !== fingerprint) throw new OperationsApiError(409, 'idempotency_conflict'); return structuredClone(get(previous.id).batch) }
      if (!codes.includes(input.entitlementCode) || (input.audience.kind === 'church' && !units().some(unit => input.audience.kind === 'church' && unit.id === input.audience.churchOrgUnitId && unit.kind === 'church'))) throw new OperationsApiError(400, 'invalid_input')
      if (input.audience.kind === 'members' && input.excludedMemberIds.some(id => input.audience.kind === 'members' && !input.audience.memberIds.includes(id))) throw new OperationsApiError(400, 'invalid_request')
      const chosen = input.audience.kind === 'members' ? mockBatchMembers.filter(member => input.audience.kind === 'members' && input.audience.memberIds.includes(member.id)) : mockBatchMembers
      const id = crypto.randomUUID()
      const items: EntitlementBatchItemPage['items'] = chosen.map(member => ({ id: crypto.randomUUID(), memberId: member.id, displayName: member.account.displayName, displayEmail: member.account.email, status: input.excludedMemberIds.includes(member.id) ? 'excluded' : member.id === mockBatchMembers[0].id ? 'already_granted' : member.id === mockBatchMembers[1].id ? 'ineligible' : 'pending' }))
      const batch: EntitlementBatch = { id, version: 1, status: 'preview', entitlementCode: input.entitlementCode, source: 'manual_assignment', audience: structuredClone(input.audience), excludedMemberIds: [...input.excludedMemberIds], createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1800000).toISOString(), counts: { total: items.length, pending: 0, granted: 0, alreadyGranted: 0, excluded: 0, ineligible: 0, skippedChanged: 0, failed: 0 } }
      batches.set(id, { batch, items }); previews.set(key, { fingerprint, id }); return update(id)
    },
    async getEntitlementBatch(id: string, _signal?: AbortSignal) { return structuredClone(get(id).batch) },
    async listEntitlementBatchItems(id: string, cursor?: string, _signal?: AbortSignal): Promise<EntitlementBatchItemPage> {
      const value = get(id); const start = Number(cursor ?? 0)
      if (!Number.isInteger(start) || start < 0) throw new OperationsApiError(400, 'invalid_cursor')
      return { items: structuredClone(value.items.slice(start, start + 50)), ...(start + 50 < value.items.length ? { nextCursor: String(start + 50) } : {}) }
    },
    async confirmEntitlementBatch(id: string, version: number, key: string) {
      const value = get(id); const previous = confirmations.get(key)
      if (previous) { if (previous.id !== id || previous.version !== version) throw new OperationsApiError(409, 'idempotency_conflict'); return structuredClone(value.batch) }
      if (value.batch.status !== 'preview' || value.batch.version !== version) throw new OperationsApiError(409, 'version_conflict')
      if (Date.parse(value.batch.expiresAt) <= Date.now()) { value.batch.status = 'expired'; throw new OperationsApiError(410, 'expired') }
      Object.assign(value.batch, { status: 'confirmed', version: version + 1, confirmedAt: new Date().toISOString(), executeUntil: new Date(Date.now() + 86400000).toISOString() }); confirmations.set(key, { id, version })
      const accepted = structuredClone(value.batch)
      // Simulate the server runner independently of subsequent browser requests.
      const run = () => { const value = execute(id); if (value.status === 'confirmed') setTimeout(run, 200) }
      setTimeout(run, 200)
      return accepted
    },
    async executeEntitlementBatch(id: string) { return execute(id)
    },
  }
}

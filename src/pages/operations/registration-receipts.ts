import type { OperationsApi } from '../../lib/operations-api'

type Change = OperationsApi['registrations']['changeRegistrationEvent']
type Action = Parameters<Change>[1]
type Receipt = Awaited<ReturnType<Change>>

export function registrationId(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value) &&
    value !== '00000000-0000-0000-0000-000000000000'
}

export function matchesEventReceipt(command: Action, receipt: Receipt, previous?: Receipt) {
  if (!registrationId(receipt?.eventVersion) ||
      ('eventVersion' in command && receipt.eventVersion === command.eventVersion)) return false
  const { action } = command
  const reset = action === 'archive' || action === 'restore' || action === 'create'
  const published = !reset && (action === 'publish' || (action !== 'unpublish' && previous?.published === true))
  const open = !reset && (action === 'open' || (action !== 'close' && previous?.open === true))
  return receipt.archived === (action === 'archive') &&
    receipt.published === published && receipt.open === open
}

// SDK copies loaded by distinct browser bundles need not share a prototype.
// This status can only discard stale data or force a fresh authority check.
export function registrationFailureStatus(reason: unknown) {
  if (!reason || typeof reason !== 'object' || !('name' in reason) || reason.name !== 'OperationsApiError'
    || !('status' in reason) || typeof reason.status !== 'number') return 0
  return reason.status
}

import type { TransferRow as Pending } from '@hallelujahhomechurch/operations-client/secure-transfer'

export function canReopen(row: Pending) {
  return 'reusable' in row && row.reusable === true
}

export function firstOpened(row: Pending) {
  return 'firstOpenedAt' in row && typeof row.firstOpenedAt === 'number' && Number.isSafeInteger(row.firstOpenedAt)
    ? row.firstOpenedAt : undefined
}

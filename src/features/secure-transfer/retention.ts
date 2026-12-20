import type { TransferRow as Pending } from '@hallelujahhomechurch/operations-client/secure-transfer'

export function canReopen(row: Pending) {
  return 'reusable' in row && row.reusable === true
}

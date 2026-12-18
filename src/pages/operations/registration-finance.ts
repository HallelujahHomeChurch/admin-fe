import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import type { PaymentSource } from '../../features/registration/RegistrationPayment'
import type { OperationsApi } from '../../lib/operations-api'
import { registrationId } from './registration-receipts'

export type Client = OperationsApi['registrations']
export type Statement = Awaited<ReturnType<Client['queryRegistrationFees']>>
export type Scope = { event: string; version: string; title: string }
export const registrationFee = '00000000-0000-4000-8000-000000000001'

export function registrationGrants(permissions: readonly string[]) {
  const has = (scope: string) => permissions.includes('operations:registrations:' + scope)
  const manage = has('manage')
  const finance = manage && has('finance')
  return {
    finance, collect: finance && has('collect'), refund: finance && has('refund'),
    notify: manage && has('notify'), documents: manage && has('documents'),
    family: manage && has('family'), logistics: manage && has('logistics'), export: manage && has('export'),
  }
}

export function verifyReceipt(result: Awaited<ReturnType<Client['collectRegistrationFees']>>, amount: number, previous?: string) {
  if (!registrationId(result?.ledgerVersion) || result.ledgerVersion === previous || result.amount !== amount)
    throw Error('Unverified fee receipt')
}

export async function statement(client: Client, scope: Scope, personId: string, signal: AbortSignal) {
  if (!registrationId(personId)) throw Error()
  const data = await client.queryRegistrationFees(scope.event, { personId, eventVersion: scope.version }, signal)
  signal.throwIfAborted()
  if (data.currency !== 'TWD' || !Array.isArray(data.items) || !Array.isArray(data.payments) ||
      ((data.items.length || data.payments.length || data.ledgerVersion !== undefined) && !registrationId(data.ledgerVersion)) ||
      data.items.length > 1) throw Error()
  for (const item of data.items) {
    if (item.itemId !== registrationFee || !Number.isSafeInteger(item.paid) || item.paid < 0 ||
      (item.due === undefined ? item.paid !== 0 : !Number.isSafeInteger(item.due) || item.due < item.paid)) throw Error()
  }
  const revisions = new Set<string>()
  for (const payment of data.payments) {
    if (!registrationId(payment.revision) || revisions.has(payment.revision) || !['cash', 'transfer'].includes(payment.method) ||
      !Number.isSafeInteger(payment.amount) || payment.amount < 1 || !Array.isArray(payment.lines) ||
      !payment.lines.some(line => line.personId === personId) ||
      payment.lines.some(line => !registrationId(line.personId) || line.itemId !== registrationFee ||
        !Number.isSafeInteger(line.amount) || line.amount < 1) ||
      payment.lines.reduce((sum, line) => sum + line.amount, 0) !== payment.amount) throw Error()
    revisions.add(payment.revision)
  }
  return data
}

type People = readonly { id: string; label: string; balance: number | null }[]
export function paymentSource(client: Client, scope: Scope, people: People): PaymentSource {
  return {
    async lookup(input, signal) {
      try {
        const rows = await Promise.all(people.map(async row => {
          const { items, ledgerVersion } = await statement(client, scope, row.id, signal)
          const fee = items[0]
          if (!ledgerVersion || fee?.due === undefined || fee.due - fee.paid !== row.balance) throw Error()
          return { ledgerVersion, person: row.id, label: row.label, item: fee.itemId, title: '報名費', due: row.balance }
        }))
        const ledger = rows[0]?.ledgerVersion
        if (!ledger || rows.some(row => row.ledgerVersion !== ledger)) return 'stale'
        return { ...input, ledger, items: rows, currency: 'TWD' }
      } catch (reason) {
        return reason instanceof OperationsApiError && [401, 403].includes(reason.status) ? 'forbidden' : 'stale'
      }
    },
    async post(input, signal) {
      try {
        const result = await client.collectRegistrationFees(scope.event, {
          eventVersion: scope.version, operationId: input.operation, ledgerVersion: input.ledger,
          amount: input.amount, method: input.method,
          lines: input.lines.map(({ person, item, amount }) => ({ personId: person, itemId: item, amount })),
        }, signal)
        verifyReceipt(result, input.amount, input.ledger)
        return 'recorded'
      } catch (reason) {
        if (reason instanceof OperationsApiError) {
          if ([401, 403].includes(reason.status)) return 'forbidden'
          if ([400, 404, 409, 410, 422].includes(reason.status)) return 'stale'
        }
        throw reason
      }
    },
  }
}

import { expect, it } from 'vitest'
import { createOperationsClient } from '@hallelujahhomechurch/operations-client'
import { paymentSource, registrationFee, registrationGrants, verifyReceipt } from './registration-finance'

const grant = (suffix: string) => 'operations:registrations:' + suffix
it('requires direct management plus each scope, with finance prerequisite for collecting and reversing', () => {
  const scopes = ['finance', 'collect', 'refund', 'documents', 'notify', 'export', 'family', 'logistics']
  for (const scope of scopes) {
    const permissions = ['*', grant('*'), ...scopes.filter(item => item !== scope).map(grant)]
    expect(Object.values(registrationGrants(permissions)).some(Boolean)).toBe(false)
    const result = registrationGrants([...permissions, grant('manage')])
    expect(result).toMatchObject({ [scope]: false })
    if (scope === 'finance') expect(result).toMatchObject({ collect: false, refund: false })
  }
  expect(Object.values(registrationGrants(['manage', ...scopes].map(grant))).every(Boolean)).toBe(true)
})

it('refuses a mismatched amount or stale version in a receipt', () => {
  const ledgerVersion = crypto.randomUUID()
  expect(() => verifyReceipt({ amount: 20, ledgerVersion }, -20)).toThrow()
  expect(() => verifyReceipt({ amount: 0, ledgerVersion }, 0, ledgerVersion)).toThrow()
})

it('requires the same ledger for every selected person before a combined receipt', async () => {
  const scope = { event: crypto.randomUUID(), version: crypto.randomUUID(), title: '合成' }
  const people = ['甲', '乙'].map(label => ({ label, id: crypto.randomUUID(), balance: 100 }))
  const ledgerVersion = crypto.randomUUID()
  const page = { ledgerVersion, currency: 'TWD', items: [{ itemId: registrationFee, due: 150, paid: 50 }], payments: [] }
  const results = [page, { ...page, ledgerVersion: crypto.randomUUID() }, page, page, { ledgerVersion: crypto.randomUUID(), amount: 200 }]
  const calls: Request[] = []
  const client = createOperationsClient({
    baseUrl: 'https://admin.invalid', getAccessToken: async () => null, refreshAfterUnauthorized: async () => null,
    fetcher: async input => {
      calls.push(new Request(input))
      return Response.json(results.shift())
    },
  })
  const source = paymentSource(client, scope, people)
  const signal = new AbortController().signal
  const input = { ...scope, person: people[0].id }
  expect(await source.lookup(input, signal)).toBe('stale')
  expect(await source.lookup(input, signal)).toMatchObject({ ledger: ledgerVersion, items: [{ due: 100 }, { due: 100 }] })
  const lines = people.map(person => ({ person: person.id, item: registrationFee, amount: 100 }))
  expect(await source.post({ ...input, ledger: ledgerVersion, operation: crypto.randomUUID(),
    method: 'transfer', amount: 200, currency: 'TWD', lines }, signal)).toBe('recorded')
  expect(calls[4].url).toBe('https://admin.invalid/api/admin/operations/registrations/events/' + scope.event + '/fees/collect')
  expect(await calls[4].json()).toMatchObject({ ledgerVersion, amount: 200, lines: people.map(({ id }) => ({
    personId: id, itemId: registrationFee, amount: 100,
  })) })
})

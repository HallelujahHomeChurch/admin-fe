import { expect, it } from 'vitest'
import { displayAccountName } from './account-display'

it('shows nickname and never falls back to email for an empty nickname', () => {
  const account = { email: 'private@example.com', first_name: 'Legacy', last_name: 'Name' }
  expect(displayAccountName({ ...account, nickname: 'Chosen alias' })).toBe('Chosen alias')
  expect(displayAccountName({ ...account, nickname: '' }, 'Member')).toBe('Member')
  expect(displayAccountName(account)).toBe('Legacy Name')
  expect(displayAccountName({ email: account.email }, 'Member')).toBe('Member')
})

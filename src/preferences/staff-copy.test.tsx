import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TransferInbox } from '../features/secure-transfer/TransferInbox'
import { LocaleProvider } from './locale-context'
import { staffEnglish } from './staff-en'

afterEach(() => {
  document.cookie = 'hhc_admin_locale=; Max-Age=0; Path=/'
})

it.each([
  ['zh-Hant', '開啟活動名稱{0}的訊息'],
  ['zh-Hans', '开启活動名稱{0}的讯息'],
  ['en', 'Open message from 活動名稱{0}'],
])('localizes the inbox without changing the sender name (%s)', (locale, label) => {
  document.cookie = 'hhc_admin_locale=' + locale + '; Path=/'
  const sentAt = Date.now()
  const row = { id: 'example', name: '活動名稱{0}', sentAt, expiresAt: sentAt + 600000, passwordRequired: true }
  render(<LocaleProvider><TransferInbox rows={[row]} connected onClaim={vi.fn()} /></LocaleProvider>)
  expect(screen.getByRole('button', { name: label })).toBeVisible()
  expect(screen.getByText(row.name)).toBeVisible()
})

it('keeps all message placeholders in English', () => {
  const slots = (text: string) => [...new Set(text.match(/\{\d+\}/g))].sort()
  for (const [source, english] of Object.entries(staffEnglish)) {
    expect(english.trim(), source).not.toBe('')
    expect(slots(english), source).toEqual(slots(source))
  }
})

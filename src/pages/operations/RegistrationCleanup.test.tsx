import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { RegistrationWindows, type WindowProps } from './RegistrationWindows'

it.each([true, false])('limits completed totals to the global admin (%s)', async (globalAdmin) => {
  const cleanup = [
    { eventId: crypto.randomUUID(), status: 'complete', purgeAt: '2027-05-08T16:00:00Z', entryCount: 90, confirmedCount: 120 },
    { eventId: crypto.randomUUID(), status: 'failed', purgeAt: '2027-05-08T16:00:00Z', entryCount: 8, confirmedCount: 9 },
  ]
  const props = {
    api: { query: vi.fn().mockResolvedValue({ rows: [], globalAdmin, cleanup }) }, back: vi.fn(),
  } as unknown as WindowProps
  render(<RegistrationWindows {...props} />)
  await screen.findByText('尚無排程。')
  expect(Boolean(screen.queryByText(/正式報名 90 筆，核准 120 人/))).toBe(globalAdmin)
  expect(screen.queryByText(/正式報名 8 筆/)).toBeNull()
})

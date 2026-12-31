import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { allocateFare, missingFares, receiptLeg, type Receipt } from './ticket-receipt'
import { ItineraryForm } from './ItineraryForm'
import type { Registration } from './annual-registration'

afterEach(cleanup)

it('keeps an exact integer total after overrides and rejects underfunded splits', () => {
  expect(allocateFare(3, 10000, true, {}).amounts).toEqual([3334, 3333, 3333])
  expect(allocateFare(3, 10000, true, { 1: 2501 }).amounts).toEqual([3750, 2501, 3749])
  expect(allocateFare(3, 10000, false, { 1: 2501 }).amount).toBe(22501)
  expect(allocateFare(3, 10000, true, { 1: 9999 }).valid).toBe(false)
  expect(allocateFare(2, 10000, true, { 0: 1000, 1: 9001 }).valid).toBe(false)
  expect(allocateFare(2, 10000, true, { 0: 1000, 1: 9000 }).valid).toBe(true)
  expect(allocateFare(2, 99999999, false, {}).valid).toBe(false)
})

function fixture(kind: Receipt['kind'], setup?: (rows: Registration[]) => void) {
  const rows: Registration[] = ['甲', '乙'].map((name, i) => ({
    name,
    code: 'AAAA1111-0' + (i + 1),
    entryId: 'entry',
    subjectId: String(i),
    revision: 'rev',
    mode: 'office',
    editable: true,
    out: true,
    back: false,
    progress: 'booking',
    canEdit: false,
    canRegister: true,
    canCorrectLeg: true,
    legs: [
      {
        direction: 'out',
        date: '2027-04-03',
        time: '08:45',
        zone: 'Asia/Taipei',
        flight: 'CI721',
        route: 'TPE-KUL',
        office: true,
        purchaseDate: '2026-01-02',
        payer: kind === 'replace' ? 'office' : undefined,
        amount: kind === 'replace' ? 1000 : undefined,
      },
    ],
  }))
  setup?.(rows)
  const save = vi.fn()
  render(
    <ItineraryForm
      people={rows}
      samePurchase
      groups={[]}
      busy={false}
      cancel={() => {}}
      save={save}
      billing={{
        kind,
        rows,
        payers: new Map(),
        targets: kind === 'purchase' ? undefined : ['out', 'out'],
        original: kind === 'replace' ? 'T-0011' : undefined,
      }}
    />,
  )
  return { save, rows }
}

it('fills only missing fares, retains date and creates one shared receipt without a second dialog', () => {
  const { save, rows } = fixture('fill')
  expect(missingFares(rows[0])).toEqual(['out'])
  expect(missingFares({ ...rows[0], hasDraft: true })).toEqual([])
  expect(missingFares({ ...rows[0], hasDraft: true, emptyDraft: true })).toEqual(['out'])
  expect(missingFares({ ...rows[0], paymentRestricted: true })).toEqual([])
  fireEvent.click(screen.getByRole('radio', { name: /辦公室付款/ }))
  fireEvent.click(screen.getByText('改填交易總額'))
  fireEvent.change(screen.getByLabelText(/交易總額/), { target: { value: '25001' } })
  fireEvent.click(screen.getByText('補登並入帳'))
  expect(save).toHaveBeenCalledTimes(1)
  expect(save.mock.calls[0][1]).toMatchObject({
    kind: 'fill',
    payer: 'office',
    date: '2026-01-02',
    amount: 25001,
    lines: [
      { leg: 'out', amount: 12501 },
      { leg: 'out', amount: 12500 },
    ],
  })
})

it('edits a whole receipt with one price exception and prevents unchanged submissions', () => {
  const { save, rows } = fixture('replace')
  expect(receiptLeg({ ...rows[0], sharedRefs: { out: 'T-0011' } }, 'T-0011')).toBe('out')
  expect(screen.getByText('儲存整筆更正').closest('button')).toBeDisabled()
  fireEvent.change(screen.getByLabelText('乙 · 票款'), { target: { value: '800' } })
  fireEvent.click(screen.getByText('儲存整筆更正'))
  expect(save.mock.calls[0][1]).toMatchObject({
    original: 'T-0011',
    amount: 1800,
    lines: [{ amount: 1000 }, { amount: 800 }],
  })
})
it('records only the missing return flight and links the amount to each payer', () => {
  const { save } = fixture('purchase')
  fireEvent.click(screen.getByRole('radio', { name: /各自付款/ }))
  for (const [label, value] of [
    [/航班號碼/, 'CI722'],
    [/航線/, 'KUL-TPE'],
    [/當地日期/, '2027-04-08'],
    [/起飛時間/, '14:45'],
    [/購票日期/, '2026-01-02'],
    [/每人票價/, '12000'],
  ] as const)
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  fireEvent.click(screen.getByText('登記並入帳'))
  expect(save.mock.calls[0][1]).toMatchObject({
    kind: 'purchase',
    amount: 24000,
    payer: 'each',
    lines: [{ leg: 'back' }, { leg: 'back' }],
  })
})

it('never applies one recorded memo to the rest of an unpaid selection', () => {
  const { save } = fixture('fill', (rows) => {
    rows[0].legs[0].amount = 3300
  })
  fireEvent.click(screen.getByRole('radio', { name: /辦公室付款/ }))
  expect(screen.getByLabelText('甲 · 票款')).toHaveValue(3300)
  expect(screen.getByLabelText('乙 · 票款')).toHaveValue(null)
  fireEvent.click(screen.getByText('補登並入帳'))
  expect(save).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText(/每人票價/), { target: { value: '4100' } })
  fireEvent.click(screen.getByText('補登並入帳'))
  expect(save.mock.calls[0][1].amount).toBe(7400)
})

it('separates different purchase dates before allowing a shared posting', () => {
  const { save } = fixture('fill', (rows) => {
    rows[1].legs[0].purchaseDate = '2026-01-03'
  })
  expect(screen.getByRole('alert')).toHaveTextContent('分批補款')
  expect(screen.getByRole('button', { name: '補登並入帳' })).toBeDisabled()
  expect(save).not.toHaveBeenCalled()
})

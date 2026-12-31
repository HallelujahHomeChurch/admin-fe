import { segmentGroups } from './ticket-flight'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../preferences/locale-context'
import { TicketRegistrationDialog } from './TicketRegistrationDialog'
import { formatPayerLabel, resolvePayerMode } from './TicketSelectors'
import type { Registration, TicketForm } from './annual-registration'

afterEach(cleanup)

function makePerson(overrides: Partial<Registration> = {}): Registration {
  return {
    entryId: '11111111-1111-4111-8111-111111111111',
    subjectId: '22222222-2222-4222-8222-222222222222',
    revision: '33333333-3333-4333-8333-333333333333',
    code: 'AAAA1111-01',
    name: '測試人員',
    mode: 'office',
    editable: true,
    out: false,
    back: false,
    progress: 'booking',
    canRegister: true,
    canEdit: false,
    legs: [],
    ...overrides,
  }
}

describe('TicketSelectors payer helpers', () => {
  it('resolves existing payer codes without requiring re-selection', () => {
    expect(resolvePayerMode(undefined, 'AAAA1111-01')).toBe('none')
    expect(resolvePayerMode('', 'AAAA1111-01')).toBe('none')
    expect(resolvePayerMode('office', 'AAAA1111-01')).toBe('office')
    expect(resolvePayerMode('AAAA1111-01', 'AAAA1111-01')).toBe('self_paid')
    expect(resolvePayerMode('BBBB2222-01', 'AAAA1111-01')).toBe('other')
    expect(resolvePayerMode('P-0001', 'AAAA1111-01')).toBe('other')
  })

  it('formats payer labels using the roster map', () => {
    const payers = new Map([
      ['BBBB2222-01', '王大明'],
      ['P-0001', '外部代墊人'],
    ])
    expect(formatPayerLabel(undefined, payers)).toBe('—')
    expect(formatPayerLabel('office', payers)).toBe('辦公室')
    expect(formatPayerLabel('BBBB2222-01', payers)).toBe('王大明 · BBBB2222-01')
    expect(formatPayerLabel('P-0001', payers)).toBe('外部代墊人 · P-0001')
  })
})

describe('TicketRegistrationDialog', () => {
  const groups = [{ id: 'plan', version: 'v1', name: '團體', default: true, flight: {
    outFlight: 'ZZ101', outDate: '2027-06-01', outTime: '09:00', outZone: 'Asia/Taipei', outRoute: 'TPE-KUL',
    backFlight: 'ZZ102', backDate: '2027-06-08', backTime: '19:00', backZone: 'Asia/Kuala_Lumpur', backRoute: 'KUL-TPE',
  } }]

  it('takes both overseas flights directly even with a default office plan', async () => {
    const person = makePerson({ mode: 'overseas' })
    const save = vi.fn().mockResolvedValue(person)
    render(<TicketRegistrationDialog person={person} groups={groups} title="測試" english=""
      save={save} close={vi.fn()} reload={vi.fn()} />)
    expect(screen.queryByText(/套用既有航班/)).toBeNull()
    expect(screen.queryByLabelText('票款（NT$）')).toBeNull()
    expect(screen.queryByRole('radio', { name: /辦公室付款/ })).toBeNull()
    for (const [key, value] of Object.entries({
      outFlight: 'AA123', outRoute: 'HKG-KUL', outDate: '2027-06-02', outTime: '10:30',
      backFlight: 'AA456', backRoute: 'SIN-HKG', backDate: '2027-06-09', backTime: '13:20',
    })) fireEvent.change(document.querySelector(`[name="${key}"]`)!, { target: { value } })
    fireEvent.click(screen.getByText('完成登記'))
    await waitFor(() => expect(save.mock.calls.at(-1)?.[0]).toBe('finish'))
    const form: TicketForm = save.mock.calls.at(-1)![2]
    expect(form.payer).toBeUndefined()
    expect(form.legs.map(({flight, route}) => [flight, route]))
      .toEqual([['AA123', 'HKG-KUL'], ['AA456', 'SIN-HKG']])
  })

  it.each(['去程', '回程'])('posts only the office fare when %s is self-arranged', async name => {
    const person = makePerson({ canChooseArrangement: true })
    const save = vi.fn().mockResolvedValue(person)
    render(<TicketRegistrationDialog person={person} groups={groups} title="測試" english=""
      save={save} close={vi.fn()} reload={vi.fn()} />)
    fireEvent.click(within(screen.getByRole('group', { name: name + '訂票方式' })).getByText('自行安排'))
    expect(screen.getByText('只分攤辦公室代訂的航段。')).toBeVisible()
    expect(screen.getAllByRole('button', { name: /套用既有航班/ })).toHaveLength(1)
    for (const [key, value] of Object.entries({
      outFlight: 'AA123', outRoute: 'HKG-KUL', outDate: '2027-06-02', outTime: '10:30',
      backFlight: 'AA456', backRoute: 'SIN-HKG', backDate: '2027-06-09', backTime: '13:20',
    })) fireEvent.change(document.querySelector(`[name="${key}"]`)!, { target: { value } })
    fireEvent.click(screen.getByRole('radio', { name: /辦公室付款/ }))
    fireEvent.change(screen.getByLabelText('購票日期'), { target: { value: '2025-01-01' } })
    fireEvent.change(screen.getByLabelText('票款（NT$）'), { target: { value: '4000' } })
    fireEvent.click(screen.getByText('完成登記'))
    await waitFor(() => expect(save.mock.calls.at(-1)?.[0]).toBe('finish'))
    const form: TicketForm = save.mock.calls.at(-1)![2]
    expect(form).toMatchObject({ payer: 'office', amount: 4000 })
    const self = name === '去程' ? 0 : 1
    expect(form.legs[self].selfArranged).toBe(true)
    expect(form.legs[self].purchaseDate).toBeUndefined()
    expect(form.legs[1-self].purchaseDate).toBe('2025-01-01')
    expect(form.legs[1-self].selfArranged).toBeUndefined()
  })

  it('requires confirmation before clearing a draft fare and hides payment for a self-arranged leg', async () => {
    const person = makePerson({ canChooseArrangement: true, out: true,
      legs: [{ direction:'out', flight:'AA123', route:'HKG-KUL', date:'2027-06-02', time:'10:30', zone:'Asia/Hong_Kong', office:true }],
      draft: { payer: 'office', amount: 100,
      legs: [{ direction:'back', flight:'AA456', route:'SIN-HKG', date:'2027-06-09', time:'13:20', zone:'Asia/Singapore' }] } })
    const save = vi.fn().mockResolvedValue(person)
    render(<TicketRegistrationDialog person={person} groups={groups} title="測試" english=""
      save={save} close={vi.fn()} reload={vi.fn()} />)
    fireEvent.click(screen.getByText('自行安排'))
    fireEvent.click(await screen.findByText('確定'))
    expect(screen.queryByLabelText('票款（NT$）')).toBeNull()
    fireEvent.click(screen.getByText('完成登記'))
    await waitFor(() => expect(save.mock.calls.at(-1)?.[0]).toBe('finish'))
    expect(save.mock.calls.at(-1)![2].payer).toBeUndefined()
    expect(save.mock.calls.at(-1)![2].amount).toBeUndefined()
  })

  it.each(['special', 'office'] as const)('uses the right direction and clears only the changed preset for %s', async mode => {
    const person = makePerson({ mode })
    const save = vi.fn().mockResolvedValue(person)
    render(<TicketRegistrationDialog person={person} groups={groups} title="測試" english=""
      save={save} close={vi.fn()} reload={vi.fn()} />)
    const user = userEvent.setup()
    const picker = (leg: string) => screen.getByRole('button', { name: new RegExp(leg + '.*套用既有航班') })
    await user.click(picker('去程'))
    await user.click(await screen.findByRole('option', { name: /ZZ101.*2027-06-01/ }))
    await user.click(picker('回程'))
    await user.click(await screen.findByRole('option', { name: /ZZ102.*2027-06-08/ }))
    expect(picker('回程')).toHaveTextContent('ZZ102')
    fireEvent.change(screen.getByDisplayValue('ZZ102'), { target: { value: 'XX708' } })
    expect(picker('回程')).not.toHaveTextContent('ZZ102')
    expect(picker('去程')).toHaveTextContent('ZZ101')
    fireEvent.change(screen.getByDisplayValue('KUL-TPE'), { target: { value: 'SIN-TPE' } })
    fireEvent.click(screen.getByText('完成登記'))
    await waitFor(() => expect(save.mock.calls.at(-1)?.[0]).toBe('finish'))
    const form: TicketForm = save.mock.calls.at(-1)![2]
    expect(form.payer).toBeUndefined()
    expect(form.legs).toMatchObject([{ flight: 'ZZ101', route: 'TPE-KUL' }, { flight: 'XX708', route: 'SIN-TPE' }])
    expect(JSON.stringify(form)).not.toContain('plan')
  })

  it('keeps both legacy purchase records visible until explicitly reconciled', async () => {
    const person = makePerson({ mode: 'overseas', canEdit: true, sharedPurchase: true, out: true, back: true,
      legs: [
        { direction: 'out', flight: 'AA001', route: 'HKG-KUL', date: '2027-06-02', time: '10:00', zone: 'Asia/Hong_Kong',
          purchaseDate: '2025-01-01', platform: 'Trip.com', ticketNumber: '001' },
        { direction: 'back', flight: 'BB002', route: 'SIN-HKG', date: '2027-06-10', time: '14:00', zone: 'Asia/Singapore',
          purchaseDate: '2025-01-03', platform: 'Agoda', ticketNumber: '002' },
      ] })
    const save = vi.fn().mockResolvedValue(person)
    render(<TicketRegistrationDialog person={person} groups={groups} title="測試" english=""
      save={save} close={vi.fn()} reload={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/購票日期.*平台/)
    expect(screen.getByRole('button', { name:/去程.*2025-01-01.*Trip.com/ })).toBeVisible()
    expect(screen.getByText('儲存變更').closest('button')).toBeDisabled()
    expect(save).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name:/回程.*2025-01-03.*Agoda/ }))
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByText('儲存變更'))
    await waitFor(() => expect(save.mock.calls.at(-1)?.[0]).toBe('finish'))
    expect(save.mock.calls.at(-1)![2].legs).toMatchObject([
      { purchaseDate: '2025-01-03', platform: 'Agoda', ticketNumber: '001' },
      { purchaseDate: '2025-01-03', platform: 'Agoda', ticketNumber: '002' },
    ])
    expect(person.legs[0].platform).toBe('Trip.com')
  })

  it('finishes a restored special trip with clean references and no payment', async () => {
    const leg = { date: '2027-05-01', time: '08:30', zone: 'Asia/Taipei', platform: ' Trip.com ',
      bookingCode: ' TEST01 ', ticketNumber: ' 012-345 ', purchaseDate: '2025-01-01' }
    const person = makePerson({ mode: 'special', draft: { amount: 1234, order: ' 00123 ', legs: [
      { ...leg, direction: 'out', flight: 'AA101', route: ' TPE-KUL' },
      { ...leg, direction: 'back', date: '2027-05-09', zone: 'Asia/Singapore', flight: ' AA102　', route: 'SIN-TPE' },
    ] } })
    const save = vi.fn().mockResolvedValue(person)
    render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english=""
      save={save} close={vi.fn()} reload={vi.fn()} />)
    expect(screen.getByText('僅備忘、未入帳')).toBeVisible()
    expect(screen.queryByRole('radio', { name: /辦公室付款/ })).toBeNull()
    fireEvent.click(screen.getByText('完成登記'))
    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    expect(save.mock.calls[0][0]).toBe('finish')
    const payload = save.mock.calls[0][2]
    expect(payload.payer).toBeUndefined()
    expect(payload).toMatchObject({ amount: 1234, order: '00123', legs: [
      { route: 'TPE-KUL', flight: 'AA101', platform: 'Trip.com' },
      { route: 'SIN-TPE', flight: 'AA102', zone: 'Asia/Singapore', bookingCode: 'TEST01', ticketNumber: '012-345' },
    ] })
  })

  it('focuses the faulty leg and allows correction without losing the draft', async () => {
    const person = makePerson({ mode: 'special', draft: { oneWay: true, legs: [
      { direction: 'back', date: '2027-05-09', time: '10:00', zone: 'Asia/Taipei', route: 'KUL-TPE', flight: '   ' },
    ] } })
    const save = vi.fn().mockResolvedValue(person)
    render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english=""
      save={save} close={vi.fn()} reload={vi.fn()} />)
    fireEvent.click(screen.getByText('完成登記'))
    expect(screen.getByRole('alert')).toHaveTextContent(/回程.*航班號碼/)
    const flight = screen.getByLabelText(/航班號碼/)
    expect(flight).toHaveFocus()
    expect(save).not.toHaveBeenCalled()
    fireEvent.change(flight, { target: { value: ' XX 101 ' } })
    fireEvent.change(screen.getByLabelText(/訂位代號/), { target: { value: 'BAD CODE' } })
    fireEvent.click(screen.getByText('完成登記'))
    expect(screen.getByRole('alert')).toHaveTextContent(/回程.*訂位代號/)
    expect(screen.getByLabelText(/訂位代號/)).toHaveFocus()
    fireEvent.change(screen.getByLabelText(/訂位代號/), { target: { value: ' AA123 ' } })
    fireEvent.click(screen.getByText('完成登記'))
    await waitFor(() => expect(save.mock.calls.map(([action]) => action)).toEqual(['draft', 'finish']))
    expect(save.mock.calls[1][2].legs[0]).toMatchObject({ flight: 'XX 101', bookingCode: 'AA123' })
  })

  it('localizes flight entry and the passport copy action without translating the name', async () => {
    document.cookie = 'hhc_admin_locale=en; Path=/'
    try {
      const user = userEvent.setup()
      render(<LocaleProvider><TicketRegistrationDialog person={makePerson()} groups={[]} title="測試人員"
        english="CHEN TEST" save={vi.fn()} close={vi.fn()} reload={vi.fn()} /></LocaleProvider>)
      expect(screen.getByText('測試人員')).toBeVisible()
      expect(screen.getByRole('button', { name: 'Copy passport name' })).toBeVisible()
      await user.click(screen.getByRole('radio', { name: /Paid by someone else/ }))
      expect(screen.getByLabelText('Fare (NT$)')).toBeVisible()
      expect(screen.getByRole('alert')).toHaveTextContent('Select a payer or change the payment method.')
    } finally {
      document.cookie = 'hhc_admin_locale=; Max-Age=0; Path=/'
    }
  })

  it('restores existing other-payer draft and validates missing other payer', async () => {
    const user = userEvent.setup()
    const save = vi.fn().mockImplementation(async (_action, p) => p)
    const payers = new Map([
      ['AAAA1111-01', '測試人員'],
      ['BBBB2222-01', '王大明'],
      ['P-0001', '外部代墊人'],
    ])
    const person = makePerson({
      draft: {
        legs: [
          {
            direction: 'out',
            flight: 'JX725',
            route: 'TPE-KUL',
            date: '2027-04-03',
            time: '11:15',
            zone: 'Asia/Taipei',
            purchaseDate: '2026-12-20',
          },
        ],
        payer: 'BBBB2222-01',
        amount: 12000,
        oneWay: true,
      },
    })

    render(
      <TicketRegistrationDialog
        person={person}
        groups={[]}
        title="測試人員"
        english="CHEN TEST"
        payers={payers}
        save={save}
        close={vi.fn()}
        reload={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: '複製護照英文姓名' })).toBeVisible()
    expect(screen.getByRole('radio', { name: /由其他人付款/ })).toBeChecked()
    expect(screen.getByRole('button', { name: /實際付款人/ })).toHaveTextContent('王大明 · BBBB2222-01')

    await user.click(screen.getByRole('radio', { name: /僅登記行程（不計費）/ }))
    await user.click(screen.getByRole('radio', { name: /由其他人付款/ }))
    await user.click(screen.getByRole('button', { name: '完成登記' }))

    expect(screen.getByRole('alert')).toHaveTextContent('請選擇實際付款人或改選付款方式。')
    expect(save).not.toHaveBeenCalledWith('finish', expect.anything(), expect.anything(), expect.anything())
  })

  it.each(['pending', 'retry', 'add'])('protects a restored split fare until saved (%s)', async (mode) => {
    const user = userEvent.setup()
    const leg = { flight: 'JX725', route: 'TPE-KUL', date: '2027-04-03', time: '11:15', zone: 'Asia/Taipei' }
    const out = { ...leg, direction: 'out' as const, amount: 4200 }
    const back = { ...leg, direction: 'back' as const, amount: 2300 }
    const adding = mode === 'add'
    const person = makePerson({
      canEdit: true, out: true, back: !adding, canAddLeg: adding,
      legs: adding ? [out] : [out, back],
    })
    const form = { legs: [{ ...leg, direction: adding ? back.direction : out.direction }], amount: 4300 }
    const id = crypto.randomUUID()
    const resume = { revision: person.revision, field: -1, form, payerMode: 'none' as const,
      ...(mode === 'retry' ? { retry: { id, form } } : { pending: form }) }
    let complete!: (value: Registration) => void
    const saving = new Promise<Registration>((resolve) => { complete = resolve })
    const save = vi.fn().mockReturnValue(saving)
    const close = vi.fn()
    render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english=""
      resume={resume} save={save} close={close} reload={vi.fn()} />)
    const other = screen.getByRole('button', { name: adding ? '去程' : '回程' })
    expect(other).toBeDisabled()
    await user.click(screen.getByText('草稿未儲存，重試'))
    expect(other).toBeDisabled()
    expect(screen.getByLabelText('票款（NT$）')).toHaveValue(4300)
    complete({ ...person, revision: crypto.randomUUID(), draft: form })
    await screen.findByText('草稿已儲存')
    await user.click(other)
    await user.click(await screen.findByRole('button', { name: '確定' }))
    expect(screen.getByLabelText('票款（NT$）')).toHaveValue(adding ? 4200 : 2300)
    expect(screen.queryByText('草稿已儲存')).toBeNull()
    await user.click(screen.getByRole('button', { name: adding ? '回程' : '去程' }))
    expect(screen.getByLabelText('票款（NT$）')).toHaveValue(4300)
    expect(screen.getByText('草稿已儲存')).toBeVisible()
    await user.keyboard('{Escape}')
    expect(close).toHaveBeenCalledOnce()
    expect(save).toHaveBeenCalledOnce()
    expect(save).toHaveBeenCalledWith('draft', person, form, mode === 'retry' ? id : expect.any(String))
  })

  it('never saves an incomplete advance as unpaid on switch or close', async () => {
    const user = userEvent.setup()
    const person = makePerson({ canEdit: true, canAddLeg: true, out: true,
      legs: [{ direction: 'out', flight: 'JX725', route: 'TPE-KUL', date: '2027-04-03',
        time: '11:15', zone: 'Asia/Taipei', amount: 4200 }] })
    const save = vi.fn().mockResolvedValue(person)
    const close = vi.fn()
    render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english=""
      save={save} close={close} reload={vi.fn()} />)
    expect(screen.queryByText('草稿已儲存')).toBeNull()
    await user.click(screen.getByRole('radio', { name: /由其他人付款/ }))
    const picker = screen.getByRole('button', { name: /實際付款人/ })
    await user.keyboard('{Escape}')
    expect(picker).toHaveFocus()
    await user.click(screen.getByRole('button', { name: '關閉' }))
    expect(picker).toHaveFocus()
    expect(save).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('請選擇實際付款人或改選付款方式。')
    expect(screen.getByRole('button', { name: '去程' })).toBeDisabled()
    await user.click(screen.getByRole('radio', { name: /僅登記行程/ }))
    await user.keyboard('{Escape}')
    expect(close).toHaveBeenCalledOnce()
    expect(save).toHaveBeenCalledOnce()
    expect(save.mock.calls[0][2].payer).toBeUndefined()
  })

  it('allows editing all fields, shows split-leg total, and confirms fare changes', async () => {
    const user = userEvent.setup()
    const save = vi.fn().mockImplementation(async (_action, p) => p)
    const person = makePerson({
      canRegister: false,
      canEdit: true,
      progress: 'purchased',
      sharedPurchase: false,
      out: true,
      back: true,
      legs: [
        {
          direction: 'out',
          flight: 'JX725',
          route: 'TPE-KUL',
          date: '2027-04-03',
          time: '11:15',
          zone: 'Asia/Taipei',
          purchaseDate: '2026-12-20',
          amount: 7000,
          payer: 'office',
        },
        {
          direction: 'back',
          flight: 'JX726',
          route: 'KUL-TPE',
          date: '2027-04-08',
          time: '17:20',
          zone: 'Asia/Kuala_Lumpur',
          purchaseDate: '2026-12-21',
          amount: 6500,
          payer: 'office',
        },
      ],
    })

    render(
      <TicketRegistrationDialog
        person={person}
        groups={[]}
        title="測試人員"
        english="CHEN TEST"
        save={save}
        close={vi.fn()}
        reload={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: '去程', pressed: true })).toBeVisible()
    expect(screen.getByRole('button', { name: '回程', pressed: false })).toBeVisible()
    expect(screen.getByText(/回程 · JX726 · 2027-04-08 17:20 · KUL-TPE/)).toBeVisible()
    expect(screen.getByText(/來回合計（NT\$） 13,500/)).toBeVisible()
    fireEvent.click(screen.getByText(/編輯購票資訊/))
    expect(screen.getByLabelText('票款（NT$）')).not.toHaveAttribute('readonly')

    await user.clear(screen.getByLabelText('票款（NT$）'))
    await user.type(screen.getByLabelText('票款（NT$）'), '7500')
    expect(screen.getByText(/您已變更票款或付款人，儲存前將再次確認/)).toBeVisible()

    await user.click(screen.getByRole('button', { name: '儲存變更' }))
    expect(await screen.findByText(/確認更正此人的票款與付款人/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: '確定' }))
    expect(save).toHaveBeenCalledWith(
      'finish',
      person,
      expect.objectContaining({ amount: 7500, payer: 'office', confirmCost: true }),
      expect.any(String),
    )
  })
})

const outbound = {direction:'out' as const, flight:'AA101',route:'TPE-KUL',date:'2027-04-03',time:'11:15',zone:'Asia/Taipei',platform:'Direct',purchaseDate:'2025-01-01'}
it('protects the previous order and flight when switching directions',async()=>{
  const person=makePerson({draft:{legs:[outbound],order:'OUT001',amount:4000,payer:'office'}})
  const save=vi.fn().mockResolvedValue(person)
  render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english="" save={save} close={vi.fn()} reload={vi.fn()}/>)
  fireEvent.click(screen.getByText('僅回程'))
  fireEvent.click(await screen.findByText('取消'))
  expect(screen.getByDisplayValue('OUT001')).toBeVisible()
  fireEvent.click(screen.getByText('僅回程'))
  fireEvent.click(await screen.findByText('確定'))
  fireEvent.click(screen.getByRole('button',{name:'關閉'}))
  await waitFor(()=>expect(save).toHaveBeenCalledOnce())
  expect(save.mock.calls[0][2]).toEqual({legs:[{direction:'back',flight:'',route:'',time:'',date:'',zone:'Asia/Taipei'}],oneWay:false})
})
it.each([400,422])('discards rejected drafts without another write %i',async status=>{
  const person=makePerson({canAbandon:true,draft:{legs:[outbound],payer:'office',amount:4000}})
  const save=vi.fn().mockRejectedValueOnce({name:'OperationsApiError',status}).mockResolvedValue(person)
  render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english="" save={save} close={vi.fn()} reload={vi.fn()}/>)
  fireEvent.change(screen.getByDisplayValue('4000'),{target:{value:'4010'}})
  fireEvent.click(screen.getByRole('button',{name:'關閉'}))
  fireEvent.click(await screen.findByText('放棄草稿'))
  fireEvent.click(await screen.findByText('確定'))
  await waitFor(()=>expect(save.mock.calls.map(c=>c[0])).toEqual(['draft','abandon']))
})

it.each(['1000000000','-1','1.5'])('keeps invalid amount %s local and allows discard',async value=>{
  const person=makePerson({canAbandon:true,draft:{legs:[outbound],payer:'office',amount:4000}})
  const save=vi.fn().mockResolvedValue(person)
  const close=vi.fn()
  render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english="" save={save} close={close} reload={vi.fn()}/>)
  fireEvent.change(screen.getByDisplayValue('4000'),{target:{value}})
  expect(screen.getByRole('alert')).toHaveTextContent('999999999')
  fireEvent.click(screen.getByText('捨棄本機變更並關閉'))
  fireEvent.click(await screen.findByText('確定'))
  await waitFor(()=>expect(close).toHaveBeenCalledOnce())
  expect(save).not.toHaveBeenCalled()
})
it('preserves return details on cancelled removal',async()=>{
  const person=makePerson({mode:'overseas',draft:{legs:[outbound,{...outbound,direction:'back',flight:'BB202',bookingCode:'PNR202',ticketNumber:'00202'}]}})
  const save=vi.fn()
  render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english="" save={save} close={vi.fn()} reload={vi.fn()}/>)
  fireEvent.click(screen.getByText('僅去程'))
  fireEvent.click(await screen.findByText('取消'))
  expect(screen.getByDisplayValue('00202')).toBeVisible()
  expect(screen.getByDisplayValue('PNR202')).toBeVisible()
  expect(save).not.toHaveBeenCalled()
})
it('rechecks a restored order and locks further writes after an uncertain abandon',async()=>{
  const person=makePerson({canAbandon:true,draft:{legs:[outbound],payer:'office',amount:4000,order:'OUT001'}})
  const save=vi.fn().mockRejectedValue(Error())
  render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english="" save={save} close={vi.fn()} reload={vi.fn()}/>)
  fireEvent.click(screen.getByText('登記此航段'))
  expect(await screen.findByText(/請核對代訂方向/)).toHaveTextContent('OUT001')
  fireEvent.click(screen.getByText('取消'))
  fireEvent.click(screen.getByText('放棄草稿'))
  fireEvent.click(await screen.findByText('確定'))
  await screen.findByText('重新載入名單')
  expect(screen.queryByText('登記此航段')).toBeNull()
  expect(save).toHaveBeenCalledOnce()
})
it('corrects only flight details while waiting for a return leg',async()=>{
  const person=makePerson({out:true,canCorrectLeg:true,legs:[{...outbound,amount:4000,payer:'office'}]})
  const save=vi.fn().mockResolvedValue(person)
  render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english="" save={save} close={vi.fn()} reload={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'去程'}))
  expect(document.querySelector('[name=outbooking]')).toHaveAttribute('readonly')
  expect(document.querySelector('[name=outticket]')).toHaveAttribute('readonly')
  fireEvent.change(screen.getByDisplayValue('AA101'),{target:{value:'AA102'}})
  expect(screen.queryByLabelText('票款（NT$）')).toBeNull()
  fireEvent.click(screen.getByText('儲存變更'))
  await waitFor(()=>expect(save.mock.calls.at(-1)?.[0]).toBe('finish'))
  expect(save.mock.calls.at(-1)?.[2]).toMatchObject({legs:[{flight:'AA102'}],amount:4000,oneWay:false})
})
it.each(['15:30','15:00'])('checks Tokyo %s against an existing Taipei 14:30 return',async time=>{
  const person=makePerson({back:true,legs:[{...outbound,direction:'back',time:'14:30'}],draft:{legs:[{...outbound,time,zone:'Asia/Tokyo'}]}})
  const save=vi.fn().mockResolvedValue(person)
  render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english="" save={save} close={vi.fn()} reload={vi.fn()}/>)
  fireEvent.click(screen.getByText('完成登記'))
  if(time==='15:30')expect(await screen.findByText(/回程須晚於去程/)).toBeVisible()
  else await waitFor(()=>expect(save.mock.calls.at(-1)?.[0]).toBe('finish'))
})

it.each([true,false])('requires confirmation before adding the missing leg to a completed one-way, lost response %s',async lost=>{
  const person=makePerson({canCompleteMissingLeg:true,canRegister:false,canEdit:true,canChooseArrangement:true,out:true,progress:'purchased',legs:[{...outbound,payer:'office',amount:4000,order:'OUT001'}]})
  const save=vi.fn().mockResolvedValue(person)
  render(<TicketRegistrationDialog person={person} groups={[]} title="測試" english="" save={save} close={vi.fn()} reload={vi.fn()}/>)
  if(lost)save.mockRejectedValueOnce(Error())
  fireEvent.click(screen.getByText('補登回程'))
  fireEvent.click(screen.getByText('自行安排'))
  for(const [key,value] of Object.entries({Flight:'BB202',Date:'2027-04-08',Time:'11:20',Route:'KUL-TPE'}))
    fireEvent.change(document.querySelector('[name=back'+key+']')!,{target:{value}})
  expect(screen.getByText(/原票.*OUT001/)).toBeVisible()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('確認補登回程'))
  expect(screen.queryByRole('alertdialog')).toBeNull()
  await waitFor(()=>expect(save).toHaveBeenCalledOnce())
  if(lost){
    expect(await screen.findByText(/無法確認儲存結果/)).toBeVisible()
    expect(screen.queryByText('補登尚未儲存')).toBeNull()
    expect(screen.queryByText('確認補登回程')).toBeNull()
  }
  expect(save.mock.calls[0][0]).toBe('completeMissingLeg')
  expect(save.mock.calls[0][2]).toMatchObject({confirmOriginal:true,legs:[{direction:'back',selfArranged:true}]})
  expect(save.mock.calls[0][2].payer).toBeUndefined()
})

const flights=segmentGroups([
  {id:'a',direction:'out',airline:'中華航空',flight:'CI721',route:'TPE-KUL',date:'2027-04-03',time:'08:45',zone:'Asia/Taipei',default:true},
  {id:'b',direction:'back',airline:'中華航空',flight:'CI722',route:'KUL-TPE',date:'2027-04-08',time:'14:45',zone:'Asia/Kuala_Lumpur',default:true},
  {id:'c',direction:'back',airline:'星宇航空',flight:'JX726',route:'KUL-TPE',date:'2027-04-08',time:'15:30',zone:'Asia/Kuala_Lumpur',default:false},
])
const recorded=flights.slice(0,2).map(({segment:s})=>({
  direction:s!.direction,flight:s!.flight,route:s!.route,date:s!.date,time:s!.time,zone:s!.zone,
  bookingCode:'ABC123',payer:'office',amount:4980,purchaseDate:'2026-11-01',order:'ORDER'
}))
function startEditor(overrides:Partial<Registration>={}){
  const person=makePerson({canChooseArrangement:true,...overrides})
  const save=vi.fn().mockResolvedValue(person)
  const nextLeg=vi.fn()
  render(<TicketRegistrationDialog person={person} groups={flights} title="測試" english="" nextLeg={nextLeg} save={save} close={vi.fn()} reload={vi.fn()}/>)
  return {save,nextLeg}
}
it('allows a mixed itinerary via keyboard and shares only explicitly linked references',async()=>{
  const {save}=startEditor()
  fireEvent.click(screen.getByText('CI722'))
  const search=screen.getByRole('searchbox')
  fireEvent.change(search,{target:{value:'星宇'}})
  fireEvent.keyDown(search,{key:'Enter'})
  expect(screen.getByText('JX726')).toBeVisible()
  expect(screen.getByText('CI721')).toBeVisible()
  fireEvent.click(screen.getByLabelText(/訂位代號.*去回程相同/))
  fireEvent.change(screen.getByLabelText(/來回.*訂位代號/),{target:{value:'ABC123'}})
  fireEvent.change(screen.getByLabelText(/去程 · 電子機票號碼/),{target:{value:'00012'}})
  fireEvent.click(screen.getByText('完成登記'))
  await waitFor(()=>expect(save.mock.calls.at(-1)?.[0]).toBe('finish'))
  const legs=save.mock.calls.at(-1)![2].legs
  expect(legs).toMatchObject([{flight:'CI721',bookingCode:'ABC123',ticketNumber:'00012'},{flight:'JX726',bookingCode:'ABC123'}])
  expect(legs[1].ticketNumber).toBeUndefined()
})
it('switches untouched presets without a discard prompt and clears only implicit office choices',()=>{
  startEditor()
  fireEvent.click(screen.getByText('僅去程'))
  expect(screen.queryByText('CI722')).toBeNull()
  fireEvent.click(screen.getByText('自行安排'))
  expect(screen.queryByText('CI721')).toBeNull()
  fireEvent.click(screen.getByText(/選擇航班/))
  fireEvent.click(screen.getByText('CI721'))
  fireEvent.click(screen.getByText('辦公室代訂'))
  fireEvent.click(screen.getByText('自行安排'))
  expect(screen.getByText('CI721')).toBeVisible()
})
it('restores a changed return and preserves the original shared payment and booking',async()=>{
  const {save}=startEditor({out:true,back:true,canEdit:true,sharedPurchase:true,legs:recorded})
  const submit=screen.getByRole('button',{name:'儲存變更'})
  expect(submit).toBeDisabled()
  fireEvent.click(screen.getByText('CI722'))
  fireEvent.click(screen.getByText('JX726'))
  fireEvent.click(screen.getByText('復原'))
  expect(submit).toBeDisabled()
  fireEvent.change(screen.getByLabelText(/回程 · 電子機票號碼/),{target:{value:'0078'}})
  fireEvent.click(submit)
  await waitFor(()=>expect(save.mock.calls.at(-1)?.[0]).toBe('finish'))
  expect(save.mock.calls.at(-1)![2]).toMatchObject({payer:'office',amount:4980,order:'ORDER',legs:[{flight:'CI721'},{flight:'CI722',ticketNumber:'0078',bookingCode:'ABC123'}]})
})
it('saves the first ticket before continuing to a separate return',async()=>{
  const {save,nextLeg}=startEditor({out:true,back:true,canEdit:true,legs:recorded})
  fireEvent.change(screen.getByLabelText(/電子機票號碼/),{target:{value:'0078'}})
  await userEvent.click(screen.getByText('儲存並編輯回程'))
  await waitFor(()=>expect(nextLeg).toHaveBeenCalledWith(expect.anything(),'back'))
  expect(save.mock.calls.at(-1)![2].legs).toHaveLength(1)
})
it('prefills only the missing flight and never copies the old payment',async()=>{
  const {save}=startEditor({out:true,canEdit:true,canCompleteMissingLeg:true,legs:[recorded[0]]})
  fireEvent.click(screen.getByText('補登回程'))
  expect(screen.getByText('CI722')).toBeVisible()
  fireEvent.click(screen.getByText('確認補登回程'))
  await waitFor(()=>expect(save).toHaveBeenCalledOnce())
  expect(save.mock.calls[0][0]).toBe('completeMissingLeg')
  expect(save.mock.calls[0][2].payer).toBeUndefined()
  expect(save.mock.calls[0][2].legs[0].bookingCode).toBeUndefined()
})

it('does not carry the scheduled time into a different manually entered flight',async()=>{
  startEditor()
  fireEvent.click(screen.getByText('CI721'))
  fireEvent.click(screen.getByText('手動輸入其他航班'))
  fireEvent.change(screen.getByLabelText(/航班號碼/),{target:{value:'BR217'}})
  expect(screen.getByLabelText('起飛時間')).toHaveValue('')
  expect(screen.getByLabelText('當地日期')).toHaveValue('2027-04-03')
  expect(screen.getByText('CI722')).toBeVisible()
})

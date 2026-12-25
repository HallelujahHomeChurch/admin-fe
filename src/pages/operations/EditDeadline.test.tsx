import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { EditDeadline, type AnnualEvent } from './EditDeadline'
import type { WindowProps } from './RegistrationWindows'

const old = { closesAt: '2089-12-30T16:00:00.001234Z', supplementUntil: '2090-01-31T16:00:00Z', stayChangeUntil: '2090-01-31T16:00:00Z' }
const event = {
  eventId: crypto.randomUUID(), eventVersion: crypto.randomUUID(), title: '合成場次', phase: 'scheduled',
  opensAt: '2089-10-01T00:00:00Z', endsAt: '2090-04-10T16:00:00Z', ...old,
  authorityId: crypto.randomUUID(), controlVersion: crypto.randomUUID(), globalAdmin: true,
  paused: false, stayLocked: false, canSetDeadlines: true, trialCount: 0, liveCount: 0,
} as const
const target = { ...old, stayChangeUntil: '2090-03-31T16:00:00.000Z' }
const response = { ...event, ...target, previous: old, changed: ['stayChangeUntil'], applied: false }
function setup(overrides: Partial<AnnualEvent> = {}) {
  const deadlines = vi.fn().mockResolvedValueOnce(response).mockResolvedValueOnce({ ...response, applied: true })
  const done = vi.fn()
  const query = vi.fn().mockResolvedValue({rows:[{...event,...target,controlVersion:crypto.randomUUID()}]})
  render(<EditDeadline event={{ ...event, ...overrides }} api={{ deadlines,query } as unknown as WindowProps['api']} done={done}/>)
  fireEvent.click(screen.getByText(/報名與修改期限/))
  return { deadlines, done, query }
}
const enter = (value = '2090-04-01T00:00') =>
  fireEvent.change(screen.getByLabelText('住宿、同房與活動資料'), { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

it('previews a change to the event start in Taiwan time without moving deadlines',async()=>{
  const startsAt='2090-04-02T16:00:00Z'
  const {deadlines}=setup({startsAt})
  const input=screen.getByLabelText('活動開始時間')
  fireEvent.change(input,{target:{value:'2090-04-11T00:00'}})
  expect(screen.getByRole('button',{name:'預覽影響'})).toBeDisabled()
  fireEvent.change(input,{target:{value:'2090-04-04T00:00'}})
  deadlines.mockReset().mockResolvedValue({...event,startsAt:'2090-04-03T16:00:00Z',previous:{...old,startsAt},changed:['startsAt'],applied:false})
  click('預覽影響')
  await screen.findByText('確認儲存')
  expect(deadlines.mock.calls[0][0]).toMatchObject({...old,startsAt:'2090-04-03T16:00:00.000Z'})
})

it('requires a matching server preview and preserves untouched microseconds', async () => {
  const { deadlines, done } = setup()
  for (const value of ['2090-01-31T23:59','2090-04-12T00:00','2090-02-01T00:00']) {
    enter(value)
    expect(screen.getByRole('button', {name:'預覽影響'})).toBeDisabled()
  }
  enter()
  click('預覽影響')
  await screen.findByText('確認儲存')
  expect(screen.getByText(/合成場次/)).toBeVisible()
  expect(screen.getByText('2 / 2 · 核對變更')).toBeVisible()
  expect(screen.getByText('變更 1 / 3')).toBeVisible()
  expect(screen.getByText(/2090-03-31 23:59:59/)).toBeVisible()
  expect(deadlines).toHaveBeenCalledOnce()
  expect(done).not.toHaveBeenCalled()
  click('確認儲存')
  await waitFor(() => expect(done).toHaveBeenCalledOnce())
  expect(deadlines.mock.calls.map(([body]) => body)).toEqual(['previewDeadlines','setDeadlines'].map(action => ({
    eventId: event.eventId, eventVersion: event.eventVersion, authorityId: event.authorityId,
    controlVersion: event.controlVersion, action, ...target,
  })))
})
it.each([{globalAdmin:false},{canSetDeadlines:undefined},{paused:true},{authorityId:undefined}])('keeps unsupported commands read only %j', overrides=>{
  setup(overrides)
  expect(screen.queryByText('預覽影響')).toBeNull()
})
it('keeps stay editing available after the first two deadlines',()=>{
  setup({opensAt:'2018-01-01T00:00:00Z',closesAt:'2019-01-01T00:00:00Z', supplementUntil:'2020-01-01T00:00:00Z'})
  expect(screen.getByLabelText('新增報名')).toBeDisabled()
  expect(screen.getByLabelText('基本資料、訂票與代訂護照')).toBeDisabled()
  enter()
  expect(screen.getByRole('button',{name:'預覽影響'})).toBeEnabled()
})
it('blocks a room cutoff when locked, without freezing the basic deadline',()=>{
  setup({stayLocked:true})
  expect(screen.getByLabelText('住宿、同房與活動資料')).toBeDisabled()
  expect(screen.getByLabelText('基本資料、訂票與代訂護照')).toBeEnabled()
})
it('does not infer missing times',()=>{
  setup({supplementUntil:undefined})
  expect(screen.getByLabelText('基本資料、訂票與代訂護照')).toHaveValue('')
  enter()
  expect(screen.getByRole('button',{name:'預覽影響'})).toBeDisabled()
})
it.each([{applied:true},{changed:['closesAt']},{previous:{...old,closesAt:'2089-12-30T16:00:00.001235Z'}},{controlVersion:'wrong'}])('rejects a mismatched preview %j',async mismatch=>{
  const {deadlines,done}=setup()
  deadlines.mockReset().mockResolvedValue({...response,...mismatch})
  enter()
  click('預覽影響')
  await screen.findByRole('alert')
  expect(screen.queryByText('確認儲存')).toBeNull()
  expect(done).not.toHaveBeenCalled()
})
it('never retries an unknown write and holds the drawer while saving',async()=>{
  const {DeskSettings}=await import('./AnnualWorkspace')
  let fail!:()=>void
  const deadlines=vi.fn().mockResolvedValueOnce(response).mockImplementationOnce(()=>new Promise((_,reject)=>{fail=()=>reject(Error())}))
  const close=vi.fn(), done=vi.fn()
  render(<DeskSettings modern open close={close}>
    <EditDeadline event={event} api={{deadlines} as unknown as WindowProps['api']} done={done}/>
  </DeskSettings>)
  fireEvent.click(await screen.findByText(/報名與修改期限/))
  enter()
  click('預覽影響')
  fireEvent.click(await screen.findByText('確認儲存'))
  click('關閉場次設定')
  expect(close).not.toHaveBeenCalled()
  fail()
  await screen.findByRole('alert')
  expect(screen.queryByText('確認儲存')).toBeNull()
  expect(deadlines).toHaveBeenCalledTimes(2)
  expect(done).not.toHaveBeenCalled()
  click('關閉場次設定')
  expect(close).toHaveBeenCalledOnce()
})

it('requires a fresh read after a confirmed write and never retries it',async()=>{
  const {query,deadlines,done}=setup()
  query.mockResolvedValue({rows:[event]})
  enter()
  click('預覽影響')
  fireEvent.click(await screen.findByText('確認儲存'))
  await screen.findByRole('alert')
  expect(query).toHaveBeenCalledOnce()
  expect(deadlines).toHaveBeenCalledTimes(2)
  expect(done).not.toHaveBeenCalled()
})

it('binds both steps to the assignment and keeps the precise stay cutoff read only',async()=>{
  const assigned={globalAdmin:false,eventAdmin:true,assignmentId:crypto.randomUUID(),canSetBasicDeadlines:true,canSetDeadlines:false,stayChangeUntil:'2090-03-31T16:00:00.000123Z'}
  const {deadlines,query,done}=setup(assigned)
  expect(screen.queryByLabelText('住宿、同房與活動資料')).toBeNull()
  const next={...event,...assigned,closesAt:'2089-12-31T16:00:00.000Z'}
  const review={...next,previous:{...old,stayChangeUntil:assigned.stayChangeUntil},changed:['closesAt']}
  deadlines.mockReset().mockResolvedValueOnce({...review,applied:false}).mockResolvedValueOnce({...review,applied:true})
  query.mockResolvedValue({rows:[{...next,controlVersion:crypto.randomUUID()}]})
  fireEvent.change(screen.getByLabelText('新增報名'),{target:{value:'2090-01-01T00:00'}})
  click('預覽影響')
  await screen.findByText('確認儲存')
  click('確認儲存')
  await waitFor(()=>expect(done).toHaveBeenCalledOnce())
  for(const [cmd] of deadlines.mock.calls)expect(cmd).toMatchObject({assignmentId:assigned.assignmentId,stayChangeUntil:assigned.stayChangeUntil})
})

it.each([true,false])('keeps both remaining deadlines independent for global=%s',async globalAdmin=>{
  const row={...event, globalAdmin, eventAdmin:!globalAdmin,
    assignmentId:globalAdmin?undefined:crypto.randomUUID(),passportUntil:'2090-04-02T16:00:00.000123Z'}
  const {deadlines,query,done}=setup(row)
  const label='海外及特殊狀況護照（含海外團體）'
  expect(screen.getByLabelText(label)).toBeEnabled()
  enter()
  const review={...row,...target,previous:row,changed:['stayChangeUntil']}
  deadlines.mockReset().mockResolvedValueOnce({...review,applied:false}).mockResolvedValueOnce({...review,applied:true})
  query.mockResolvedValue({rows:[{...review,controlVersion:crypto.randomUUID()}]})
  click('預覽影響')
  fireEvent.click(await screen.findByText('確認儲存'))
  await waitFor(()=>expect(done).toHaveBeenCalledOnce())
  for(const [cmd] of deadlines.mock.calls){
    expect(cmd.passportUntil).toBe(row.passportUntil)
    expect(cmd.assignmentId).toBe(row.assignmentId)
  }
})
it('allows an earlier passport deadline than locked rooms but never before basic',async()=>{
  const {deadlines}=setup({...target,passportUntil:target.stayChangeUntil,stayLocked:true})
  const input=screen.getByLabelText('海外及特殊狀況護照（含海外團體）')
  fireEvent.change(input,{target:{value:'2090-01-31T23:59'}})
  expect(screen.getByText('預覽影響')).toBeDisabled()
  fireEvent.change(input,{target:{value:'2090-03-01T00:00'}})
  click('預覽影響')
  expect(deadlines.mock.calls[0][0].passportUntil).toBe('2090-02-28T16:00:00.000Z')
  await screen.findByRole('alert')
})

it('previews and saves separate February cutoffs without moving registration or basic deadlines', async () => {
  const previous = { ...target, passportUntil: target.stayChangeUntil }
  const times = { ...previous, passportUntil: '2090-02-15T16:00:00.000Z', stayChangeUntil: '2090-02-28T16:00:00.000Z' }
  const preview = { ...event, ...times, previous, changed: ['passportUntil', 'stayChangeUntil'], applied: false }
  const { deadlines, query, done } = setup(previous)
  deadlines.mockReset().mockResolvedValueOnce(preview).mockResolvedValueOnce({ ...preview, applied: true })
  query.mockResolvedValue({ rows: [{ ...event, ...times, controlVersion: crypto.randomUUID() }] })

  fireEvent.change(screen.getByLabelText('海外及特殊狀況護照（含海外團體）'), { target: { value: '2090-02-16T00:00' } })
  enter('2090-03-01T00:00')
  click('預覽影響')
  await screen.findByText('變更 2 / 4')
  expect(deadlines).toHaveBeenCalledOnce()
  click('確認儲存')
  await waitFor(() => expect(done).toHaveBeenCalledOnce())
  expect(query).toHaveBeenCalledOnce()
  expect(deadlines.mock.calls.map(([body]) => body)).toEqual(['previewDeadlines', 'setDeadlines'].map(action => ({
    eventId: event.eventId, eventVersion: event.eventVersion, authorityId: event.authorityId,
    controlVersion: event.controlVersion, action, ...times,
  })))
})

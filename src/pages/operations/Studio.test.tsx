import { act,createRef } from 'react'
import type { StudioGuard } from './Studio'
import { encodeTemplate, decodeTemplate, generalForm } from './StudioTransfer'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Studio } from './Studio'
import { type StudioApi, checkAnswers, checkPreview } from './StudioApi'
import { builtin, copyForm } from './StudioForms'

const uuid = () => crypto.randomUUID()
const event = { eventId: uuid(), eventVersion: uuid(), authorityId: uuid(), globalAdmin: true,
  paused: false, title: '合成場次', opensAt: '', closesAt: '', endsAt: '', trialCount: 0, liveCount: 4, phase: 'open' as const }
const base = { eventId: event.eventId, revision: uuid() }
const draft = builtin('交通')
const committed = { ...base, draft, published: draft, version: uuid() }
const setup = () => {
  const call = vi.fn()
  const query = vi.fn().mockResolvedValue({ rows:[event] })
  const api = { manageRegistrationWindowFormStudio: call, query } as unknown as StudioApi
  return { call, query, api }
}
const click = async (name: string) => fireEvent.click((await screen.findByText(name)).closest('button')!)

it('does not read or expose drafts without a compatible SDK and global authority', () => {
  const { api, call } = setup()
  render(<><Studio api={{} as StudioApi} event={event}/><Studio api={api} event={{ ...event, globalAdmin:false }}/>
    <Studio api={api} event={{ ...event, paused:true }}/></>)
  expect(screen.queryByText('報名表單')).toBeNull()
  expect(call).not.toHaveBeenCalled()
})

it('rekeys all references and refuses to import identity fields', () => {
  const copied = copyForm(draft)
  const [first, second] = copied.Pages[0].Questions
  expect(first.ID).not.toBe(draft.Pages[0].Questions[0].ID)
  expect(second.When).toEqual([{ Parent:first.ID, Option:first.Options![0].ID }])
  first.Kind = 'member'
  expect(() => copyForm(copied)).toThrow()
})

it('previews conditions and invalidates approval on audience changes before a single publish', async () => {
  const { api, call } = setup()
  const preview = { ...base, draft, previewId:uuid(), includeExisting:false, affectedEntries:0, affectedPeople:0 }
  const all = { ...preview, previewId:uuid(), includeExisting:true, affectedEntries:2, affectedPeople:4 }
  call.mockResolvedValueOnce({ ...base, draft }).mockResolvedValueOnce(preview).mockResolvedValueOnce(all)
    .mockResolvedValueOnce({ ...committed, revision:uuid(), includeExisting:true })
  render(<Studio api={api} event={event}/>)
  await click('預覽填寫')
  expect(screen.getByText('填寫預覽')).toBeVisible()
  expect(screen.getByText(/區段 · \d+ 題/)).toBeVisible()
  expect(screen.queryByText(/上車地點/)).toBeNull()
  fireEvent.click(screen.getByLabelText('需要接送'))
  expect(screen.getByText(/上車地點/)).toBeTruthy()
  expect(screen.queryByRole('button',{name:'預覽發布影響'})).toBeNull()
  await click('回到編輯')
  await click('預覽發布影響')
  await screen.findByText(/影響既有報名 0 單/)
  fireEvent.click(screen.getByLabelText('請已報名者也填寫新版'))
  expect(screen.queryByText('確認發布新版')).toBeNull()
  await click('預覽發布影響')
  await screen.findByText(/影響既有報名 2 單，共 4 人/)
  expect(screen.getByRole('button', { name:'確認發布新版' }).hasAttribute('disabled')).toBeTruthy()
  fireEvent.click(screen.getByLabelText(/我已核對所有題目/))
  await click('確認發布新版')
  await screen.findByText(/新版已發布/)
  expect(call.mock.calls.map(([v]) => v.action)).toEqual(['query','preview','preview','publish'])
  expect(call.mock.calls[3][0]).toEqual({ action:'publish', eventId:event.eventId,
    eventVersion:event.eventVersion, authorityId:event.authorityId, expectedRevision:base.revision,
    includeExisting:true, previewId:all.previewId })
})

it('reuses published questions across events only after local confirmation and saves a separate draft', async () => {
  const { api, call, query } = setup()
  const source = { ...event, eventId:uuid(), title:'來源' }
  query.mockResolvedValue({ rows: [event,source] })
  call.mockResolvedValueOnce(base).mockResolvedValueOnce({ ...committed, eventId:source.eventId })
    .mockImplementationOnce(input => Promise.resolve({ ...base, revision:uuid(), draft:input.form }))
  render(<Studio api={api} event={event}/>)
  fireEvent.click(await screen.findByText(/套用範本/))
  await click('其他場次')
  await click('讀取 來源 · ' + source.eventId.slice(0,8))
  await click('取代編輯中的題目')
  expect(call).toHaveBeenCalledTimes(2)
  await click('儲存草稿')
  await screen.findByText(/已儲存草稿，尚未發布/)
  expect(call.mock.calls[2][0].form.ID).not.toBe(draft.ID)
  expect(call.mock.calls[2][0].eventId).toBe(event.eventId)
})

it('rejects stale approvals, cross-event responses, missing answer pages and never retries', async () => {
  expect(() => checkPreview({ ...base, previewId:uuid(), includeExisting:true, affectedEntries:1,
    affectedPeople:1 }, uuid(), true)).toThrow()
  expect(() => checkAnswers({ ...base, total:1, answers:[] }, 1)).toThrow()
  const { api, call } = setup()
  call.mockResolvedValueOnce({ ...committed, eventId:uuid() })
  render(<Studio api={api} event={event}/>)
  await screen.findByRole('alert')
  expect(call).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('查看答卷')).toBeNull()
})

it('displays answers against the submitted version and clears them on page hide', async () => {
  const { api, call } = setup()
  const q = draft.Pages[0].Questions[0]
  call.mockResolvedValueOnce(committed).mockResolvedValueOnce({ ...base, total:1, answers:[{
    version:uuid(), entryId:uuid(), positions:[3], form:draft, common:[],
    people:[[{ Question:q.ID, Values:[q.Options![0].ID] }]],
  }] })
  render(<Studio api={api} event={event}/>)
  await click('查看答卷')
  await screen.findByText('參加者 3')
  expect(screen.getByText('需要接送')).toBeTruthy()
  fireEvent(window, new Event('pagehide'))
  expect(screen.queryByText('參加者 3')).toBeNull()
})

it('permits isolated draft edits but offers no publish path for a protected event', async () => {
  const { api, call } = setup()
  call.mockResolvedValueOnce({ ...base, draft, publishLocked:true })
    .mockImplementationOnce(input => Promise.resolve({ ...base, revision:uuid(), draft:input.form, publishLocked:true }))
  render(<Studio api={api} event={event}/>)
  await screen.findByText('本場報名受保護，僅可編輯草稿')
  fireEvent.change(screen.getByLabelText('頁面標題'), { target:{ value:'新草稿' } })
  await click('儲存草稿')
  await screen.findByText(/已儲存草稿，尚未發布/)
  expect(screen.queryByText('預覽發布影響')).toBeNull()
  expect(screen.queryByText('確認發布新版')).toBeNull()
  expect(call.mock.calls.map(([v]) => v.action)).toEqual(['query','save'])
})

it('exports a fresh question-only definition and validates imported types and conditional references', () => {
  const original = structuredClone(draft)
  Object.assign(original.Pages[0].Questions[0], { answers:['private-answer'] })
  const data = encodeTemplate(original)
  expect(data).not.toContain('private-answer')
  expect(data).not.toContain(original.ID)
  const imported = decodeTemplate(data)
  expect(imported.ID).not.toBe(JSON.parse(data).form.ID)
  const [q1,q2] = imported.Pages[0].Questions
  expect(q2.When![0].Parent).toBe(q1.ID)
  const broken = JSON.parse(data)
  broken.form.Pages[0].Questions[0].Required = 'false'
  expect(() => decodeTemplate(JSON.stringify(broken))).toThrow()
  expect(() => decodeTemplate('{}')).toThrow()
})

it('copies regular activity questions while stripping member fields and refusing changed authority', async () => {
  const { api, query } = setup()
  const source = { ...event, annual:false }
  const form = structuredClone(draft)
  form.Pages[0].Questions.unshift({ ID:uuid(), Label:'姓名', Kind:'member', Field:'name', Individual:true })
  const window = { ...source, draft:{ annual:false, form } }
  query.mockResolvedValueOnce({ rows:[source], window })
  const copied = await generalForm(api, source)
  expect(copied.Pages[0].Questions.map(q => q.Kind)).toEqual(['single','short'])
  query.mockResolvedValueOnce({ rows:[{ ...source, authorityId:uuid() }], window })
  await expect(generalForm(api, source)).rejects.toThrow()
})

it.each(['儲存後離開','捨棄變更'])('protects a dirty form and supports %s',async choice=>{
  const {api,call}=setup()
  const guard=createRef<StudioGuard>()
  const next=vi.fn()
  call.mockResolvedValueOnce({...base,draft,publishLocked:true})
    .mockImplementationOnce(input=>Promise.resolve({...base,revision:uuid(),draft:input.form,publishLocked:true}))
  render(<Studio guard={guard} api={api} event={event}/>)
  fireEvent.change(await screen.findByLabelText('頁面標題'),{target:{value:'測試離開'}})
  act(()=>guard.current!.leave(next))
  await click('繼續編輯')
  expect(next).not.toHaveBeenCalled()
  expect(screen.getByLabelText('頁面標題')).toHaveValue('測試離開')
  act(()=>guard.current!.leave(next))
  await click(choice)
  if(choice==='儲存後離開')await screen.findByText(/已儲存草稿，尚未發布/)
  expect(call).toHaveBeenCalledTimes(choice==='儲存後離開'?2:1)
  expect(next).toHaveBeenCalledOnce()
})

it('opens a published form without treating an untouched copy as an unsaved draft',async()=>{
  const {api,call}=setup()
  const guard=createRef<StudioGuard>()
  const next=vi.fn()
  call.mockResolvedValueOnce({...base,published:draft,version:uuid()})
  render(<Studio guard={guard} api={api} event={event}/>)
  await screen.findByText('尚無草稿')
  act(()=>guard.current!.leave(next))
  expect(next).toHaveBeenCalledOnce()
  expect(call).toHaveBeenCalledTimes(1)
})

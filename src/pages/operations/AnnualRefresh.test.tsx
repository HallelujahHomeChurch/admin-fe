import userEvent from '@testing-library/user-event'
import { act, fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useAuth } from '../../auth/auth-context'
import { WindowOfficeTables } from './WindowOfficeTables'
import type { WindowProps } from './RegistrationWindows'
import type { AnnualEvent } from './annual-deadlines'
import { registrationGrants } from './registration-finance'
import { DraftContext,createTicketDraftStore } from './ticket-draft'
import { OfficeCooldowns } from './useOfficeCooldown'
import { OfficeClock,OfficeSession } from './office-session'
import { AnnualWorkspace, type AnnualPosition } from './annual-context'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
const scope={eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID(),authorityId:crypto.randomUUID()}
const code='AAAAAAAA-01'
const ref={entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}
const revision=crypto.randomUUID()
const deadline=()=>new Date(Date.now()+120000).toISOString()
function setup(position:AnnualPosition={},defer=false,ticketLifetime=120000,extraTools=false){
  const event={...scope,endsAt:new Date(Date.now()+86400000).toISOString(),passportUntil:deadline(),
    emergencyDetailEnabled:defer,roomsEnabled:true,officeTables:true,liveCount:1,globalAdmin:true,
    paused:false,ticketDeskEnabled:true,itineraryEnabled:true,ticketRegistrationEnabled:true} as AnnualEvent
  const overseas=vi.fn().mockResolvedValue([])
  const challenge=vi.fn().mockImplementation(async()=>crypto.randomUUID())
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge},overseas}} as unknown as ReturnType<typeof useAuth>)
  const traveler={...ref,code,mode:'special',editable:true,revision,out:false,back:false,progress:'pending',canRegister:true,canEdit:false,legs:[]}
  const emergency=vi.fn()
  const officeView=vi.fn(async(body,signal)=>{
    if(body.emergency)return emergency(body,signal)
    if(body.view==='roster')return {...scope,view:'roster',headers:Array(14).fill('欄位'),until:deadline(),
      rows:[[code,'合成旅客','已核准','自行安排','不適用',...Array(9).fill('-')]],
      participantRefs:{[code]:{...ref,...(defer?{emergencyRevision:revision}:{})}},emergencyDeferred:defer}
    return {...scope,until:new Date(Date.now()+ticketLifetime).toISOString(),rows:[{...traveler}]}
  })
  const query=vi.fn().mockResolvedValue({rows:[event]})
  const api={officeView,query} as unknown as WindowProps['api']
  const revoked=vi.fn()
  const clock=new OfficeSession()
  const cooldowns:{roster?:number;ticketDesk?:number}={}
  const drafts=createTicketDraftStore()
  const mount=()=>render(<OfficeCooldowns.Provider value={cooldowns}><OfficeClock.Provider value={clock}><DraftContext.Provider value={drafts}><AnnualWorkspace.Provider value={{position,fees:extraTools?vi.fn():undefined,target:null,initialTab:position.tab==='訂票'?'訂票':'名單',onTab:t=>{position.tab=t}}}>
    <WindowOfficeTables workbook={extraTools?{download:vi.fn()}:undefined} api={api} grants={{...registrationGrants([]),logistics:true,documents:true}}
      binding={{authorityId:scope.authorityId}} event={event} eventId={event.eventId}
      eventVersion={event.eventVersion} onDecided={vi.fn()} onRevoked={revoked} reviewRooms={vi.fn()} fallback={null} openRoster modern/>
  </AnnualWorkspace.Provider></DraftContext.Provider></OfficeClock.Provider></OfficeCooldowns.Provider>)
  return {mount,cooldowns,officeView,challenge,overseas,emergency,traveler,revoked}
}
const tickets=()=>fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('機票'))
it('shows authorized members first and holds group counts, selection and fee targets until identities arrive',async()=>{
  const position={jump:{code,expires:Date.now()+30000}}
  const {mount,officeView,overseas}=setup(position)
  let finish!:(value:unknown[])=>void
  const pending=new Promise<unknown[]>(resolve=>{finish=resolve})
  overseas.mockReturnValueOnce(pending)
  mount()
  await waitFor(()=>expect(overseas).toHaveBeenCalledOnce())
  expect(screen.getByText(code)).toBeVisible()
  const indicator=screen.getByRole('status',{name:'名單更新中'})
  expect(indicator).toBeVisible()
  expect(indicator.textContent).toBe('')
  expect(screen.queryByText(/海外名單待確認|機票資料更新中|人數待確認/)).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(position.jump).toBeDefined()
  expect(officeView).toHaveBeenCalledOnce()
  await act(async()=>finish([]))
  expect(await screen.findByRole('dialog')).toHaveTextContent(code)
  expect(indicator).not.toBeInTheDocument()
})
it('keeps the table and original selection through renewals and detects changed trips after hiding',async()=>{
  const {mount,officeView,traveler}=setup()
  vi.useFakeTimers()
  try{
    const page=mount()
    await act(async()=>vi.advanceTimersByTimeAsync(10))
    tickets()
    const grid=screen.getByRole('table')
    fireEvent.click(screen.getByRole('checkbox',{name:'合成旅客'}))
    fireEvent(window,new Event('focus'))
    expect(officeView).toHaveBeenCalledTimes(2)
    for(let i=1;i<=2;i++){
      await act(async()=>vi.advanceTimersByTimeAsync(105000))
      expect(officeView.mock.calls.filter(([body])=>body.itinerary)).toHaveLength(2*i+2)
      expect(screen.getByRole('table')).toBe(grid)
      expect(screen.getByRole('checkbox',{name:'合成旅客'})).toBeChecked()
    }
    const hidden=vi.spyOn(document,'hidden','get').mockReturnValue(true)
    try{
      fireEvent(document,new Event('visibilitychange'))
      expect(screen.queryByText(code)).toBeNull()
      page.unmount()
    }finally{hidden.mockRestore()}
    traveler.revision=crypto.randomUUID()
    mount()
    await act(async()=>vi.advanceTimersByTimeAsync(10))
    expect(screen.getByRole('checkbox',{name:'合成旅客'})).toBeChecked()
    expect(screen.getByText(/資料已異動/)).toBeVisible()
  }finally{vi.useRealTimers()}
})
it.each([401,403,409,503])('handles roster query status %i inside the authorized desk',async status=>{
  const {mount,officeView,revoked}=setup()
  officeView.mockRejectedValueOnce({name:'OperationsApiError',status})
  if(status===409) officeView.mockRejectedValueOnce({name:'OperationsApiError',status})
  mount()
  if(status===401||status===403)await waitFor(()=>expect(revoked).toHaveBeenCalledOnce())
  else{
    expect(await screen.findByText(status===409?/名單已異動/:/名單暫時無法讀取/)).toBeVisible()
    expect(officeView).toHaveBeenCalledTimes(status===409?2:1)
    fireEvent.click(screen.getByText('查詢工作名單'))
    expect(await screen.findByText(code)).toBeVisible()
  }
})
it('reads one emergency contact with a new proof and rejects mismatched or late responses',async()=>{
  const {mount,officeView,challenge,emergency}=setup({},true)
  const contact={...scope,...ref,revision,until:deadline(),contact:{name:'合成聯絡人',phone:'000'}}
  let finish!:(value:unknown)=>void
  const pending=new Promise<unknown>(resolve=>{finish=resolve})
  emergency.mockResolvedValueOnce({...contact,subjectId:crypto.randomUUID()}).mockReturnValueOnce(pending).mockResolvedValueOnce(contact)
  mount()
  await within(await screen.findByRole('table')).findByText('待登記')
  expect(officeView.mock.calls[0][0]).toMatchObject({deferEmergency:true})
  expect(emergency).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText(code))
  fireEvent.click(await screen.findByText('重查緊急聯絡人'))
  expect(screen.queryByText('合成聯絡人')).toBeNull()
  await waitFor(()=>expect(emergency).toHaveBeenCalledTimes(2))
  expect(emergency.mock.calls[1][0]).toMatchObject({view:'roster',emergency:{...ref,revision}})
  expect(challenge.mock.calls.filter(([body])=>body.action==='roster')).toHaveLength(4)
  fireEvent.click(within(screen.getByRole('dialog')).getByText('機票'))
  expect(emergency.mock.calls[1][1].aborted).toBe(true)
  await act(async()=>finish(contact))
  expect(screen.queryByText('合成聯絡人')).toBeNull()
  fireEvent.click(within(screen.getByRole('dialog')).getByText('個人'))
  expect(await screen.findByText('合成聯絡人')).toBeVisible()
})

it('protects a local ticket edit when another staff member renews the same trip before autosave',async()=>{
  const {mount,traveler,officeView}=setup()
  const read=officeView.getMockImplementation()!
  officeView.mockImplementation(async(body,signal)=>{
    const result=await read(body,signal)
    if(body.itinerary?.action==='start')result.rows[0].draft={}
    return result
  })
  vi.useFakeTimers()
  try{
    mount()
    await act(async()=>vi.advanceTimersByTimeAsync(10))
    tickets()
    await act(async()=>vi.advanceTimersByTimeAsync(104500))
    await act(async()=>fireEvent.click(screen.getByRole('button',{name:'登記機票'})))
    const field=screen.getAllByLabelText(/航班號碼/)[0]
    fireEvent.change(field,{target:{value:'CX999'}})
    traveler.revision=crypto.randomUUID()
    await act(async()=>vi.advanceTimersByTimeAsync(510))
    await act(async()=>vi.advanceTimersByTimeAsync(2490))
    expect(screen.getByText('資料已更新，本機修改尚未儲存。')).toBeVisible()
    expect(field).toHaveValue('CX999')
    expect(officeView.mock.calls.some(([body])=>body.itinerary?.action==='draft')).toBe(false)
  }finally{vi.useRealTimers()}
})

it('keeps a valid roster on a temporary renewal failure, then retries once with a fresh proof', async()=>{
  const {mount,officeView,challenge}=setup()
  vi.useFakeTimers()
  try{
    mount()
    await act(async()=>vi.advanceTimersByTimeAsync(10))
    const table=screen.getByRole('table')
    officeView.mockRejectedValueOnce({name:'OperationsApiError',status:503})
    await act(async()=>vi.advanceTimersByTimeAsync(105000))
    expect(screen.getByText(/更新暫時失敗/)).toBeVisible()
    expect(screen.getByRole('table')).toBe(table)
    await act(async()=>vi.advanceTimersByTimeAsync(5000))
    expect(challenge).toHaveBeenCalledTimes(5)
    expect(screen.getByRole('table')).toBe(table)
    expect(screen.queryByText(/更新暫時失敗/)).toBeNull()
  }finally{vi.useRealTimers()}
})

it('renews earlier trip leases without rereading passport lists and shares the six-proof tab budget',async()=>{
  const {mount,challenge,overseas,officeView}=setup({},false,23000)
  vi.useFakeTimers()
  try{
    mount()
    await act(async()=>vi.advanceTimersByTimeAsync(10))
    expect(challenge).toHaveBeenCalledTimes(2)
    for(let n=1;n<=4;n++){
      await act(async()=>vi.advanceTimersByTimeAsync(8000))
      expect(challenge).toHaveBeenCalledTimes(n+2)
    }
    await act(async()=>vi.advanceTimersByTimeAsync(25000))
    expect(challenge).toHaveBeenCalledTimes(6)
    expect(overseas).toHaveBeenCalledOnce()
    expect(officeView.mock.calls.filter(([b])=>b.view==='roster')).toHaveLength(1)
    expect(screen.getByText(code)).toBeVisible()
    expect(screen.getByText(/查閱已結束/)).toBeVisible()
  }finally{vi.useRealTimers()}
})

it.each(['roster','ticketDesk'] as const)('shares the %s cooldown for ticket proof and view failures separately',async action=>{
  const {mount,challenge,officeView,cooldowns}=setup()
  const failure={status:429,retryAfter:30}
  if(action==='roster')challenge.mockResolvedValueOnce(crypto.randomUUID()).mockRejectedValueOnce(failure)
  else{
    const normal=officeView.getMockImplementation()!
    officeView.mockImplementationOnce(normal).mockRejectedValueOnce(failure)
  }
  mount()
  await waitFor(()=>expect(cooldowns[action]).toBeGreaterThan(Date.now()))
  expect(cooldowns[action==='roster'?'ticketDesk':'roster']).toBeUndefined()
  expect(challenge).toHaveBeenCalledTimes(2)
})

it('ends the footer indicator on failure and allows a fresh roster read',async()=>{
  const {mount,overseas}=setup()
  overseas.mockRejectedValueOnce(new Error('offline'))
  mount()
  const notice=await screen.findByText(/無法讀取護照資料/)
  await waitFor(()=>expect(screen.queryByRole('status',{name:'名單更新中'})).toBeNull())
  expect(screen.queryByText('1 人')).toBeNull()
  fireEvent.click(within(notice).getByRole('button',{name:'重新載入'}))
  expect(await screen.findByText('1 人')).toBeVisible()
  expect(notice).not.toBeInTheDocument()
})

it('discards an expired roster and offers only a fresh authorized read',async()=>{
  vi.useFakeTimers()
  try{
    const {mount,officeView,challenge}=setup({},false,120000,true)
    const read=officeView.getMockImplementation()!
    officeView.mockImplementationOnce(async(...args)=>({...await read(...args),until:new Date(Date.now()+1500).toISOString()}))
    mount()
    await act(async()=>vi.advanceTimersByTimeAsync(20))
    expect(screen.getByText(code)).toBeVisible()
    await act(async()=>vi.advanceTimersByTimeAsync(1500))
    expect(screen.queryByText(code)).toBeNull()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    const before=challenge.mock.calls.length
    fireEvent.click(screen.getByRole('button',{name:'重新整理'}))
    await act(async()=>vi.advanceTimersByTimeAsync(20))
    expect(challenge.mock.calls.length).toBeGreaterThan(before)
    expect(screen.getByText(code)).toBeVisible()
  }finally{vi.useRealTimers()}
})

it('filters ticket registration status in one place and lets staff remove it',async()=>{
  const {mount,officeView}=setup()
  mount()
  await within(await screen.findByRole('table')).findByText('待登記')
  tickets()
  await within(screen.getByRole('table')).findByText('待登記')
  const reads=officeView.mock.calls.length
  const user=userEvent.setup()
  expect(screen.queryByRole('button',{name:/待登記 1/})).toBeNull()
  await user.click(screen.getByRole('button',{name:'篩選與排序'}))
  await user.click(screen.getByRole('button',{name:/登記狀態/}))
  expect(await screen.findByRole('option',{name:'待登記 (1)'})).toBeVisible()
  await user.click(screen.getByRole('option',{name:'已完成登記 (0)'}))
  expect(screen.queryByText(code)).toBeNull()
  await user.click(screen.getByRole('button',{name:/登記狀態：已完成登記/}))
  expect(screen.getByText(code)).toBeVisible()
  expect(officeView).toHaveBeenCalledTimes(reads)
})

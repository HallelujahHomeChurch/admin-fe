import {AnnualWorkspace} from './annual-context'
import { ticketColumns } from './passport-name'
import userEvent from '@testing-library/user-event'
import { act, fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { createRegistrationWindowsClient } from '@hallelujahhomechurch/operations-client'
import { useAuth } from '../../auth/auth-context'
import { validExtras, type OfficeTable, type OfficeCase } from './office-rows'
import { TicketDesk } from './TicketDesk'
import { TicketRoster } from './ticket-roster'
import { AnnualOffice } from './AnnualOffice'
import { AnnualRooms } from './AnnualRooms'
import { WindowApplication } from './WindowApplication'
import { WindowDesk } from './WindowDesk'
import { FeeReturn } from './fees/entry'
import { WindowOfficeTables } from './WindowOfficeTables'
import type { AnnualEvent } from './EditDeadline'
import type { WindowProps } from './RegistrationWindows'
import { registrationGrants } from './registration-finance'
import {TicketPicker,TicketPlatform} from './TicketSelectors'
import {TicketRegistrationDialog} from './TicketRegistrationDialog'
import {actionLabel,ticketRestriction,type Registration} from './annual-registration'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
// Keep the deferred Phase 2 room workflows covered while the shipped flag is off.
vi.mock('./annual-room-feature',()=>({annualRoomManagement:true}))
const event={
  eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID(),authorityId:crypto.randomUUID(),
  endsAt:new Date(Date.now()+86400000).toISOString(),
  canViewOverseas:true,roomsEnabled:true,officeTables:true,liveCount:2,globalAdmin:true,paused:false
} as AnnualEvent
const code='AAAAAAAA-01'
const headers=Array.from({length:14},(_,i)=>'欄'+i)
function person(id:string,flight='請辦公室協助訂票',ticket='已交辦，需追蹤') {
  return [id,'合成同名','已核准',flight,ticket,...Array(9).fill('-')]
}
function roster(rows=[person(code)]):OfficeTable {
  return {...event,until:new Date(Date.now()+60000).toISOString(),view:'roster',headers,rows,batchId:crypto.randomUUID()}
}

it('opens a purchased ticket without legs in the same editor and confirms a new advance',async()=>{
  const person:Registration={
    code,entryId:crypto.randomUUID(),subjectId:crypto.randomUUID(),revision:crypto.randomUUID(),name:'測試',
    mode:'office',editable:false,progress:'purchased',canRegister:false,canEdit:false,canAddLeg:true,out:false,back:false,legs:[]
  }
  expect(actionLabel(person)).toBe('編輯機票')
  const save=vi.fn().mockResolvedValue(person)
  render(<TicketRegistrationDialog person={person} title={person.name} english="" groups={[]} save={save} close={vi.fn()} reload={vi.fn()}/>)
  expect(screen.getByRole('heading',{name:'編輯機票'})).toBeVisible()
  expect(screen.getAllByLabelText(/航班號碼/)).toHaveLength(2)
  expect(save).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button',{name:'僅去程'}))
  await userEvent.click(screen.getByRole('checkbox',{name:'只需要單程'}))
  expect(screen.getByText(/單程完成後/)).toBeVisible()
  fireEvent.change(screen.getByLabelText(/航班號碼/),{target:{value:'CI721'}})
  fireEvent.change(screen.getByLabelText(/^航線/),{target:{value:'TPE-KUL'}})
  fireEvent.change(screen.getByLabelText('當地日期'),{target:{value:'2027-04-01'}})
  fireEvent.change(screen.getByLabelText('起飛時間'),{target:{value:'11:20'}})
  fireEvent.change(screen.getByLabelText('購票日期'),{target:{value:'2025-01-01'}})
  fireEvent.change(screen.getByLabelText('票款（NT$）'),{target:{value:'4000'}})
  await userEvent.click(screen.getByRole('radio',{name:/辦公室付款/}))
  await click('儲存變更')
  await screen.findByText(/確認新增此人的代墊款/)
  expect(save.mock.calls.every(([a])=>a==='draft')).toBe(true)
  await click('確定')
  await waitFor(()=>expect(save).toHaveBeenCalledWith('finish',person,expect.objectContaining({
    oneWay:true,amount:4000,payer:'office',confirmCost:true,legs:[expect.objectContaining({flight:'CI721'})]
  }),expect.any(String)))
})

it('offers the missing return without copying the outbound fare and still allows outbound edits',async()=>{
  const person:Registration={
    code,entryId:crypto.randomUUID(),subjectId:crypto.randomUUID(),revision:crypto.randomUUID(),name:'測試',
    mode:'office',editable:false,progress:'purchased',canRegister:false,canEdit:true,canAddLeg:true,out:true,back:false,
    legs:[{direction:'out',office:true,flight:'CI721',route:'TPE-KUL',date:'2027-04-01',time:'09:30',zone:'Asia/Taipei',amount:4200,payer:'office'}]
  }
  const save=vi.fn().mockResolvedValue(person)
  render(<TicketRegistrationDialog person={person} title={person.name} english="" groups={[]} save={save} close={vi.fn()} reload={vi.fn()}/>)
  expect(screen.getByRole('button',{name:'回程',pressed:true})).toBeVisible()
  expect(screen.getByLabelText('票款（NT$）')).toHaveValue(null)
  expect(screen.getByLabelText(/航班號碼/)).toHaveValue('')
  await userEvent.click(screen.getByRole('button',{name:'去程'}))
  expect(screen.getByLabelText(/航班號碼/)).toHaveValue('CI721')
  fireEvent.click(screen.getByText(/編輯購票資訊/))
  expect(screen.getByLabelText('票款（NT$）')).toHaveValue(4200)
})

it('confirms individual fare and payer changes only on finish',async()=>{
  const person:Registration={
    code,entryId:crypto.randomUUID(),subjectId:crypto.randomUUID(),revision:crypto.randomUUID(),name:'測試',
    mode:'office',editable:false,progress:'purchased',canRegister:false,canEdit:true,out:true,back:false,
    legs:[{direction:'out',office:true,flight:'CI123',route:'TPE-KUL',date:'2027-04-01',time:'09:30',
      zone:'Asia/Taipei',purchaseDate:'2025-01-01',amount:4200,payer:'office',order:'SHARED'}]
  }
  const save=vi.fn().mockResolvedValue(person)
  render(<TicketRegistrationDialog person={person} title={person.name} english="" groups={[]} save={save}
    payers={new Map([['BBBBBBBB-01','測試代墊人']])} close={vi.fn()} reload={vi.fn()}/>)
  fireEvent.click(screen.getByText(/編輯購票資訊/))
  fireEvent.change(screen.getByLabelText('票款（NT$）'),{target:{value:'4300'}})
  await userEvent.click(screen.getByRole('radio',{name:/由其他人付款/}))
  await userEvent.click(screen.getByRole('button',{name:/實際付款人/}))
  await userEvent.click(await screen.findByRole('option',{name:/測試代墊人/}))
  await click('儲存變更')
  await screen.findByText(/確認更正此人的票款與付款人/)
  expect(save.mock.calls.every(([action])=>action==='draft')).toBe(true)
  await click('確定')
  await waitFor(()=>expect(save).toHaveBeenCalledWith('finish',person,expect.objectContaining({
    amount:4300,payer:'BBBBBBBB-01',confirmCost:true,order:'SHARED'
  }),expect.any(String)))
  expect(save.mock.calls.filter(([a])=>a==='draft').every(([, ,f])=>!f.confirmCost)).toBe(true)
})

it('keeps payer codes distinct when searching by name and code and offers custom platforms',async()=>{
  const choose=vi.fn(),change=vi.fn()
  render(<><TicketPicker label="付款人" items={[{id:'A',label:'合成同名 · A'},{id:'B',label:'合成同名 · B'}]} choose={choose}/>
    <TicketPlatform change={change}/></>)
  await userEvent.click(screen.getByRole('button',{name:/付款人/}))
  fireEvent.change(await screen.findByRole('searchbox'),{target:{value:'同名 · b'}})
  expect(screen.queryByRole('option',{name:/同名 · A/})).toBeNull()
  await userEvent.click(screen.getByRole('option',{name:/同名 · B/}))
  expect(choose).toHaveBeenCalledWith('B')
  await userEvent.click(screen.getByRole('button',{name:/購票平台/}))
  await userEvent.click(await screen.findByRole('option',{name:/Trip.com/}))
  expect(change).toHaveBeenCalledWith('Trip.com')
  await userEvent.click(screen.getByRole('button',{name:/購票平台/}))
  await userEvent.click(await screen.findByRole('option',{name:/自行輸入/}))
  expect(screen.getByLabelText('購票平台名稱')).toBeVisible()
})

it('explains unavailable actions and distinguishes existing drafts',()=>{
  const p={mode:'office',progress:'booking',hasDraft:true,canRegister:true} as Registration
  expect(actionLabel(p)).toBe('繼續登記')
  for(const restriction of ['mode','change','payment','booking','missingJourney'] as const){
    const blocked={...p,canRegister:false,restriction}
    expect(actionLabel(blocked)).toBeUndefined()
    expect(ticketRestriction(blocked)).toContain('請')
  }
})

const second='BBBBBBBB-01'
async function auditSetup(jump=false,expired=false,returned=false){
  const a=person(code),b=person(second)
  a[2]='取消待審';a[4]='';b[1]='乙合成';b[2]=returned?'已退回':'重新報名待審';b[4]=''
  const table=roster([a,b])
  const ref=()=>({entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()})
  table.participantRefs={[code]:ref(),[second]:ref()}
  table.stays={[code]:{choice:'office',entryId:table.participantRefs[code].entryId},[second]:{choice:'office',entryId:table.participantRefs[second].entryId}}
  const active={...event,ticketRegistrationEnabled:true,ticketDeskEnabled:true,itineraryEnabled:true}
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  const api={officeView:async()=>({...event,until:table.until,rows:[code,second].map(c=>({...table.participantRefs![c],code:c,mode:'review',revision:crypto.randomUUID(),progress:'pending',canRegister:false,canEdit:false,editable:false,out:false,back:false,legs:[]}))}), query:async()=>({rows:[active]})} as unknown as WindowProps['api']
  const original=vi.fn()
  render(<AnnualOffice table={table} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=>null}
    position={jump?{jump:{code:second,expires:Date.now()+(expired?-1:60000)}}:{}}
    verify={fn=>fn()} original={original} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  const grid=within(await screen.findByRole('table',{hidden:jump}))
  if(!jump){
    expect(grid.queryByText(code)).toBeNull()
    await click('篩選與排序')
    expect(screen.getByRole('button',{name:/報名狀態/})).toHaveTextContent('已報名')
    expect(screen.queryByText('已取消或已退回')).toBeNull()
    fireEvent.click(screen.getByRole('button',{name:'待處理 (2)'}))
    expect(grid.getByText(code)).toBeVisible()
  }
  if(!jump)expect(grid.getByText(second)).toBeVisible()
  return {grid,original}
}

it('returns to the located rejected person and clears back to registered',async()=>{
  const {grid}=await auditSetup(true,false,true)
  await click('關閉')
  expect(grid.getByText(second)).toBeVisible()
  await click('已退回')
  expect(grid.queryByText(second)).toBeNull()
})
it('clears pending and resets to registered even when no one is registered',async()=>{
  const {grid}=await auditSetup()
  await click('待處理 (2)')
  expect(grid.queryByText(code)).toBeNull()
  await click('待處理 (2)')
  await click('清除篩選')
  expect(grid.queryByText(second)).toBeNull()
  expect(screen.getByRole('button',{name:/報名狀態/})).toHaveTextContent('已報名')
})
it('opens live application review from the modern roster',async()=>{
 const {grid,original}=await auditSetup()
 expect(grid.getByText('取消待審')).toBeVisible()
 expect(grid.getByText('重新報名待審')).toBeVisible()
 fireEvent.click(grid.getByText(code))
 fireEvent.click(await screen.findByRole('button',{name:'審核申請'}))
 await waitFor(()=>expect(original).toHaveBeenCalledWith(expect.any(String),code,false))
})
it('locates the fee exception by exact code',async()=>{
 await auditSetup(true)
 const dialog=within(await screen.findByRole('dialog'))
 expect(dialog.getByText(second)).toBeVisible()
 fireEvent.click(dialog.getByRole('button',{name:'機票'}))
 expect(dialog.getByText('重新報名待審')).toBeVisible()
})
it('shows the selected cancellation code before choosing a decision',async()=>{
  const table=roster()
  table.rows[0][2]='取消待審'
  const id=entryId(code),subjectId=crypto.randomUUID()
  table.stays={[code]:{choice:'office',entryId:id}}
  table.participantRefs={[code]:{entryId:id,subjectId}}
  const entry={entryId:id,entryVersion:crypto.randomUUID(),state:'confirmed',mode:'live',
    participants:[{position:1,state:'cancel_pending',subjectId,revision:crypto.randomUUID()}]}
  const close=vi.fn()
  render(<WindowApplication api={{desk:async()=>({rows:[entry],total:1})} as unknown as WindowProps['api']}
    binding={{authorityId:event.authorityId}} table={table} entryId={id} selectedCode={code} expectedSubject={subjectId}
    close={close} done={vi.fn()} failed={vi.fn()} onBusy={vi.fn()}/>)
  expect(await screen.findByText(code)).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'返回個人資料'}))
  expect(close).toHaveBeenCalledOnce()
})
it('retains checked travelers across searches',async()=>{
 await auditSetup()
 fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('機票'))
 const input=screen.getByPlaceholderText('姓名、編號或訂位代號')
 const find=(value:string)=>fireEvent.change(input,{target:{value}})
 find(code)
 fireEvent.click(await screen.findByRole('checkbox',{name:'合成同名'}))
 expect(screen.getByText(/已選 1 人/)).toBeVisible()
 find(second)
 expect(screen.getByText('目前篩選外 1 人')).toBeVisible()
 find('')
 expect(screen.getByRole('checkbox',{name:'合成同名'})).toBeChecked()
 find(second)
 fireEvent.click(screen.getByRole('checkbox',{name:'乙合成'}))
 find('')
 expect(screen.getByRole('checkbox',{name:'合成同名'})).toBeChecked()
 expect(screen.getByRole('checkbox',{name:'乙合成'})).toBeChecked()
 expect(screen.getByText(/已選 2 人/)).toBeVisible()
 fireEvent.click(screen.getByText('查看已選'))
 fireEvent.click(screen.getAllByRole('button',{name:'移除'})[1])
 expect(screen.getByRole('checkbox',{name:'乙合成'})).not.toBeChecked()
 expect(screen.getByRole('checkbox',{name:'合成同名'})).toBeChecked()
})

it('rejects an expired fee link without opening a person',async()=>{
 await auditSetup(true,true)
 expect(await screen.findByText('無法定位此人，請重新核對報名編號。')).toBeVisible()
 expect(screen.queryByRole('dialog')).toBeNull()
})

it('limits same-name cancellation decisions to the selected modern subject',async()=>{
  const table=roster([person(code),person('AAAAAAAA-02')])
  const id=entryId(code)
  table.stays=Object.fromEntries(table.rows.map(([c])=>[c,{choice:'office',entryId:id}]))
  table.rows.forEach(row=>{row[2]='取消待審'})
  const participants=[1,2].map(position=>({position,state:'cancel_pending',subjectId:crypto.randomUUID(),revision:crypto.randomUUID()}))
  table.participantRefs=Object.fromEntries(table.rows.map(([c],i)=>[c,{entryId:id,subjectId:participants[i].subjectId}]))
  const entry={entryId:id,entryVersion:crypto.randomUUID(),state:'confirmed',mode:'live',participants}
  const decide=vi.fn().mockResolvedValue(entry)
  const done=vi.fn()
  render(<WindowApplication api={{desk:async()=>({rows:[entry],total:1}),decide} as unknown as WindowProps['api']}
    binding={{authorityId:event.authorityId}} table={table} entryId={id} selectedCode={code} expectedSubject={participants[0].subjectId}
    close={vi.fn()} done={done} failed={vi.fn()} onBusy={vi.fn()}/>)
  fireEvent.click(await screen.findByRole('button',{name:'核准取消報名'}))
  fireEvent.click(screen.getByRole('button',{name:'確認核准取消報名'}))
  await waitFor(()=>expect(done).toHaveBeenCalledWith([code]))
  expect(decide.mock.calls[0][0]).toMatchObject({entryId:id,entryVersion:entry.entryVersion,subjectId:participants[0].subjectId,personRevision:participants[0].revision})
})

it('requests the people projection and the ticket list on the annual window route',async()=>{
  const active={...event,ticketDeskEnabled:true,itineraryEnabled:true,ticketRegistrationEnabled:true}
  const data=roster()
  const id={entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}
  data.participantRefs={[code]:id}
  delete data.batchId
  const challenge=vi.fn(async()=>crypto.randomUUID())
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge}}} as unknown as ReturnType<typeof useAuth>)
  const officeView=vi.fn(async({itinerary,view})=>{
    if(view==='roster'&&itinerary?.action==='people')return data
    if(view==='tickets'&&itinerary?.action==='tickets')return {...event,until:data.until,rows:[
      {...id,code,mode:'special',editable:true,revision:crypto.randomUUID(),out:false,back:false,progress:'pending',canRegister:true,canEdit:false,legs:[]}
    ]}
    throw Error()
  })
  const api={officeView,query:vi.fn().mockResolvedValue({rows:[active]})} as unknown as WindowProps['api']
  render(<WindowOfficeTables api={api} grants={{...registrationGrants([]),logistics:true,documents:true}}
    binding={{authorityId:event.authorityId!}} event={active} eventId={event.eventId}
    eventVersion={event.eventVersion} onDecided={vi.fn()} onRevoked={vi.fn()} reviewRooms={vi.fn()} fallback={null} openRoster modern/>)
  const overview=await screen.findByRole('table',{name:'總覽'})
  await within(overview).findByText('待登記')
  overview.parentElement!.scrollLeft=140
  fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('機票'))
  expect(await screen.findByRole('button',{name:'登記機票'})).toBeEnabled()
  const tickets=screen.getByRole('table',{name:'機票'})
  expect(tickets.parentElement!.scrollLeft).toBe(0)
  expect(screen.queryByText('已交辦，需追蹤')).toBeNull()
  tickets.parentElement!.scrollLeft=85
  fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('總覽'))
  expect(screen.getByRole('table',{name:'總覽'}).parentElement!.scrollLeft).toBe(0)
})

it.each([true,false,undefined])('keeps member flights and scopes group flight progress, canViewOverseas=%s',async canViewOverseas=>{
  const assignmentId=crypto.randomUUID()
  const active={...event,canViewOverseas,globalAdmin:false,eventAdmin:true,assignmentId,passportUntil:event.endsAt,
    ticketDeskEnabled:true,itineraryEnabled:true,ticketRegistrationEnabled:true}
  const data=roster()
  const member={entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}
  const guests=[
    {code:'BBBBBBBB-01',progress:'pending',label:'待登記',hasDraft:false},
    {code:'CCCCCCCC-01',progress:'booking',label:'登記中',hasDraft:false},
    {code:'DDDDDDDD-01',progress:'booking',label:'登記中',hasDraft:true},
    {code:'EEEEEEEE-01',progress:'purchased',label:'已完成登記',hasDraft:false},
  ].map((guest,index)=>({...guest,entryId:crypto.randomUUID(),subjectId:crypto.randomUUID(),name:`合成海外旅客${index+1}`}))
  data.participantRefs={[code]:member}
  delete data.batchId
  const docs=guests.map(guest=>({Group:crypto.randomUUID(),Entry:guest.entryId,Subject:guest.subjectId,
    Code:guest.code,Name:guest.name,GroupLabel:'合成團體',Revision:crypto.randomUUID(),
    PassportMode:'event',PassportUntil:event.endsAt,Status:'provided',CanRead:true}))
  const passport={Family:'SAMPLE',Given:'GUEST',Number:'SYNTHETIC123',Expiry:'2035-01-01',Nationality:'TW',IssuingCountry:'TW'}
  const overseas=vi.fn(async({Action})=>{
    if(Action==='passportList')return docs
    if(Action==='passportRead')return passport
    throw Error('link management is unavailable')
  })
  const challenge=vi.fn(async()=>crypto.randomUUID())
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge},overseas},profile:{permissions:[]}} as unknown as ReturnType<typeof useAuth>)
  const officeView=vi.fn(async({itinerary,view})=>{
    if(view==='roster'&&itinerary?.action==='people')return data
    if(view==='tickets'&&itinerary?.action==='tickets')return {...active,until:data.until,rows:[
      {...member,code,mode:'overseas',editable:true,revision:crypto.randomUUID(),out:false,back:false,progress:'pending',canRegister:true,canEdit:false,legs:[]},
      ...guests.map(guest=>({...guest,mode:'overseas',editable:guest.progress!=='purchased',revision:crypto.randomUUID(),out:guest.progress!=='pending'&&!guest.hasDraft,
        back:guest.progress==='purchased',canRegister:guest.progress!=='purchased',canEdit:guest.progress==='purchased',
        legs:guest.progress==='purchased'?[
          {direction:'out',flight:'星宇航空JX725',route:'TPE-KUL',zone:'Asia/Taipei',date:'2027-04-03',time:'08:45'},
          {direction:'back',flight:'馬來西亞亞洲航空公司AK122',route:'KUL-TPE',zone:'Asia/Kuala_Lumpur',date:'2027-04-08',time:'14:45'}
        ]:[]}))
    ]}
    throw Error()
  })
  const api={officeView,query:vi.fn().mockResolvedValue({rows:[active]})} as unknown as WindowProps['api']
  render(<WindowOfficeTables api={api} grants={{...registrationGrants([]),logistics:true,documents:true}}
    binding={{authorityId:event.authorityId!,assignmentId}} event={active} eventId={event.eventId}
    eventVersion={event.eventVersion} onDecided={vi.fn()} onRevoked={vi.fn()} reviewRooms={vi.fn()} fallback={null} openRoster modern/>)
  const grid=within(await screen.findByRole('table',{name:'總覽'}, {timeout:5000}))
  expect(grid.getByText(code)).toBeVisible()
  expect(screen.queryByText('海外連結')).toBeNull()
  expect(overseas).toHaveBeenCalledWith({Action:'passportList',Event:event.eventId,Version:event.eventVersion,Assignment:assignmentId},expect.any(AbortSignal))
  expect(grid.queryByText(guests[0].code)).toBeNull()
  await click('篩選與排序')
  await userEvent.click(screen.getByRole('button',{name:/報名狀態/}))
  expect(screen.queryByRole('option',{name:'報名'})).toBeNull()
  if(!canViewOverseas){
    expect(screen.queryByRole('option',{name:'海外團體'})).toBeNull()
    await userEvent.keyboard('{Escape}')
    fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('機票'))
    const tickets=within(await screen.findByRole('table',{name:'機票'}))
    expect(await tickets.findByText('海外')).toBeVisible()
    expect(tickets.getByText(code)).toBeVisible()
    expect(tickets.queryByText(/合成海外旅客/)).toBeNull()
    expect(tickets.getAllByRole('row')).toHaveLength(2)
    return
  }
  await userEvent.click(await screen.findByRole('option',{name:'海外團體'}))
  fireEvent.click(await grid.findByText(guests[0].code))
  const drawer=within(await screen.findByRole('dialog'))
  fireEvent.click(drawer.getByRole('button',{name:'護照'}))
  expect(await drawer.findByText(passport.Number)).toBeVisible()
  await click('關閉')
  fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('機票'))
  const tickets=within(await screen.findByRole('table',{name:'機票'}))
  const row=(code:string)=>within(tickets.getByText(code).closest('tr')!)
  for(const guest of guests){
    const guestRow=row(guest.code)
    expect(guestRow.getByText(guest.label)).toBeVisible()
    expect(guestRow.queryByRole('button',{name:/登記機票|繼續登記/})).toBeNull()
    if(guest.progress==='purchased')expect(guestRow.getByRole('button',{name:'編輯機票'})).toBeEnabled()
    else expect(guestRow.queryByRole('button',{name:'編輯機票'})).toBeNull()
  }
  expect(row(code).getByRole('button',{name:'登記機票'})).toBeEnabled()
  fireEvent.click(row(guests[2].code).getByRole('checkbox'))
  fireEvent.click(row(code).getByRole('checkbox'))
  expect(screen.getByRole('button',{name:'批次登記機票'})).toBeDisabled()
  expect(screen.queryByText('已有草稿，請逐人繼續登記。')).toBeNull()
  await click('清除選取')
  for(const guest of [guests[0],guests[3]]){
    fireEvent.click(row(guest.code).getByText(guest.code))
    const ticketDrawer=within(await screen.findByRole('dialog'))
    expect(ticketDrawer.queryByRole('button',{name:/登記機票|繼續登記/})).toBeNull()
    if(guest.progress==='purchased'){
      expect(ticketDrawer.getByRole('button',{name:'編輯機票'})).toBeEnabled()
      for(const flight of ['JX725','AK122']){
        expect(ticketDrawer.getByText(flight)).toBeVisible()
        expect(ticketDrawer.getByText(flight).parentElement?.querySelector('img')).toBeTruthy()
      }
      expect(ticketDrawer.queryByText('購票日期')).toBeNull()
      expect(ticketDrawer.queryByText('付款人')).toBeNull()
    }
    else expect(ticketDrawer.queryByRole('button',{name:'編輯機票'})).toBeNull()
    await click('關閉')
  }
  expect(overseas.mock.calls.every(([q])=>q.Action==='passportList'||q.Action==='passportRead')).toBe(true)
},15000)

it('uses one person drawer and a separate registration dialog, with an empty purchased action',async()=>{
  const data=roster()
  const id={entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}
  data.participantRefs={[code]:id}
  data.ages={[code]:8}
  const active={...event,ticketRegistrationEnabled:true}
  const challenge=vi.fn(async()=>crypto.randomUUID())
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge}}} as unknown as ReturnType<typeof useAuth>)
  const calls:string[]=[]
  const officeView=vi.fn(async({itinerary:q})=>{
    calls.push(q.action)
    const done=q.action==='finish'
    return {...event,until:data.until,rows:[{...id,code,mode:'office',editable:false,revision:crypto.randomUUID(),out:done,back:done,
      progress:done?'purchased':q.action==='tickets'?'pending':'booking',canRegister:!done,canEdit:done,
      draft:q.action==='start'?{legs:['out','back'].map(direction=>({direction,flight:'CI123',date:direction==='out'?'2027-03-01':'2027-03-02',time:'12:30',zone:'Asia/Taipei',route:'TPE-KUL'}))}:undefined,
      sharedPurchase:done,legs:done?q.form.legs.map((leg:object)=>({...leg,amount:4200})):[]}]}
  })
  const api={officeView,query:vi.fn().mockResolvedValue({rows:[active]})} as unknown as WindowProps['api']
  render(<AnnualOffice table={data} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=>null}
    verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  expect(within(await screen.findByRole('table')).getByText('待登記')).toBeVisible()
  fireEvent.click(screen.getByText(code))
  const drawer=await screen.findByRole('dialog')
  expect(drawer).not.toHaveTextContent('報名狀態')
  fireEvent.click(within(drawer).getByText('機票'))
  expect(calls).toEqual(['tickets'])
  fireEvent.click(within(drawer).getByText('登記機票'))
  await screen.findByText('完成登記')
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  expect(drawer).not.toBeInTheDocument()
  await click('完成登記')
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('機票'))
  const row=screen.getByText(code).closest('tr')!
  expect(row).toHaveTextContent('已完成登記')
  expect(row.lastElementChild).toHaveTextContent('編輯機票')
  fireEvent.click(screen.getByText(code))
  const purchased=within(await screen.findByRole('dialog'))
  expect(purchased.getAllByText('4,200')).toHaveLength(1)
  expect(purchased.getAllByText(/CI123/)).toHaveLength(2)
  expect(calls).toEqual(['tickets','start','finish'])
})

it.each(['overseas','special'])('flushes %s ticket drafts on close and retries with the same operation',async mode=>{
  const data=roster()
  const id={entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}
  data.participantRefs={[code]:id}
  const active={...event,ticketRegistrationEnabled:true}
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  const writes:string[]=[]
  let draft={}
  const officeView=vi.fn(async({itinerary:q})=>{
    if(q.action==='draft'){
      writes.push(q.operationId)
      draft=q.form
      if(writes.length===1)throw Error()
    }
    return {...event,until:data.until,rows:[{...id,code,mode,editable:false,revision:crypto.randomUUID(),out:false,back:false,
      progress:'pending',canRegister:true,canEdit:false,draft:q.action==='tickets'?undefined:draft,legs:[]}]}
  })
  const api={officeView,query:vi.fn().mockResolvedValue({rows:[active]})} as unknown as WindowProps['api']
  render(<AnnualOffice table={data} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=>null}
    verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('機票'))
  await click('登記機票')
  fireEvent.change((await screen.findAllByLabelText('航班號碼'))[0],{target:{value:'CI711'}})
  await click('關閉')
  await click('草稿未儲存，重試')
  await screen.findByText('草稿已儲存')
  expect(writes).toEqual([expect.any(String),writes[0]])
  await click('關閉')
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByText(code).closest('tr')).toHaveTextContent('待登記')
  await click('登記機票')
  expect(await screen.findByDisplayValue('CI711')).toBeInTheDocument()
})

it('keeps a conflicting draft visible until the operator confirms reloading the roster',async()=>{
  const data=roster()
  const id={entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}
  data.participantRefs={[code]:id}
  const active={...event,ticketRegistrationEnabled:true}
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  const calls:string[]=[]
  const officeView=vi.fn(async({itinerary:q})=>{
    calls.push(q.action)
    if(q.action==='draft')throw {name:'OperationsApiError',status:409}
    return {...event,until:data.until,rows:[{...id,code,mode:'office',editable:false,revision:crypto.randomUUID(),out:false,back:false,
      progress:'booking',canRegister:true,canEdit:false,draft:q.action==='start'?{}:undefined,legs:[]}]}
  })
  const api={officeView,query:vi.fn().mockResolvedValue({rows:[active]})} as unknown as WindowProps['api']
  render(<AnnualOffice table={data} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=>null}
    verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('機票'))
  await click('登記機票')
  fireEvent.change((await screen.findAllByLabelText('航班號碼'))[0],{target:{value:'CI712'}})
  await click('關閉')
  await click('重新載入名單')
  await click('取消')
  expect(screen.getByDisplayValue('CI712')).toBeDisabled()
  await click('重新載入名單')
  await click('確定')
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toEqual(['tickets','start','draft','tickets'])
})

it('rejects unknown codes, non-roster reasons and malformed case records',()=>{
  const data=roster()
  expect(validExtras(data)).toBe(true)
  expect(validExtras({...data,rows:[...data.rows,[data.rows[0][0],'另一位同名者']]})).toBe(false)
  expect(validExtras({...data,rows:[...data.rows,[' ','空白代號']]})).toBe(false)
  expect(validExtras({...data,documentTasks:{other:['contact']}})).toBe(false)
  expect(validExtras({...data,view:'tickets',documentTasks:{[code]:['review']}})).toBe(false)
  expect(validExtras({...data,documentTasks:{[code]:['review','review']}})).toBe(false)
  const contact:OfficeCase={version:crypto.randomUUID(),kind:'contact'}
  expect(validExtras({...data,officeCases:{[code]:contact}})).toBe(true)
  expect(validExtras({...data,officeCases:{[code]:{...contact,outcome:'paid',recordedAt:event.endsAt,followAt:event.endsAt}}})).toBe(false)
  expect(validExtras({...data,officeCases:{[code]:{...contact,outcome:'member'}}})).toBe(false)
})

async function desk(data:OfficeTable,documents=true,ticketDeskEnabled=false) {
  const active=ticketDeskEnabled?{...event,ticketDeskEnabled}:event
  const challenge=vi.fn(async()=>crypto.randomUUID())
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge}}} as unknown as ReturnType<typeof useAuth>)
  const officeView=vi.fn().mockResolvedValueOnce(data)
  const decide=vi.fn(),original=vi.fn(),rooms=vi.fn(),officeCheck=vi.fn()
  const agent=vi.fn()
  const api={agent,decide,officeView,desk:original,rooms,officeCheck,query:vi.fn().mockResolvedValue({rows:[active]})} as unknown as WindowProps['api']
  const grants={...registrationGrants([]),logistics:true,documents}
  render(<WindowOfficeTables api={api} grants={grants} binding={{authorityId:event.authorityId!}} event={active} eventId={event.eventId}
    eventVersion={event.eventVersion} onDecided={vi.fn()} onRevoked={vi.fn()} reviewRooms={vi.fn()} fallback={null} openRoster modern/>)
  await screen.findByRole('navigation',{name:'報名作業'})
  return {agent,decide,officeView,challenge,original,rooms,officeCheck}
}
async function filterRoster(task:string){
  await click('篩選與排序')
  const picker=await screen.findByRole('button',{name:/篩選報名與待辦/})
  await userEvent.click(picker)
  await userEvent.click(await screen.findByRole('option',{name:new RegExp('^'+task+' ·')}))
  await waitFor(()=>expect(picker).toHaveTextContent(task))
  await click('收合篩選')
}
async function openPerson(id=code){
  await userEvent.click(await screen.findByText(id))
  await screen.findByRole('dialog')
}
async function openReview(id=code){
  await openPerson(id)
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:/審核/}))
}
async function click(name:string) {
  fireEvent.click(await screen.findByRole('button',{name}))
}
it('opens an assigned order without losing document work or treating payment as no purchase', async()=>{
  const data=roster()
  data.documentTasks={[code]:['review']}
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID(),outcome:'paid',recordedAt:new Date().toISOString(),followAt:event.endsAt}}
  const {officeView}=await desk(data)
  await filterRoster('待同工核對')
  expect(screen.queryByRole('button',{name:'核對'})).toBeNull()
  fireEvent.click(screen.getByText('合成同名'))
  const sheet=within(await screen.findByRole('dialog'))
  expect(sheet.getByRole('button',{name:'核對護照'})).toBeVisible()
  expect(sheet.queryByText('查證未購票')).toBeNull()
  expect(sheet.queryByRole('option',{name:'等本人回覆'})).toBeNull()
  expect(sheet.getByRole('option',{name:'核實已購票'})).toBeVisible()
  expect(officeView).toHaveBeenCalledTimes(1)
})
it.each(['verifiedIssued','voided'] as const)('verifies the exact original order and sends only a checked decision: %s', async outcome=>{
  const data=roster()
  const version=crypto.randomUUID()
  data.officeCases={[code]:{kind:'order',version,outcome:'issued',recordedAt:new Date().toISOString(),followAt:event.endsAt}}
  const {officeView}=await desk(data)
  await openPerson()
  expect(screen.queryByRole('option',{name:'已付款待出票'})).toBeNull()
  const choose=(outcome:string)=>fireEvent.change(screen.getByLabelText('本次結果'),{target:{value:outcome}})
  choose(outcome==='verifiedIssued'?'voided':'verifiedIssued')
  fireEvent.click(screen.getByRole('checkbox'))
  choose(outcome)
  expect(screen.queryByLabelText('下次追蹤（台灣時間）')).toBeNull()
  const issued=outcome==='verifiedIssued'
  const submit=screen.getByRole('button',{name:issued?'確認核實已購票':'確認解除原訂票作業'})
  expect(submit).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox'))
  officeView.mockResolvedValueOnce({...data,officeCases:{},rows:[person(code,undefined,issued?'已出票，需追蹤':'待補件')]})
  fireEvent.click(submit)
  await screen.findByText(issued?/已核實購票/:/已解除原訂票作業，未執行/)
  expect(officeView.mock.calls[1][0].followUp).toEqual({code,version,outcome,confirmed:true})
  expect(officeView.mock.calls[1][0]).not.toHaveProperty('booking')
})
it('hides both decisions without document permission and never uses a ticket batch for known payment', async()=>{
  const data=roster([person(code,undefined,'已交辦')])
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID(),outcome:'paid',recordedAt:new Date().toISOString(),followAt:event.endsAt}}
  await desk(data,false)
  await openPerson()
  expect(screen.queryByText('確認購票紀錄')).toBeNull()
  expect(screen.queryByRole('optgroup')).toBeNull()
  expect(screen.queryByLabelText('本次結果')).toBeNull()
  expect(screen.getByText('請有文件權限的同工核實原訂單。')).toBeVisible()
})
it('keeps an unverified order read-only without document permission',async()=>{
  const data=roster()
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID()}}
  await desk(data,false)
  await openPerson()
  expect(screen.queryByLabelText('本次結果')).toBeNull()
  expect(screen.queryByRole('option',{name:'已付款待出票'})).toBeNull()
  expect(screen.queryByRole('option',{name:'平台已出票待核實'})).toBeNull()
})
it.each([true,false])('leaves assignments read-only without an order case, legacy=%s',async legacy=>{
  const data=roster([person(code,undefined,'已交辦')])
  if(!legacy)data.officeCases={}
  await desk(data)
  await openPerson()
  await screen.findByRole('dialog')
  expect(screen.queryByText('儲存本次結果')).toBeNull()
  expect(screen.queryByText('確認購票紀錄')).toBeNull()
  expect(screen.queryByText('查證未購票')).toBeNull()
  expect(screen.getByText('這筆訂票目前僅供查看，請其他有權同工核實原訂單。')).toBeVisible()
})
it('refuses a stale decision and hides the original ticket actions even on an unchanged passport', async()=>{
  const data=roster([person(code,undefined,'已交辦')])
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID(),outcome:'paid',recordedAt:new Date().toISOString(),followAt:event.endsAt}}
  const {officeView}=await desk(data)
  await openPerson()
  expect(screen.queryByText('確認購票紀錄')).toBeNull()
  expect(screen.queryByText('查證未購票')).toBeNull()
  fireEvent.change(screen.getByLabelText('本次結果'),{target:{value:'verifiedIssued'}})
  fireEvent.click(screen.getByRole('checkbox'))
  officeView.mockResolvedValueOnce(data)
  await click('確認核實已購票')
  await screen.findByText(/無法確認儲存結果/)
  expect(screen.getByRole('button',{name:'查詢工作名單'})).toBeEnabled()
})
it('keeps full ticket data out of the menu and returns to the roster after a stale ticket command', async()=>{
  const data=roster([person(code,undefined,'已交辦')])
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID()}}
  const {officeView}=await desk(data)
  fireEvent.click(screen.getByRole('button',{name:'更多'}))
  await click('機票')
  await screen.findByText('下一步')
  await click('查原訂單')
  await screen.findByRole('dialog')
  expect(officeView).toHaveBeenCalledTimes(1)
  officeView.mockResolvedValueOnce({...data,officeCases:undefined,view:'tickets',headers:ticketColumns,rows:[[code,'合成同名',...Array(9).fill('-'),'已交辦']]})
  await click('確認購票紀錄')
  officeView.mockRejectedValueOnce({status:409})
  await click('確認已購票')
  await screen.findByText(/未能確認訂票狀態，請查詢工作名單/)
  expect(screen.getByRole('button',{name:'查詢工作名單'})).toBeEnabled()
  expect(officeView).toHaveBeenCalledTimes(3)
})
it('requires explicit verification before ending an unpaid assignment',async()=>{
  const data=roster()
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID()}}
  const {officeView}=await desk(data)
  await openPerson()
  expect(screen.getByText('確認核實已購票')).toBeDisabled()
  await click('查證未購票')
  const close=await screen.findByRole('button',{name:'確認結束本次訂票'})
  expect(close).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox'))
  expect(close).toBeEnabled()
  fireEvent.click(close)
  await waitFor(()=>expect(officeView).toHaveBeenCalledTimes(2))
  expect(officeView.mock.calls[1][0]).toMatchObject({view:'roster',booking:{code,action:'close',batchId:data.batchId}})
})

function ticketData(){
  const data=roster([person(code,undefined,'已核對')])
  data.rows[0].splice(7,4,'合成手機','test@example.invalid','測試性別','合成生日')
  const ticket=[code,'合成同名','合成姓','合成名','合成生日','測試性別','TWN','合成護照甲','JP','合成效期','合成手機','test@example.invalid','可訂票']
  const batch={...data,view:'tickets',headers:['報名編號','姓名','護照英文姓','護照英文名','生日','性別','國籍','護照號碼','核發國','護照效期','聯絡手機','Email','訂票狀態'],
    rows:[ticket,ticket.map((v,i)=>i===0?'AAAAAAAA-02':i===7?'合成護照乙':v)]}
  return {data,batch}
}
it('reveals only a verified, explicitly chosen ticket and discards it when hidden',async()=>{
  const {data,batch}=ticketData()
  const {officeView}=await desk(data)
  officeView.mockResolvedValueOnce(batch)
  expect(screen.queryByText('下一步')).toBeNull()
  expect(screen.queryByText('查看機票資料')).toBeNull()
  const before=officeView.mock.calls.length
  expect(screen.queryByText('人數說明')).toBeNull()
  const row=screen.getByText('待購票').closest('tr')!
  expect(within(row).getAllByRole('button')).toHaveLength(1)
  fireEvent.click(screen.getByText('待購票'))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(officeView).toHaveBeenCalledTimes(before)
  await click('機票')
  await click('開始訂票')
  await screen.findByLabelText('承辦人')
  expect(screen.queryByText(/合成護照/)).toBeNull()
  await click('查看此人訂票資料')
  expect(await screen.findByText('合成護照甲')).toBeVisible()
  for(const text of ['護照英文姓','護照英文名','合成姓','合成名'])expect(screen.getByText(text)).toBeVisible()
  expect(screen.getByText('中華民國')).toBeVisible()
  expect(screen.getByText('日本')).toBeVisible()
  expect(batch.rows[0][6]).toBe('TWN')
  expect(screen.queryByText('合成護照乙')).toBeNull()
  await click('隱藏訂票資料')
  expect(screen.queryByText(/合成護照/)).toBeNull()
  await click('查看此人訂票資料')
  await screen.findByText('合成護照甲')
  fireEvent(window,new Event('pagehide'))
  expect(screen.queryByText(/合成護照/)).toBeNull()
  expect(screen.queryByLabelText('承辦人')).toBeNull()
})

it.each([false,true])('sends only an explicitly reviewed updated ticket through the published client, changed=%s',async changed=>{
  const {data,batch}=ticketData()
  if(changed)data.deliveryChanged=[code]
  batch.batchId=crypto.randomUUID()
  const {officeView}=await desk(data)
  const requests:unknown[]=[]
  const client=createRegistrationWindowsClient({
    baseUrl:location.origin,getAccessToken:async()=>'synthetic',refreshAfterUnauthorized:async()=>null,
    async fetcher(input){
      const request=input as Request
      expect(new URL(request.url).pathname).toBe('/api/admin/operations/registrations/windows/office-view')
      requests.push(await request.json())
      return Response.json(requests.length===1?batch:{...batch,rows:[[code,'合成同名',...Array(10).fill(''),'已交辦']]})
    }
  }).admin
  officeView.mockImplementation(client.officeView)
  await click('機票')
  await click(changed?'核對異動資料':'開始訂票')
  fireEvent.change(await screen.findByLabelText('承辦人'),{target:{value:'合成經辦'}})
  const assign=screen.getByRole('button',{name:'確認開始訂票'})
  if(changed){
    expect(screen.queryByLabelText(/依 Excel 訂票/)).toBeNull()
    expect(assign).toBeDisabled()
    expect(screen.queryByRole('checkbox')).toBeNull()
    await click('查看此人訂票資料')
    const prompt=await screen.findByRole('checkbox',{name:/已停用舊檔/})
    expect(screen.getByText('合成護照甲')).toBeVisible()
    expect(screen.queryByText('合成護照乙')).toBeNull()
    expect(assign).toBeDisabled()
    fireEvent.click(prompt)
    expect(assign).toBeEnabled()
    await click('隱藏訂票資料')
    expect(assign).toBeDisabled()
    await click('查看此人訂票資料')
    fireEvent.click(await screen.findByRole('checkbox'))
  }
  expect(assign).toBeEnabled()
  fireEvent.click(assign)
  await screen.findByText(/已更新這位參加者的訂票紀錄/)
  expect(requests).toHaveLength(2)
  expect(requests[1]).toMatchObject({view:'tickets',booking:{code,action:'assign',recipient:'合成經辦',batchId:batch.batchId}})
  if(changed)expect(requests[1]).toHaveProperty('booking.confirmUpdated',true)
  else expect(requests[1]).not.toHaveProperty('booking.confirmUpdated')
})
it('does not open a changed ticket when an assignment has since been made',async()=>{
  const {data,batch}=ticketData()
  data.deliveryChanged=[code]
  batch.rows[0][12]='已交辦'
  const {officeView}=await desk(data)
  officeView.mockResolvedValueOnce(batch)
  await click('機票')
  await click('核對異動資料')
  await screen.findByText(/未能確認訂票狀態/)
  expect(screen.queryByText('查看此人訂票資料')).toBeNull()
  expect(screen.queryByRole('button',{name:'確認開始訂票'})).toBeNull()
})
it.each(['duplicate','identity','version','expired','layout','status'])('discards a mismatched ticket without showing protected fields: %s',async reason=>{
  const {data,batch}=ticketData()
  if(reason==='duplicate')batch.rows[1][0]=code
  if(reason==='identity')batch.rows[0][10]='異動手機'
  if(reason==='version')batch.eventVersion=crypto.randomUUID()
  if(reason==='expired')batch.until=new Date(Date.now()-100).toISOString()
  if(reason==='layout')batch.headers[7]='未知欄位'
  if(reason==='status')batch.rows[0][12]='已交辦'
  const {officeView}=await desk(data)
  officeView.mockResolvedValueOnce(batch)
  await click('機票')
  await click('開始訂票')
  await screen.findByText(/未能確認訂票狀態，請查詢工作名單/)
  expect(screen.queryByText('查看此人訂票資料')).toBeNull()
  expect(screen.queryByText(/合成護照/)).toBeNull()
  expect(screen.queryByLabelText('承辦人')).toBeNull()
})

it.each([false,true])('binds contact to one version and reconciles the returned roster, stale=%s',async stale=>{
  const data=roster([person(code,'從海外飛行（請洽辦公室）','不適用')])
  const version=crypto.randomUUID()
  data.officeCases={[code]:{kind:'contact',version}}
  const {officeView,challenge}=await desk(data)
  expect(await screen.findByText('海外')).toBeVisible()
  await openPerson()
  const detail=await screen.findByRole('dialog')
  expect(within(detail).getByText('海外')).toBeVisible()
  expect(within(detail).queryByText(/請洽辦公室/)).toBeNull()
  expect(screen.queryByLabelText('本次結果')).toBeNull()
  officeView.mockResolvedValueOnce({...data,officeCases:{[code]:{kind:'contact',version:stale?version:crypto.randomUUID(),outcome:'independent',recordedAt:new Date().toISOString()}}})
  await click('確認自行安排')
  await screen.findByText(stale?/無法確認儲存結果/:/已儲存本次結果/)
  expect(officeView).toHaveBeenCalledTimes(2)
  expect(challenge).toHaveBeenCalledTimes(2)
  expect(officeView.mock.calls[1][0]).toMatchObject({view:'roster',followUp:{code,version,outcome:'independent'}})
  expect(officeView.mock.calls[1][0]).not.toHaveProperty('booking')
  expect(screen.queryByText('待聯絡')).toBeNull()
  if (!stale) expect(screen.getByText('已確認自行安排')).toBeVisible()
})

it('matches an exact current group across pages and keeps a pending target separate',async()=>{
  const groupId='f1234567-1000-4000-8000-000000000000'
  const other='f1234567-2000-4000-8000-000000000000'
  const data=roster(Array.from({length:21},(_,i)=>person('A'+String(i).padStart(7,'0')+'-01')))
  data.stays=Object.fromEntries(data.rows.map(([id],i)=>[id,{entryId:crypto.randomUUID(),choice:'friends',groupId:i===0||i===20?groupId:other,
    ...(i===1?{pending:{choice:'friends',groupId}}:{})}]))
  render(<AnnualOffice table={data} globalAdmin={false} documents={false} verify={apply=>apply()} original={vi.fn()} hide={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()}/>)
  await click('住宿')
  await click('F1234567-1')
  expect(screen.getByText('A0000020-01')).toBeVisible()
  expect(screen.queryByText('A0000001-01')).toBeNull()
  expect(screen.getAllByText('合成同名')).toHaveLength(2)
  expect(document.body.textContent?.toLowerCase()).not.toContain(groupId)
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'A0000020-01'}})
  expect(screen.getByText(/整組 2 人，本次符合 1 人/)).toBeVisible()
})

it('shows selected night eligibility for an entire group even when searching for just one person',async()=>{
  const data=roster([person(code),person('AAAAAAAA-02')])
  data.rows[1][2]='取消待審'
  const groupId=crypto.randomUUID()
  const rooms=vi.fn().mockResolvedValue({revision:crypto.randomUUID(),locked:false,night:'2027-05-18',rooms:[],
    people:data.rows.map(([id],i)=>({groupId,code:id,source:'member',vacancy:false,eligible:i===0,reason:i?'cancellation':undefined}))})
  render(<AnnualRooms event={event} api={{rooms} as unknown as WindowProps['api']} table={data} reload={vi.fn()}/>)
  fireEvent.change(screen.getByLabelText(/住宿日期/),{target:{value:'2027-05-18'}})
  await click('查詢房況')
  fireEvent.change(await screen.findByLabelText('搜尋姓名、編號、房號或組別'),{target:{value:code}})
  fireEvent.change(screen.getByLabelText('同住人員'),{target:{value:code}})
  expect(screen.getByText(/AAAAAAAA-02 · 取消待審/)).toBeVisible()
  expect(screen.queryByText('正式配房')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'清除搜尋'}))
  expect(screen.getByRole('searchbox')).toHaveFocus()
  expect(screen.getByLabelText(/住宿日期/)).toHaveValue('2027-05-18')
  expect(screen.getByLabelText('同住人員')).toHaveValue('')
  expect(rooms).toHaveBeenCalledTimes(1)
})

it('requires caregiver confirmation before allocating rooms and permits clearing the existing draft',async()=>{
  const data=roster([person(code),person('AAAAAAAA-02')]),night='2027-05-18',groupId=crypto.randomUUID()
  const codes=data.rows.map(([id])=>id)
  const plan={night,revision:crypto.randomUUID(),locked:false,
    rooms:[{name:'301',capacity:2,accessible:true,nearElevator:false,lowFloor:false}],
    people:codes.map((id,i)=>({code:id,source:'member',groupId,eligible:true,vacancy:false,draftRoom:'301',careReview:i===1}))}
  const cleared={...plan,revision:crypto.randomUUID(),people:plan.people.map(p=>({...p,draftRoom:''}))}
  const rooms=vi.fn().mockResolvedValueOnce(plan).mockResolvedValueOnce(cleared)
  render(<AnnualRooms event={event} api={{rooms} as unknown as WindowProps['api']} table={data} reload={vi.fn()}/>)
  fireEvent.change(screen.getByLabelText(/住宿日期/),{target:{value:night}})
  await click('查詢房況')
  fireEvent.change(await screen.findByLabelText('同住人員'),{target:{value:codes[0]}})
  expect(screen.getByText('請先確認照顧安排，再安排房間。')).toBeVisible()
  expect(screen.getByRole('button',{name:'正式配房'})).toBeDisabled()
  expect(screen.getByRole('button',{name:'儲存暫配'})).toBeDisabled()
  await click('清除暫配')
  await screen.findByText(/已清除暫配/)
  expect(rooms.mock.calls[1][0]).toMatchObject({action:'roomDraft',night,revision:plan.revision,name:'',codes})
})

it('counts reserved and draft beds, then saves all group members even after filtering',async()=>{
  const data=many(3),night='2027-05-18',groupId=crypto.randomUUID()
  const codes=data.rows.slice(0,2).map(([id])=>id)
  const plan={night,revision:crypto.randomUUID(),locked:false,
    rooms:['301','302','303'].map((name,i)=>({name,capacity:i===0?3:4,accessible:i!==1,nearElevator:false,lowFloor:false})),
    people:[...data.rows.map(([id],i)=>({code:id,source:'member',groupId:i<2?groupId:crypto.randomUUID(),eligible:true,vacancy:false,
      ...(i===2?{draftRoom:'301'}:{})})),{code:'reserved',source:'vacancy',groupId:crypto.randomUUID(),eligible:false,vacancy:true,room:'301'}]}
  const rooms=vi.fn().mockResolvedValueOnce(plan).mockResolvedValueOnce({...plan,revision:crypto.randomUUID(),
    people:plan.people.map(p=>codes.includes(p.code)?{...p,draftRoom:'303'}:p)})
  render(<AnnualRooms event={event} api={{rooms} as unknown as WindowProps['api']} table={data} reload={vi.fn()}/>)
  const date=screen.getByLabelText(/住宿日期/)
  fireEvent.change(date,{target:{value:night}})
  await click('查詢房況')
  fireEvent.change(await screen.findByLabelText(/搜尋姓名/),{target:{value:codes[0]}})
  fireEvent.click(screen.getByRole('button',{name:/選取同住組/}))
  expect(screen.getByText('301 · 可用 1 床 / 3')).toBeVisible()
  expect(screen.getByRole('option',{name:/301 · 可用 1 床/})).toBeDisabled()
  await click('選擇房間 302')
  fireEvent.click(screen.getByLabelText('需要無障礙房'))
  expect(screen.getByRole('option',{name:/302 ·/})).toBeDisabled()
  expect(screen.getByText('正式配房').closest('button')).toBeDisabled()
  await click('選擇房間 303')
  await click('儲存暫配')
  await screen.findByText(/已儲存暫配/)
  expect(rooms.mock.calls[1][0]).toMatchObject({action:'roomDraft',night,revision:plan.revision,name:'303',codes,requiresAccessible:true})
  fireEvent.change(date,{target:{value:'2027-05-19'}})
  expect(screen.queryByLabelText('同住人員')).toBeNull()
  expect(screen.queryByText(/已儲存暫配/)).toBeNull()
})

it('rejects a mismatched night and recovers via a read only, locked lookup',async()=>{
  const night='2027-05-18',data=many(1)
  const plan={night,revision:crypto.randomUUID(),rooms:[],people:[],locked:true}
  const rooms=vi.fn().mockResolvedValueOnce({...plan,night:'2027-05-19'}).mockResolvedValueOnce(plan)
  render(<AnnualRooms event={event} api={{rooms} as unknown as WindowProps['api']} table={data} reload={vi.fn()}/>)
  fireEvent.change(screen.getByLabelText(/住宿日期/),{target:{value:night}})
  await click('查詢房況')
  await screen.findByRole('alert')
  await click('查詢房況')
  await screen.findByText(/如需調整，請全域管理員/)
  expect(screen.queryByText('新增房間')).toBeNull()
  expect(rooms.mock.calls.map(([q])=>[q.action,q.night])).toEqual([['rooms',night],['rooms',night]])
})

function entryId(code:string){
  return code.split('-')[0].toLowerCase()+'-0000-4000-8000-000000000001'
}
it('keeps namesakes, original entry companions and room intentions separate after a combined lookup',()=>{
  const other='BBBBBBBB-01',second='AAAAAAAA-02',groupId=crypto.randomUUID()
  const data=roster([person(code),person(second,undefined,'待補件'),person(other)])
  data.stays={
    [code]:{entryId:entryId(code),choice:'office',room:'05/18 · 301'},
    [second]:{entryId:entryId(code),choice:'friends',groupId},
    [other]:{entryId:entryId(other),choice:'friends',groupId}
  }
  data.participantRefs=Object.fromEntries(data.rows.map(([id])=>[id,{entryId:entryId(id),subjectId:crypto.randomUUID()}]))
  const original=vi.fn()
  render(<AnnualOffice table={data} original={original} verify={apply=>apply()} documents={false} globalAdmin={false} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:' 合成同名　aaaaaaaa-０２ '}})
  fireEvent.click(screen.getByRole('button',{name:/同名 · 請核對編號/}))
  const sheet=within(screen.getByRole('dialog'))
  expect(sheet.getByText('可查看的同筆成員')).toBeVisible()
  expect(sheet.getByText(/合成同名 · AAAAAAAA-01/)).toBeVisible()
  expect(sheet.queryByText(/BBBBBBBB-01|05\/18 · 301/)).toBeNull()
  expect(sheet.getByText('尚無配房紀錄')).toBeVisible()
  expect(sheet.getByText(/待辦 · 待補護照資料/)).toBeVisible()
  expect(sheet.queryByRole('button',{name:'核對護照'})).toBeNull()
  expect(sheet.queryByRole('button',{name:/查看整筆報名|審核/})).toBeNull()
  fireEvent.click(sheet.getByRole('button',{name:'合成同名 · AAAAAAAA-01'}))
  expect(sheet.getByText(/05\/18 · 301/)).toBeVisible()
  fireEvent.click(sheet.getByRole('button',{name:'合成同名 · AAAAAAAA-02'}))
  expect(sheet.getByText('尚無配房紀錄')).toBeVisible()
  fireEvent.click(sheet.getByRole('button',{name:'關閉'}))
  expect(screen.getByRole('searchbox')).toHaveValue(' 合成同名　aaaaaaaa-０２ ')
  expect(original).not.toHaveBeenCalled()
})

it('uses current review tasks, not historical answers, for restricted document access',()=>{
  const data=roster([person(code,undefined,'已出票')])
  data.documentTasks={[code]:['review']}
  data.rows[0][12]='待補件'
  render(<AnnualOffice table={data} original={vi.fn()} verify={apply=>apply()} documents={false} globalAdmin={false} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  fireEvent.click(screen.getByText('合成同名'))
  const sheet=within(screen.getByRole('dialog'))
  expect(sheet.getByText('請其他有權同工核對')).toBeVisible()
  expect(sheet.queryByText(/請本人補齊|請用「核對護照」/)).toBeNull()
  expect(sheet.queryByRole('button',{name:'核對護照'})).toBeNull()
})

function many(count:number){
  const data=roster(Array.from({length:count},(_,i)=>person(String(i+1).padStart(8,'0')+'-01')))
  data.participantRefs=Object.fromEntries(data.rows.map(([id])=>[id,{entryId:entryId(id),subjectId:crypto.randomUUID()}]))
  data.stays=Object.fromEntries(data.rows.map(([id])=>[id,{entryId:entryId(id),choice:'office'}]))
  return data
}

it('jumps directly from the first to the last roster page and back',async()=>{
  const data=many(41)
  await desk(data)
  const pages=await screen.findByRole('combobox',{name:'跳至頁碼'})
  fireEvent.change(pages,{target:{value:'3'}})
  expect(await screen.findByText(data.rows[40][0])).toBeVisible()
  expect(screen.getByRole('button',{name:'下一頁'})).toBeDisabled()
  fireEvent.change(screen.getByRole('combobox',{name:'跳至頁碼'}),{target:{value:'1'}})
  expect(await screen.findByText(data.rows[0][0])).toBeVisible()
})

it('returns to the selected person on page two and gives pending changes priority over ticket lookup',async()=>{
  const data=many(21)
  for(const row of data.rows)row[2]='取消待審'
  const subject=data.rows[20][0]
  const {original}=await desk(data)
  original.mockResolvedValueOnce({total:1,rows:[{entryId:entryId(subject),entryVersion:crypto.randomUUID(),
    state:'cancel_pending',mode:'live',name:'測試報名者'}]})
  await filterRoster('待審核異動')
  const query=screen.getByRole('searchbox')
  fireEvent.change(query,{target:{value:'合成同名'}})
  await screen.findByText(data.rows[0][0])
  fireEvent.click(await screen.findByRole('button',{name:/下一頁/}))
  await screen.findByText(subject)
  await openReview(subject)
  await screen.findByRole('button',{name:'核准整單取消'})
  expect(screen.queryByText(/測試報名者/)).toBeNull()
  await click('返回個人資料')
  await click('關閉')
  await waitFor(()=>expect(screen.getByText(subject).closest('button')).toHaveFocus())
  await click('篩選與排序')
  expect(screen.getByRole('button',{name:/篩選報名與待辦/})).toHaveTextContent('待審核異動')
  expect(screen.getByRole('searchbox')).toHaveValue('合成同名')
  expect(original).toHaveBeenCalledTimes(1)
})

it('continues with the next matching contact after a completed call without opening them',async()=>{
  const data=many(22)
  const updatedCode=data.rows[20][0]
  const next=data.rows[21][0]
  for(const row of data.rows)row.splice(3,2,'從海外飛行（請洽辦公室）','不適用')
  data.officeCases=Object.fromEntries(data.rows.map(([id])=>[id,{kind:'contact',version:crypto.randomUUID()}]))
  const {officeView}=await desk(data)
  await filterRoster('待聯絡')
  fireEvent.click(await screen.findByRole('button',{name:/下一頁/}))
  await screen.findByText(updatedCode)
  await openPerson(updatedCode)
  await screen.findByRole('dialog')
  expect(screen.queryByLabelText('本次結果')).toBeNull()
  officeView.mockResolvedValueOnce({...data,officeCases:{...data.officeCases,[updatedCode]:{kind:'contact',version:crypto.randomUUID(),
    outcome:'independent',recordedAt:new Date().toISOString()}}})
  await click('確認自行安排')
  await waitFor(()=>expect(screen.getByText(next).closest('button')).toHaveFocus())
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByText(updatedCode)).toBeNull()
  expect(officeView).toHaveBeenCalledTimes(2)
})

it.each(['same','revoked','unknown'])('consumes the fee target once after checking authority and the exact code (%s)',async mode=>{
  const data=many(22)
  data.rows[21][2]='已取消'
  data.rows[21][4]='不適用'
  const current=data.rows[21][0]
  const consume=vi.fn()
  const target={...event,authorityId:mode==='revoked'?crypto.randomUUID():event.authorityId!,tab:'名單' as const,
    code:mode==='unknown'?'00000099-01':current,consume}
  const live={...event,phase:'open',closesAt:event.endsAt} as AnnualEvent
  const challenge=vi.fn(async()=>crypto.randomUUID())
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge}}} as unknown as ReturnType<typeof useAuth>)
  const api={officeView:vi.fn().mockResolvedValue(data),desk:vi.fn().mockResolvedValue({rows:[],total:22}),
    query:vi.fn().mockResolvedValue({rows:[live]})} as unknown as WindowProps['api']
  render(<FeeReturn.Provider value={target}><WindowDesk event={live} api={api} annualFees
    grants={{...registrationGrants([]),logistics:true,documents:true}} back={vi.fn()}/></FeeReturn.Provider>)
  await screen.findByRole('navigation',{name:'報名作業'})
  expect(consume).toHaveBeenCalledTimes(1)
  if(mode==='same')expect(screen.getByText(current).closest('button')).toHaveFocus()
  else expect(screen.queryByText(current)).toBeNull()
  if(mode==='unknown')expect(screen.getByRole('alert')).toHaveTextContent(/狀態或權限已變更/)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(challenge).toHaveBeenCalledTimes(1)
})

it.each(['match','subject','duplicate','absent','entry'])('opens the inspected original only for the same live participant (%s)',async mode=>{
  const first='AAAAAAAA-01',second='AAAAAAAA-02'
  const target={entryId:entryId(second),subjectId:crypto.randomUUID(),snapshotId:crypto.randomUUID()}
  const data=roster([person(first,undefined,'已核對'),person(second,undefined,'資料已齊，待同工核對')])
  data.stays={[first]:{choice:'family',entryId:target.entryId},[second]:{choice:'family',entryId:target.entryId}}
  const review={...data,view:'missing',headers:headers.slice(0,7),stays:undefined,targets:{[second]:target},
    rows:[[second,'合成同名','-','-','無','已補件','待同工核對']]}
  const firstSubject=crypto.randomUUID()
  const latest={...data,participantRefs:{[first]:{entryId:target.entryId,subjectId:firstSubject},[second]:target},rows:data.rows.map(row=>[...row])}
  latest.rows[0][1]='同單家屬'
  if(mode==='entry')latest.stays={...data.stays,[second]:{choice:'family',entryId:'aaaaaaaa-0000-4000-8000-000000000007'}}
  const {original,officeView,officeCheck,challenge}=await desk(data)
  officeView.mockResolvedValueOnce(review).mockResolvedValueOnce(latest).mockResolvedValueOnce(review)
  officeCheck.mockImplementation(async b=>({Event:event.eventId,Version:event.eventVersion,Proof:b.proofId,
    Entry:target.entryId,Subject:target.subjectId,Snapshot:target.snapshotId,Checked:false,Until:data.until,
    Document:{Name:'合成同名',Birthday:'1991-02-03',Gender:'測試',Revision:target.snapshotId,
      Passport:{PassportName:'SUKARNO',Family:'',Given:'',Number:'只供檢視',Expiry:'2032-01-02',IssuingCountry:'MYS',Nationality:'TW'}}}))
  let resolve!:(row:unknown)=>void
  original.mockImplementationOnce(()=>new Promise(done=>{resolve=done}))
  await openPerson(second)
  const personSheet=screen.getByRole('dialog')
  await click('核對護照')
  await waitFor(()=>expect(personSheet).not.toBeInTheDocument())
  await click('核對護照')
  await screen.findByText(/只供檢視/)
  expect(screen.getByText('SUKARNO')).toBeVisible()
  expect(screen.getByText('國籍 中華民國 核發國 馬來西亞')).toBeVisible()
  await click('核對報名資料')
  if(mode==='entry'){
    await screen.findByText(/無法核對報名資料/)
    expect(original).not.toHaveBeenCalled()
    return
  }
  await screen.findByText('讀取報名資料中…')
  expect(screen.queryByText(/只供檢視|同單家屬/)).toBeNull()
  await waitFor(()=>expect(original).toHaveBeenCalledTimes(1))
  expect(screen.queryByText(/只供檢視|同單家屬/)).toBeNull()
  expect(original.mock.calls[0][0]).toMatchObject({eventId:event.eventId,entryId:target.entryId,mode:'live'})
  resolve({total:1,rows:[{entryId:target.entryId,entryVersion:crypto.randomUUID(),name:'合成報名人',mode:'live',state:'confirmed',
    participants:mode==='absent'?undefined:[
      {position:1,state:'active',revision:crypto.randomUUID(),subjectId:mode==='duplicate'?target.subjectId:firstSubject},
      {position:2,state:'active',revision:crypto.randomUUID(),subjectId:mode==='subject'?crypto.randomUUID():target.subjectId}]}]})
  if(mode==='match'){
    await screen.findByText('同單家屬')
    await waitFor(()=>expect(document.activeElement).toHaveClass('annual-current-person'))
    expect(document.activeElement).toHaveTextContent(second)
    await click('返回名冊')
    await waitFor(()=>expect(screen.getByRole('button',{name:'核對護照'})).toHaveFocus())
    expect(officeView).toHaveBeenCalledTimes(4)
    expect(challenge).toHaveBeenCalledTimes(5)
  }else{
    await screen.findByText(/無法核對報名資料/)
    expect(screen.queryByText(/同單家屬|合成報名人/)).toBeNull()
  }
  expect(officeCheck).toHaveBeenCalledTimes(1)
  expect(screen.queryByText(/只供檢視/)).toBeNull()
})

it.each(['next','locked','read-lost','write-lost','stale','moved'])('stays on the selected night without replaying a room assignment (%s)',async mode=>{
  const data=many(2)
  const {rooms,officeView}=await desk(data)
  const night='2027-05-18'
  const [first,second]=data.rows.map(r=>r[0])
  const initial={night,revision:crypto.randomUUID(),locked:false,
    rooms:['301','302'].map(name=>({name,capacity:1,accessible:true,nearElevator:false,lowFloor:true})),
    people:data.rows.map(([id])=>({code:id,source:'member',groupId:entryId(id),eligible:true,vacancy:false}))}
  const assigned={...initial,revision:crypto.randomUUID(),people:[{...initial.people[0],room:'301'},initial.people[1]]}
  const latest={...assigned,revision:crypto.randomUUID(),locked:mode==='locked'}
  const finished={...latest,revision:crypto.randomUUID(),people:[assigned.people[0],{...initial.people[1],room:'302'}]}
  rooms.mockResolvedValueOnce(initial)
  if(mode==='write-lost')rooms.mockRejectedValueOnce(Error())
  else rooms.mockResolvedValueOnce(assigned)
  if(mode==='read-lost')rooms.mockRejectedValueOnce(Error())
  else if(mode==='stale')rooms.mockResolvedValueOnce(initial)
  else if(mode==='moved')rooms.mockResolvedValueOnce({...latest,people:[{...initial.people[0],room:'302'},initial.people[1]]})
  else rooms.mockResolvedValueOnce(latest)
  rooms.mockResolvedValueOnce(finished).mockResolvedValueOnce(finished)
  officeView.mockResolvedValueOnce(data)
  await click('住宿')
  await click('安排房間')
  const date=await screen.findByLabelText(/住宿日期/)
  fireEvent.change(date,{target:{value:night}})
  await click('查詢房況')
  fireEvent.change(await screen.findByLabelText('同住人員'),{target:{value:first}})
  fireEvent.change(screen.getByLabelText(/房間（共/),{target:{value:'301'}})
  await click('正式配房')
  await click('確認正式配房')
  if(mode==='next'){
    const next=await screen.findByRole('button',{name:/待配房.*00000002-01/})
    expect(rooms.mock.calls.map(([req])=>req.action)).toEqual(['rooms','roomPublish','rooms'])
    expect(screen.getByLabelText('同住人員')).toHaveValue('')
    fireEvent.click(next)
    expect(screen.getByLabelText(/房間（共/)).toHaveValue('')
    fireEvent.change(screen.getByLabelText(/房間（共/),{target:{value:'302'}})
    await click('正式配房')
    await click('確認正式配房')
    await waitFor(()=>expect(rooms).toHaveBeenCalledTimes(5))
    expect(rooms.mock.calls[3][0]).toMatchObject({action:'roomPublish',codes:[second],night,revision:latest.revision,name:'302'})
  }else if(mode==='locked'){
    await screen.findByText(/如需調整，請全域管理員/)
    expect(screen.queryByLabelText('同住人員')).toBeNull()
  }else{
    await screen.findByText(/無法確認最新房況/)
    expect(screen.queryByLabelText('同住人員')).toBeNull()
    expect(rooms.mock.calls.filter(([req])=>req.action==='roomPublish')).toHaveLength(1)
    expect(!!screen.queryByText(/已儲存 · 正式配房/)).toBe(mode!=='write-lost')
  }
  expect(date).toHaveValue(night)
  expect(officeView).toHaveBeenCalledTimes(1)
  await click('關閉')
  await waitFor(()=>expect(officeView).toHaveBeenCalledTimes(2))
  expect(await screen.findByRole('button',{name:'安排房間'})).toBeVisible()
})

it('distinguishes namesakes and only hands off the approved cancellation after refreshing',async()=>{
  const data=roster([person(code),person('AAAAAAAA-02'),person('AAAAAAAA-03')])
  const id=entryId(code)
  data.participantRefs=Object.fromEntries(data.rows.map(([key])=>[key,{entryId:id,subjectId:crypto.randomUUID()}]))
  data.stays=Object.fromEntries(data.rows.map(([key])=>[key,{entryId:id,choice:'office'}]))
  data.rows.forEach((r,i)=>{r[2]=i===2?'已取消':'取消待審'})
  const {original,decide,officeView}=await desk(data,false)
  original.mockResolvedValue({total:1,rows:[{entryId:id,entryVersion:crypto.randomUUID(),mode:'live',state:'cancel_pending',name:'合成申請人',
    participants:data.rows.map((_,i)=>({position:i+1,state:i===2?'canceled':'active',subjectId:data.participantRefs![data.rows[i][0]].subjectId}))}]})
  await filterRoster('待審核異動')
  await openReview(data.rows[0][0])
  await click('拒絕整單取消')
  expect(screen.getByText(/仍保留原報名/)).toBeVisible()
  await click('取消')
  await click('核准整單取消')
  expect(screen.getByText(/確定核准整單取消申請/)).toHaveTextContent('合成同名（AAAAAAAA-01）、合成同名（AAAAAAAA-02），共 2 人')
  decide.mockResolvedValue({mode:'live',entryId:id,state:'canceled'})
  officeView.mockResolvedValue({...data,rows:data.rows.map(r=>[r[0],r[1],'已取消',...r.slice(3)])})
  await click('確認核准整單取消')
  expect(await screen.findByText(/已取消報名：AAAAAAAA-01、AAAAAAAA-02/)).toHaveTextContent('請通知票務及財務同工核對')
  expect(decide).toHaveBeenCalledTimes(1)
})

it.each(['拒絕','核准','重查失敗'])('checks the individual result against the refreshed roster (%s)',async mode=>{
  const data=roster()
  data.participantRefs={[code]:{entryId:entryId(code),subjectId:crypto.randomUUID()}}
  data.stays={[code]:{entryId:entryId(code),choice:'office'}}
  data.rows[0][2]='取消待審'
  const {original,decide,officeView}=await desk(data)
  const entry={entryId:entryId(code),entryVersion:crypto.randomUUID(),mode:'live',state:'confirmed',name:'合成申請人'}
  const participant={position:1,state:'cancel_pending',subjectId:data.participantRefs[code].subjectId,revision:crypto.randomUUID()}
  original.mockResolvedValue({total:1,rows:[{...entry,participants:[participant]}]})
  await filterRoster('待審核異動')
  await openReview(data.rows[0][0])
  const action=mode==='拒絕'?'拒絕':'核准'
  await click(action+'取消報名')
  decide.mockResolvedValue(entry)
  if(mode==='重查失敗') officeView.mockRejectedValue(new Error())
  else officeView.mockResolvedValue({...data,rows:[[code,'合成同名',mode==='拒絕'?'已核准':'已取消',...data.rows[0].slice(3)]]})
  await click('確認'+action+'取消報名')
  expect(await screen.findByText(mode==='拒絕'?/已更新報名資料/:mode==='核准'?/已取消報名：AAAAAAAA-01/:/名冊更新失敗/)).toBeVisible()
  if(mode!=='核准') expect(screen.queryByText(/已取消報名：/)).toBeNull()
  expect(decide).toHaveBeenCalledTimes(1)
})

it('aborts a live original read and ignores a late result after leaving the application',async()=>{
  let resolve!:(value:unknown)=>void
  const pending=new Promise(done=>{resolve=done})
  const read=vi.fn((_body:unknown,_signal:AbortSignal)=>pending)
  const failed=vi.fn(),done=vi.fn()
  const {unmount}=render(<WindowApplication api={{desk:read} as unknown as WindowProps['api']}
    binding={{authorityId:event.authorityId!}} table={roster()} entryId={entryId(code)}
    close={vi.fn()} done={done} failed={failed}/>)
  expect(read).toHaveBeenCalledTimes(1)
  const signal=read.mock.calls[0][1]
  expect(signal.aborted).toBe(false)
  unmount()
  expect(signal.aborted).toBe(true)
  await act(async()=>{resolve({total:0,rows:[]});await pending})
  expect(failed).not.toHaveBeenCalled()
  expect(done).not.toHaveBeenCalled()
})

it('clears the single home filter when returning to the entire roster',async()=>{
  const data=roster()
  data.affiliations={[code]:[{family:'測試家族',home:'測試家園'}]}
  await desk(data)
  await click('機票')
  await screen.findByText('下一步')
  expect(screen.queryByRole('button',{name:/家族/})).toBeNull()
  await userEvent.click(screen.getByRole('button',{name:/家園/}))
  await userEvent.click(await screen.findByRole('option',{name:'測試家園'}))
  fireEvent.change(screen.getByLabelText('搜尋姓名、編號、購票方式、房號或組別'),{target:{value:'找不到'}})
  await click('查全場名單')
  await click('篩選與排序')
  expect(screen.queryByRole('button',{name:/全部家族/})).toBeNull()
  expect(screen.getByRole('button',{name:/全部家園/})).toBeVisible()
  expect(await screen.findByText('合成同名')).toBeVisible()
})

it('requires the office to check all original entries before approving a reapplication',async()=>{
  const data=roster()
  data.participantRefs={[code]:{entryId:entryId(code),subjectId:crypto.randomUUID()}}
  data.stays={[code]:{entryId:entryId(code),choice:'office'}}
  data.rows[0][2]='重新報名待審'
  const {original,decide}=await desk(data)
  const entry={entryId:entryId(code),entryVersion:crypto.randomUUID(),mode:'live',state:'confirmed',name:'合成申請人'}
  const participant={position:1,state:'reapply_pending',subjectId:data.participantRefs[code].subjectId,revision:crypto.randomUUID()}
  original.mockResolvedValue({total:1,rows:[{...entry,participants:[participant]}]})
  await filterRoster('待審核異動')
  await openReview(data.rows[0][0])
  await click('核准重新報名')
  const confirm=screen.getByRole('button',{name:'確認核准重新報名'})
  expect(confirm).toBeDisabled()
  expect(decide).not.toHaveBeenCalled()
  fireEvent.click(screen.getByLabelText(/已核對本場所有報名資料/))
  expect(confirm).toBeEnabled()
  decide.mockResolvedValue(entry)
  fireEvent.click(confirm)
  await waitFor(()=>expect(decide).toHaveBeenCalledTimes(1))
})

it.each(['valid','mononym','punctuation','name conflict','missing name','blank name','unreadable','identity','token','no flight','assigned','extra details','changed flight'])('binds the changed passenger review to the ticket desk and original batch: %s',async scenario=>{
  const {data,batch}=ticketData()
  data.deliveryChanged=[code]
  const {officeView}=await desk(data,true,true)
  const ticketRevision=crypto.randomUUID(),flightRevision=crypto.randomUUID(),recheckToken=crypto.randomUUID(),batchId=crypto.randomUUID()
  const flightGroup={name:'合成航班組',id:crypto.randomUUID(),version:crypto.randomUUID(),flight:{outFlight:'TEST-01',backFlight:'TEST-02',outDate:'2027-03-01'}}
  const fullName=scenario==='mononym'?'SUKARNO':scenario==='punctuation'?"O'NEIL, YI-EN":scenario==='unreadable'?'\u200b':'合成姓 合成名'
  const englishName=scenario==='name conflict'?'OTHER NAME':scenario==='missing name'?undefined:scenario==='blank name'?' ':fullName
  if(['mononym','punctuation','unreadable','name conflict'].includes(scenario))batch.rows[0].splice(2,2,fullName)
  const passenger={code,name:'合成同名',englishName,state:'blocked',changed:true,canRecheck:true,flightGroup}
  if(scenario==='identity')batch.rows[0][10]='合成異動'
  const review={...event,purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001',until:data.until,batchId,ticketRevision,flightRevision,
    recheckToken:scenario==='token'?undefined:recheckToken,
    rows:[{...passenger,flightGroup:scenario==='no flight'?undefined:flightGroup,state:scenario==='assigned'?'assigned':'blocked'}],
    details:scenario==='extra details'?batch.rows:[batch.rows[0]]}
  const requests:unknown[]=[]
  const client=createRegistrationWindowsClient({
    baseUrl:location.origin,getAccessToken:async()=>'synthetic',refreshAfterUnauthorized:async()=>null,
    async fetcher(input){
      requests.push(await (input as Request).json())
      if(requests.length===1)return Response.json(review)
      if(scenario==='changed flight')return Response.json({code:'conflict'},{status:409})
      return Response.json({...event,until:data.until,rows:[{...passenger,state:'issued',mine:true}]})
    }
  }).admin
  officeView.mockResolvedValueOnce({...event,until:data.until,rows:[passenger],purchases:[],batchId,ticketRevision,flightRevision,flightGroups:[flightGroup]})
  officeView.mockImplementation(client.officeView)
  await openPerson()
  expect(screen.queryByRole('button',{name:'核對異動資料'})).toBeNull()
  await click('關閉')
  await click('機票')
  await click('查看紀錄')
  await click('核對異動資料')
  await waitFor(()=>expect(requests).toHaveLength(1))
  expect(requests[0]).toMatchObject({view:'tickets',ticketDesk:{action:'recheck',codes:[code],flightAware:true}})
  expect(requests[0]).not.toHaveProperty('booking')
  if(!['valid','mononym','punctuation','changed flight'].includes(scenario)){
    await screen.findByText(/查詢失敗/)
    expect(screen.queryByText('合成護照甲')).toBeNull()
    expect(screen.queryAllByRole('button',{name:/複製|登記購票|儲存購票/})).toHaveLength(0)
    expect(screen.queryByRole('checkbox',{name:/已停用舊檔/})).toBeNull()
    expect(requests).toHaveLength(1)
    return
  }
  const confirm=await screen.findByRole('button',{name:'登記購票'})
  expect(confirm).toBeDisabled()
  expect(screen.getByText('合成護照甲')).toBeVisible()
  expect(screen.getByText(/TEST-01.*TEST-02/)).toBeVisible()
  fireEvent.click(screen.getByRole('checkbox',{name:/已停用舊檔/}))
  fireEvent.click(confirm)
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'100'}})
  expect(requests).toHaveLength(1)
  await click('儲存購票紀錄')
  await screen.findByText(scenario==='changed flight'?/未能登記。請核對航段、金額和付款人/:'已登記購票')
  expect(screen.queryByText('合成護照甲')).toBeNull()
  expect(requests).toHaveLength(2)
  expect(requests[1]).toMatchObject({ticketDesk:{action:'charge',completeBooking:true,confirmUpdated:true,codes:[code],batchId,ticketRevision,flightRevision,recheckToken,flightAware:true,operationId:expect.any(String)}})
})

it('verifies a changed historical order directly without scheduling or voiding',async()=>{
  const data=roster()
  const version=crypto.randomUUID()
  data.officeCases={[code]:{kind:'order',version}}
  const {officeView}=await desk(data,true,true)
  await openPerson()
  expect(screen.queryByLabelText('本次結果')).toBeNull()
  expect(screen.queryByText('確認原訂票作業已解除')).toBeNull()
  expect(screen.queryByText('開始訂票')).toBeNull()
  fireEvent.click(screen.getByRole('checkbox'))
  officeView.mockResolvedValueOnce({...data,officeCases:{},rows:[person(code,undefined,'已出票，需追蹤')]})
  await click('確認核實已購票')
  await screen.findByText(/已核實購票/)
  expect(officeView.mock.calls[1][0].followUp).toEqual({code,version,outcome:'verifiedIssued',confirmed:true})
})

it.each(['normal','open','resolved'])('only resolves an outstanding issued change (%s)',async state=>{
  const data=roster([person(code,undefined,state==='normal'?'已出票':'已出票，需追蹤')])
  const ids={bookingId:crypto.randomUUID(),trackingVersion:crypto.randomUUID(),revision:crypto.randomUUID()}
  data.tracking={[code]:{...ids,recipient:'舊承辦姓名',outcome:state==='resolved'?'resolved':'office',followAt:event.endsAt}}
  const {agent,officeView}=await desk(data,true,true)
  expect(screen.getByText('已購票')).toBeVisible()
  fireEvent.click(screen.getByText('合成同名'))
  await screen.findByRole('dialog')
  expect(screen.queryByText(/下次追蹤|已排追蹤|舊承辦姓名|等辦公室/)).toBeNull()
  if(state!=='open'){
    expect(screen.queryByText('確認已處理')).toBeNull()
    expect(screen.queryByText('待追蹤異動')).toBeNull()
    return
  }
  agent.mockResolvedValueOnce({revision:crypto.randomUUID()})
  officeView.mockResolvedValueOnce(data)
  await click('確認已處理')
  await waitFor(()=>expect(officeView).toHaveBeenCalledTimes(2))
  expect(agent.mock.calls[0][0]).toEqual({...ids,eventId:event.eventId,eventVersion:event.eventVersion,authorityId:event.authorityId,action:'track',outcome:'resolved'})
})

it('keeps cancellation review on the roster and provides reasons without extra ticket actions',async()=>{
  const data=roster([person(code,undefined,'已核對'),person('AAAAAAAA-02',undefined,'待補件'),
    person('AAAAAAAA-03',undefined,'已核對'),person('AAAAAAAA-04',undefined,'已交辦')])
  data.rows[0][2]='取消待審'
  data.participantRefs={[code]:{entryId:entryId(code),subjectId:crypto.randomUUID()}}
  data.stays={[code]:{entryId:entryId(code),choice:'office'}}
  data.deliveryChanged=['AAAAAAAA-03']
  const original=vi.fn()
  render(<AnnualOffice table={data} original={original} verify={apply=>apply()} documents globalAdmin
    resolve={vi.fn()} hide={vi.fn()} reviewRooms={vi.fn()}
    ticketDesk={()=><TicketRoster.Consumer>{value=><div>{value?.extras.map(row=>
      <div key={row.code} data-testid={row.code}>{row.blockedReason??'無名單限制'}</div>
    )}</div>}</TicketRoster.Consumer>}/>)
  expect(screen.getByText('取消待審')).toBeVisible()
  await click('機票')
  expect(screen.queryByRole('button',{name:'處理異動'})).toBeNull()
  expect(screen.getByTestId(code)).toHaveTextContent('取消待審')
  expect(screen.getByTestId('AAAAAAAA-02')).toHaveTextContent('待補護照資料')
  expect(screen.getByTestId('AAAAAAAA-03')).toHaveTextContent('無名單限制')
  expect(screen.getByTestId('AAAAAAAA-04')).toHaveTextContent('無名單限制')
  await click('總覽')
  await openReview()
  expect(original).toHaveBeenCalledWith(entryId(code),code)
})

it.each([undefined,' ','-','資料待確認'])('uses the receipt when the applicant is unavailable (%s)',name=>{
  const other='AAAAAAAA-02'
  const applicant=person(code)
  applicant[1]=name??''
  const table=roster(name===undefined?[person(other)]:[person(other),applicant])
  table.participantRefs=Object.fromEntries(table.rows.map(([key])=>[key,{entryId:entryId(code),subjectId:crypto.randomUUID()}]))
  table.stays=Object.fromEntries(table.rows.map(([key])=>[key,{entryId:entryId(code),choice:'office'}]))
  render(<WindowApplication api={{desk:()=>new Promise(()=>{})} as unknown as WindowProps['api']}
    binding={{authorityId:event.authorityId!}} table={table} entryId={entryId(code)}
    close={vi.fn()} done={vi.fn()} failed={vi.fn()}/>)
  expect(screen.getByRole('heading',{name:/AAAAAAAA · 報名明細/})).toBeVisible()
})

it('keeps separate roster and ticket searches while switching tabs within a valid session',async()=>{
  const data=roster()
  const {officeView}=await desk(data,true,true)
  officeView.mockResolvedValue({...event,until:data.until,rows:[{code,name:'合成同名',state:'ready'}],
    purchases:[],batchId:crypto.randomUUID(),ticketRevision:crypto.randomUUID(),flightRevision:crypto.randomUUID()})
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'合成'}})
  await screen.findByText(code)
  await click('機票')
  fireEvent.change(await screen.findByLabelText('搜尋機票'),{target:{value:code}})
  await screen.findByText(code)
  await click('總覽')
  await waitFor(()=>expect(screen.getByRole('searchbox')).toHaveValue('合成'))
  await click('機票')
  expect(await screen.findByLabelText('搜尋機票')).toHaveValue(code)
})

it('shares the person drawer across roster and tickets and preserves unsaved notes between sections',async()=>{
  const data=roster()
  const {officeView}=await desk(data,true,true)
  officeView.mockResolvedValue({...event,until:data.until,rows:[{code,name:'合成同名',state:'blocked'}],
    purchases:[],batchId:crypto.randomUUID(),ticketRevision:crypto.randomUUID(),flightRevision:crypto.randomUUID()})
  await openPerson()
  const drawer=screen.getByRole('dialog')
  const tab=(name:string)=>within(drawer).getByRole('button',{name})
  expect(tab('個人資料')).toHaveAttribute('aria-expanded','true')
  await userEvent.click(tab('同工備註'))
  fireEvent.change(await within(drawer).findByLabelText('備註內容'),{target:{value:'待確認'}})
  await userEvent.click(tab('訂票資料'))
  expect(await within(drawer).findByText('護照英文姓名')).toBeVisible()
  await userEvent.click(tab('同工備註'))
  const input=await within(drawer).findByLabelText('備註內容')
  expect(input).toHaveValue('待確認')
  fireEvent.change(input,{target:{value:''}})
  await click('關閉')
  await click('機票')
  await screen.findByLabelText("搜尋機票")
  await openPerson()
  expect(screen.getByRole('button',{name:'訂票資料'})).toHaveAttribute('aria-expanded','true')
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
})

it.each(['總覽','機票'])('does not reopen a cancelled purchase editor after switching sections from %s',async source=>{
  const data=roster([person(code,undefined,'已出票')])
  const {officeView}=await desk(data,true,true)
  const purchase={order:'O-0001',ref:'T-0001',payer:'office',amount:100,date:'2025-01-01',
    revision:crypto.randomUUID(),lines:[{code,amount:100,leg:'both'}]}
  const view={...event,until:data.until,rows:[{code,name:'合成同名',state:'issued',englishName:'TEST NAME',paid:true}],
    purchases:[purchase],batchId:crypto.randomUUID(),ticketRevision:crypto.randomUUID(),flightRevision:crypto.randomUUID()}
  officeView.mockImplementation(async ({ticketDesk})=>{
    if(ticketDesk.action==='detail')return {...view,details:[[code,'合成同名','TEST NAME','2000-01-01','男','TW','TESTDOC','TW','2030-01-01','','','已出票']]}
    return ticketDesk.action==='charges'?{...view,selectedPurchases:[purchase]}:view
  })
  if(source==='機票'){
    await click('機票')
    await screen.findByLabelText('搜尋機票')
  }
  await openPerson()
  if(source==='總覽')await click('訂票資料')
  await screen.findByRole('button',{name:'複製護照號碼'})
  await click('編輯紀錄')
  await screen.findByLabelText('電子機票編號')
  await click('取消')
  await click('訂票資料')
  await click('訂票資料')
  expect(await screen.findByRole('button',{name:'編輯紀錄'})).toBeVisible()
  expect(screen.queryByLabelText('電子機票編號')).toBeNull()
})

it('keeps the same profile fields for a participant without contact data',async()=>{
  const data=roster([person(code),person('AAAAAAAA-02')])
  data.rows[0][8]='first@example.invalid'
  await desk(data)
  await openPerson()
  const fields=()=>Array.from(screen.getByRole('dialog').querySelectorAll('dl:first-of-type dt'),el=>el.textContent)
  const labels=fields()
  expect(labels).toContain(headers[8])
  expect(screen.getByText('first@example.invalid')).toBeVisible()
  await click('關閉')
  await openPerson('AAAAAAAA-02')
  expect(fields()).toEqual(labels)
  expect(screen.getByText(headers[8]).nextElementSibling).toHaveTextContent('—')
  expect(screen.queryByText('一起報名')).toBeNull()
})

it.each([true,false])('opens the scoped passport roster from the annual list and uses the later group deadline (global=%s)',async globalAdmin=>{
  const assignmentId=globalAdmin?undefined:crypto.randomUUID()
  const active={...event,globalAdmin,eventAdmin:!globalAdmin,assignmentId,passportUntil:'2090-04-02T16:00:00Z',stayChangeUntil:'2090-03-31T16:00:00Z'}
  const overseas=vi.fn().mockResolvedValue([])
  const challenge=vi.fn(async()=>crypto.randomUUID())
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge},overseas},profile:{permissions:['operations:registrations:overseas-links']}} as unknown as ReturnType<typeof useAuth>)
  const api={officeView:vi.fn().mockResolvedValue(roster()),query:vi.fn().mockResolvedValue({rows:[active]})} as unknown as WindowProps['api']
  render(<WindowOfficeTables api={api} grants={{...registrationGrants([]),logistics:true,documents:true}}
    binding={{authorityId:event.authorityId!,assignmentId}} event={active} eventId={event.eventId}
    eventVersion={event.eventVersion} onDecided={vi.fn()} onRevoked={vi.fn()} reviewRooms={vi.fn()} fallback={null} openRoster modern/>)
  await waitFor(()=>expect(overseas).toHaveBeenCalledTimes(1))
  expect(screen.queryByText('全員護照')).toBeNull()
  expect(overseas.mock.calls[0][0]).toEqual({Action:'passportList',Event:event.eventId,Version:event.eventVersion,Assignment:assignmentId})
  await click('海外連結')
  await click('建立連結')
  expect((screen.getByLabelText(/有效至/) as HTMLInputElement).value).toMatch(/^2090-04-03T00:00/)
})

it('renews passport summaries with the roster, cancels stale reads and offers the full server roster',async()=>{
  const visitor={Group:crypto.randomUUID(),Entry:crypto.randomUUID(),Subject:crypto.randomUUID(),
    Code:'G-01',Name:'Guest',EnglishName:'SAMPLE GUEST',GroupLabel:'Team',Revision:crypto.randomUUID(),
    PassportMode:'event',PassportUntil:'2090-01-01T00:00:00Z',Status:'provided',CanRead:true}
  const renewed={...visitor,Revision:crypto.randomUUID(),Extended:true,CanExtend:true}
  const overseas=vi.fn().mockResolvedValueOnce([visitor])
    .mockImplementationOnce(()=>new Promise(()=>{}))
    .mockResolvedValueOnce([renewed])
    .mockResolvedValueOnce({saved:true})
    .mockResolvedValueOnce([visitor])
    .mockImplementationOnce(()=>new Promise(()=>{}))
    .mockResolvedValueOnce([])
  const access={canViewOverseas:true,api:{overseas},event:event.eventId,version:event.eventVersion,endsAt:event.endsAt}
  const view=(table:OfficeTable)=><AnnualOffice table={table} documents globalAdmin verify={apply=>apply()} original={vi.fn()} resolve={vi.fn()}
    hide={vi.fn()} workbook={{download:vi.fn()}} reviewRooms={vi.fn()} passports={access}/>
  const {rerender}=render(view(roster([])))
  await screen.findByText('Guest')
  expect(screen.queryByText('SAMPLE GUEST')).toBeNull()
  expect(screen.getByRole('button',{name:'匯出名單'})).toBeVisible()
  await openPerson('G-01')
  const dialog=within(await screen.findByRole('dialog'))
  expect(dialog.queryByText('訂票資料')).toBeNull()
  expect(dialog.queryByText('同工備註')).toBeNull()
  await click('查看護照')
  rerender(view(roster()))
  expect(overseas.mock.calls[1][1].aborted).toBe(true)
  await openPerson('G-01')
  await click('恢復場次期限')
  await click('確認恢復')
  expect(overseas.mock.calls[3][0]).toMatchObject({Action:'passportRestore',Expected:renewed.Revision})
  await click('關閉')
  await click('匯出名單')
  expect(await screen.findByRole('button',{name:'下載 Excel'})).toBeVisible()
  expect(screen.queryByText(/不含海外團體|原有票務資料匯出/)).toBeNull()
  await click('關閉')
  rerender(view(roster()))
  expect(screen.queryByText('Guest')).toBeNull()
  expect(screen.queryByText('SAMPLE GUEST')).toBeNull()
  rerender(view(roster()))
  expect(overseas.mock.calls[5][1].aborted).toBe(true)
  await waitFor(()=>expect(screen.queryByText('讀取中…')).toBeNull())
  expect(screen.queryByText('Guest')).toBeNull()
})

it('uses the same loading state for the roster and ticket lookup without flashing a manual query',async()=>{
  const pending=desk(roster(),true,true)
  const loader=()=>screen.getByRole('status',{name:'讀取中…'})
  expect(loader()).toHaveClass('annual-loading')
  const {officeView}=await pending
  officeView.mockImplementationOnce(()=>new Promise(()=>{}))
  await click('機票')
  await waitFor(()=>expect(officeView).toHaveBeenCalledTimes(2))
  expect(loader()).toHaveClass('annual-loading')
  expect(screen.queryByRole('button',{name:'查詢機票名單'})).toBeNull()
})

it.each(['global','assigned','assignedWithoutGrant','unassigned','noAuthority'])('allows the first overseas link only after an empty desk loads (%s)',async role=>{
  const live={...event,canViewOverseas:role==='global'||role==='assigned',annual:true,officeTables:false,stayLocked:false,liveCount:0,phase:'open',closesAt:event.endsAt,
    authorityId:role==='noAuthority'?undefined:event.authorityId,globalAdmin:role==='global'||role==='noAuthority',
    eventAdmin:role.startsWith('assigned'),assignmentId:role.startsWith('assigned')?crypto.randomUUID():undefined} as AnnualEvent
  const overseas=vi.fn().mockResolvedValue([])
  vi.mocked(useAuth).mockReturnValue({api:{overseas},profile:{permissions:role==='assigned'?['operations:registrations:overseas-links']:[]}} as unknown as ReturnType<typeof useAuth>)
  const api={desk:vi.fn().mockResolvedValue({rows:[],total:0}),query:vi.fn().mockResolvedValue({rows:[live]})} as unknown as WindowProps['api']
  render(<WindowDesk event={live} api={api} grants={{...registrationGrants([]),logistics:true}} back={vi.fn()}/>)
  expect(screen.queryByText('海外連結')).toBeNull()
  await screen.findByText(/正式共 0 筆/)
  if(role==='unassigned'||role==='noAuthority'||role==='assignedWithoutGrant')expect(screen.queryByText('海外連結')).toBeNull()
  else {
    await click('海外連結')
    expect(await screen.findByText('建立連結')).toBeVisible()
    expect(overseas.mock.calls[0][0]).toEqual({Action:'links', Event:live.eventId, Version:live.eventVersion, Assignment:live.assignmentId})
  }
})

it('uses authorized annual passport parts in both tables without a ticket desk row',async()=>{
  const codes=[code,'AAAAAAAA-02','AAAAAAAA-03','AAAAAAAA-04','AAAAAAAA-05']
  const table=roster(codes.map(c=>person(c)))
  const refs=Object.fromEntries(codes.map(c=>[c,{entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}]))
  table.participantRefs=refs
  const docs=codes.map((c,i)=>({
    Group:'00000000-0000-0000-0000-000000000000',Entry:refs[c].entryId,Subject:refs[c].subjectId,Code:c,Name:'合成',
    Revision:crypto.randomUUID(),PassportMode:'booking',PassportUntil:event.endsAt,CanRead:i!==2,
    Status:i===0?'missing':i===4?'unverified':'provided', Missing:i===0?['passportPhoto']:undefined,
    EnglishName:i===1?'SINGLE':'DE LA TEST PERSON',
    NameParts:i===1?{surname:'',givenNames:'SINGLE',blank:'family'}:i===3?undefined:{surname:'DE LA',givenNames:'TEST PERSON'},
  }))
  const overseas=vi.fn().mockResolvedValue(docs)
  const active={...event,ticketRegistrationEnabled:true}
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  const api={officeView:async()=>({...event,until:table.until,rows:[]}),query:async()=>({rows:[active]})} as unknown as WindowProps['api']
  render(<AnnualOffice table={table} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=>null}
    passports={{canViewOverseas:true,api:{overseas},event:event.eventId,version:event.eventVersion,endsAt:event.endsAt}}
    verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  for(const name of ['總覽','機票']){
    if(name==='機票')fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText(name))
    const grid=within(await screen.findByRole('table',{name}))
    expect(await grid.findByText('待補照片')).toHaveClass('status-badge--info')
    const parts=codes.map(c=>Array.from(grid.getByText(c).closest('tr')!.querySelectorAll('td[data-label="護照英文姓"],td[data-label="護照英文名"]'),cell=>cell.textContent))
    expect(parts).toEqual([['DE LA','TEST PERSON'],['已確認留空','SINGLE'],['—','—'],['—','—'],['—','—']])
  }
  expect(overseas).toHaveBeenCalledTimes(1)
})

it('reads the current document on tab entry and verified renewal without disclosure controls', async () => {
  const table=roster()
  const id={entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}
  table.participantRefs={[code]:id}
  const active={...event,ticketRegistrationEnabled:true}
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  const api={officeView:async()=>({...event,until:table.until,rows:[]}),query:async()=>({rows:[active]})} as unknown as WindowProps['api']
  const doc={Group:'00000000-0000-0000-0000-000000000000',Entry:id.entryId,Subject:id.subjectId,Code:code,Name:'合成',
    Status:'provided',Revision:crypto.randomUUID(),CanRead:true,PassportMode:'booking',PassportUntil:event.endsAt}
  const result={Family:'SAMPLE',Given:'FIRST',Number:'TEST123',Expiry:'2035-01-01',Nationality:'TW',IssuingCountry:'TW'}
  const read=vi.fn().mockImplementationOnce(()=>new Promise(()=>{})).mockRejectedValueOnce(Error()).mockResolvedValue(result)
  const overseas=vi.fn(async (q:{Action:string},signal?:AbortSignal)=>q.Action==='passportList'?[doc]:read(signal))
  const view=(data:OfficeTable)=><AnnualOffice table={data} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=>null}
    passports={{canViewOverseas:true,api:{overseas},event:event.eventId,version:event.eventVersion,endsAt:event.endsAt}}
    verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>
  const {rerender}=render(view(table))
  const grid=within(await screen.findByRole('table'))
  expect(grid.getByText('已提供')).toBeVisible()
  expect(grid.queryByText('護照外文別名')).toBeNull()
  expect(grid.queryByText('ORIGINAL ALIAS')).toBeNull()
  fireEvent.click(screen.getByText(code))
  const drawer=within(await screen.findByRole('dialog'))
  const tab=(name:string)=>fireEvent.click(drawer.getByRole('button',{name}))
  expect(read).not.toHaveBeenCalled()
  tab('護照')
  await waitFor(()=>expect(read).toHaveBeenCalledTimes(1))
  expect(drawer.queryByText('查看護照')).toBeNull()
  tab('機票')
  expect(read.mock.calls[0][0].aborted).toBe(true)
  tab('護照')
  fireEvent.click(await drawer.findByRole('button',{name:'重試'}))
  const number=await drawer.findByText('TEST123')
  expect(number.closest('div')?.querySelector('dt')).toHaveTextContent('護照號碼')
  const controls = () => drawer.queryByRole('button',{name:/查看護照|隱藏護照|重新查看/})
  expect(controls()).toBeNull()
  read.mockResolvedValueOnce({...result,Number:'RENEWED123'})
  rerender(view({...table}))
  expect(await drawer.findByText('RENEWED123')).toBeVisible()
  expect(drawer.queryByText('TEST123')).toBeNull()
  expect(read).toHaveBeenCalledTimes(4)
  expect(controls()).toBeNull()
  doc.CanRead=false
  rerender(view({...table}))
  await waitFor(()=>expect(drawer.queryByText('RENEWED123')).toBeNull())
  expect(read).toHaveBeenCalledTimes(4)
  expect(controls()).toBeNull()
})

it.each(['unchanged','changed','timeout','drawer','other','restricted','uncertain','closing','denied'])('resumes a verified person workspace after a short tab switch (%s)',async mode=>{
  const position:{people?:import('./AnnualPeople').PeoplePosition}={}
  const table=roster()
  const id={entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}
  table.participantRefs={[code]:id}
  const active={...event,ticketRegistrationEnabled:true}
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  let revision=crypto.randomUUID()
  const calls:string[]=[]
  let paymentRestricted=false
  const drafts:string[]=[]
  const officeView=vi.fn(async({itinerary:q})=>{
    calls.push(q.action)
    if(mode==='timeout' && q.action==='start' && calls.length===4)throw Error()
    if(mode==='denied' && q.action==='tickets' && calls.length===3)throw {name:'OperationsApiError',status:403}
    if(q.action==='draft'){
      drafts.push(q.operationId)
      if(mode==='closing' && drafts.length===1)return new Promise(()=>{})
      if(mode==='uncertain' && drafts.length===1)throw Error()
    }
    return {...event,until:table.until,rows:[{...id,code,mode:'office',paymentRestricted,draft:q.action==='start'?{}:undefined,hasDraft:true,editable:false,revision,out:true,back:false,
      progress:'purchased',canRegister:false,canEdit:true,legs:[{direction:'out',flight:'CI123',route:'TPE-KUL',
        date:'2027-04-01',time:'09:30',zone:'Asia/Taipei',purchaseDate:'2025-01-01',amount:4200,payer:'office',order:'SHARED'}]}]}
  })
  const api={officeView,query:vi.fn().mockResolvedValue({rows:[active]})} as unknown as WindowProps['api']
  const mount=()=>render(<AnnualOffice table={table} position={position} documents globalAdmin itinerary={{api,event:active}}
    ticketDesk={()=>null} verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  const page=mount()
  expect(within(await screen.findByRole('table')).getByText('已完成登記')).toBeVisible()
  fireEvent.click(screen.getByText(code))
  const drawer=within(await screen.findByRole('dialog'))
  fireEvent.click(drawer.getByText('機票'))
  if(mode!=='drawer'){
    fireEvent.click(drawer.getByText('編輯機票'))
    fireEvent.click(await screen.findByText(/編輯購票資訊/))
    fireEvent.change(await screen.findByLabelText('票款（NT$）'),{target:{value:'4300'}})
    if(mode==='other')await userEvent.click(screen.getByRole('radio',{name:/由其他人付款/}))
    if(mode==='closing'){
      fireEvent.click(screen.getByRole('button',{name:'關閉'}))
      await waitFor(()=>expect(drafts).toHaveLength(1))
    }
    if(mode==='uncertain')await screen.findByText('草稿未儲存，重試',{}, {timeout:3000})
  }
  const hidden=vi.spyOn(document,'hidden','get').mockReturnValue(true)
  try{
    if(mode==='closing')fireEvent(window,new Event('pagehide'))
    else fireEvent(document,new Event('visibilitychange'))
    page.unmount()
  }finally{hidden.mockRestore()}
  if(mode==='changed'||mode==='timeout')revision=crypto.randomUUID()
  if(mode==='restricted')paymentRestricted=true
  expect(position.people).toBeDefined()
  mount()
  if(mode==='denied'){
    await screen.findByText(/無法載入機票資料/)
    expect(position.people).toBeUndefined()
    fireEvent.click(screen.getByText('重新載入'))
    expect(within(await screen.findByRole('table')).getByText('已完成登記')).toBeVisible()
    expect(screen.queryByDisplayValue('4300')).toBeNull()
    return
  }
  expect(within(await screen.findByRole('table',{hidden:true})).getByText('已完成登記')).toBeInTheDocument()
  if(mode==='unchanged')expect(await screen.findByLabelText('票款（NT$）')).toHaveDisplayValue('4300')
  if(mode==='other')expect(await screen.findByRole('radio',{name:/由其他人付款/})).toBeChecked()
  if(mode==='timeout'){
    await screen.findByText(/無法開啟登記/)
    expect(position.people?.editor?.work?.form.amount).toBe(4300)
    fireEvent.click(screen.getByText('重新載入'))
    expect(await screen.findByText('使用本機內容')).toBeVisible()
    return
  }
  if(mode==='changed'){
    expect(await screen.findByText('使用本機內容')).toBeVisible()
    expect(screen.queryByDisplayValue('4300')).toBeNull()
    fireEvent.click(screen.getByText('使用本機內容'))
    expect(await screen.findByDisplayValue('4300')).toBeVisible()
    expect(calls).toEqual(['tickets','start','tickets','start'])
    return
  }
  if(mode==='restricted'){
    expect(await screen.findByText(/機票資料已變更/)).toBeVisible()
    expect(screen.queryByDisplayValue('4300')).toBeNull()
  }
  if(mode==='drawer')expect(within(await screen.findByRole('dialog')).getByText('編輯機票')).toBeVisible()
  const retry=mode==='uncertain'||mode==='closing'
  expect(calls).toEqual(mode==='drawer'?['tickets','tickets']:retry?['tickets','start','draft','tickets']:['tickets','start','tickets'])
  if(mode==='unchanged'||retry){
    fireEvent.click(await screen.findByText('草稿未儲存，重試'))
    expect(await screen.findByText('草稿已儲存')).toBeVisible()
    expect(drafts).toHaveLength(retry?2:1)
    expect(new Set(drafts).size).toBe(1)
  }
})

it('waits for the fresh passport roster before requesting tickets for overseas identities',async()=>{
  const active={...event,ticketRegistrationEnabled:true}
  const table=roster([])
  const id={entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}
  const item={...id,code,revision:crypto.randomUUID(),mode:'overseas',editable:false,progress:'purchased',
    canRegister:false,canEdit:true,out:false,back:false,legs:[]}
  const officeView=vi.fn(async()=>({...event,until:table.until,rows:[item]}))
  const api={officeView,query:async()=>({rows:[active]})} as unknown as WindowProps['api']
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  let finish!: (rows:unknown[])=>void
  const overseas=vi.fn(()=>new Promise<unknown[]>(resolve=>{finish=resolve}))
  render(<AnnualOffice table={table} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=>null}
    passports={{canViewOverseas:true,api:{overseas},event:event.eventId,version:event.eventVersion,endsAt:event.endsAt}}
    verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  await waitFor(()=>expect(overseas).toHaveBeenCalledOnce())
  expect(officeView).not.toHaveBeenCalled()
  expect(screen.queryByRole('table')).toBeNull()
  finish([{Entry:id.entryId,Subject:id.subjectId,Group:crypto.randomUUID(),GroupLabel:'測試團',Code:code,Name:'合成旅客'}])
  const grid=within(await screen.findByRole('table'))
  await click('篩選與排序')
  await userEvent.click(screen.getByRole('button',{name:/報名狀態/}))
  await userEvent.click(await screen.findByRole('option',{name:'海外團體'}))
  expect(await grid.findByText('已完成登記')).toBeVisible()
  expect(grid.getByText('合成旅客')).toBeVisible()
  expect(officeView).toHaveBeenCalledOnce()
})

it('reloads missing ticket data without sending a transaction',async()=>{
  const data=roster()
  data.participantRefs={[code]:{entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}}
  const active={...event,ticketRegistrationEnabled:true}
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  const calls:string[]=[]
  const api={officeView:async({itinerary:q}:{itinerary:{action:string}})=>{
    calls.push(q.action)
    return {...event,until:data.until,rows:[],partial:true}
  },query:vi.fn().mockResolvedValue({rows:[active]})} as unknown as WindowProps['api']
  render(<AnnualOffice table={data} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=>null}
    verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('機票'))
  expect(await screen.findByText('資料不完整')).toHaveAttribute('title','資料不完整，請重新載入。')
  await click('重新載入')
  await waitFor(()=>expect(calls).toEqual(['tickets','tickets']))
})

it('automatically reads a corrected passport on the existing tab with unchanged Operations revision', async () => {
  const table=roster()
  const id={entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}
  table.participantRefs={[code]:id}
  const active={...event,ticketRegistrationEnabled:true}
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  const api={officeView:async()=>({...event,until:table.until,rows:[]}),query:async()=>({rows:[active]})} as unknown as WindowProps['api']
  let doc={Group:'00000000-0000-0000-0000-000000000000',Entry:id.entryId,Subject:id.subjectId,Code:code,Name:'合成',
    Status:'provided',Revision:crypto.randomUUID(),PassportVersion:crypto.randomUUID(),CanRead:true,CanCorrectPassport:true,CanKeepPhoto:true,
    TicketProgress:'purchased',PassportMode:'booking',PassportUntil:event.endsAt}
  let result={Family:'SAMPLE',Given:'FIRST',PassportAlias:'ORIGINAL ALIAS',Number:'TEST123',Expiry:'2035-01-01',Nationality:'TW',IssuingCountry:'TW'}
  const overseas=vi.fn(async (q:{Action:string})=>{
    if(q.Action==='passportList')return [doc]
    if(q.Action==='passportRead')return result
    if(q.Action==='passportCorrect'){
      doc={...doc,PassportVersion:crypto.randomUUID()}
      result={...result,Given:'REVISED',PassportAlias:'UPDATED ALIAS'}
      return {saved:true}
    }
    throw Error()
  })
  render(<AnnualOffice table={table} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=>null}
    passports={{canViewOverseas:true,api:{overseas},event:event.eventId,version:event.eventVersion,endsAt:event.endsAt}}
    verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  expect(within(await screen.findByRole('table')).getByText('已提供')).toBeVisible()
  fireEvent.click(screen.getByText(code))
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button',{name:'護照'}))
  expect(await screen.findByText('ORIGINAL ALIAS')).toBeVisible()
  fireEvent.click(await screen.findByRole('button',{name:'更正護照'}))
  fireEvent.change(screen.getByLabelText('護照英文名'),{target:{value:'REVISED'}})
  fireEvent.change(screen.getByLabelText('護照外文別名（選填）'),{target:{value:'UPDATED ALIAS'}})
  fireEvent.change(screen.getByLabelText('更正原因'),{target:{value:'已核對證件'}})
  fireEvent.click(screen.getByLabelText('我已核對原護照照片，與更正後資料相符。'))
  fireEvent.click(screen.getByRole('button',{name:'確認更正護照'}))
  expect(await screen.findByText('REVISED')).toBeVisible()
  expect(screen.getByText('UPDATED ALIAS')).toBeVisible()
  expect(screen.queryByText('ORIGINAL ALIAS')).toBeNull()
  expect(screen.queryByText('FIRST')).toBeNull()
  expect(overseas.mock.calls.map(([q])=>q.Action)).toEqual(['passportList','passportRead','passportCorrect','passportList','passportRead'])
})

it('shows completed registration even while the itinerary is held for reconciliation', async () => {
  const table=roster()
  const id={entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}
  table.participantRefs={[code]:{...id,ticketProgress:'purchased'}}
  const active={...event,ticketRegistrationEnabled:true}
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  const api={officeView:async()=>({...event,until:table.until,rows:[{...id,code,mode:'review',revision:crypto.randomUUID(),
    progress:'purchased',restriction:'missingJourney',canRegister:false,canEdit:false,editable:false,out:false,back:false,legs:[]}]}),
    query:async()=>({rows:[active]})} as unknown as WindowProps['api']
  render(<AnnualOffice table={table} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=>null}
    verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  const grid=within(await screen.findByRole('table'))
  expect(await grid.findByText('已完成登記')).toBeVisible()
  fireEvent.click(grid.getByText(code))
  const drawer=within(await screen.findByRole('dialog'))
  expect(drawer.getByText('目前無法確認')).toBeVisible()
  expect(drawer.queryByText('逐晚配房紀錄')).toBeNull()
  fireEvent.click(drawer.getByRole('button',{name:'機票'}))
  expect(screen.getByText('已完成登記，但缺少航班，請核對原票。')).toBeVisible()
  expect(screen.queryByRole('button',{name:'開始訂票'})).toBeNull()
})

it.each([false,true])('opens the working roster dialog without changing the annual search or exporting data (modern=%s)',async modern=>{
  const table=roster([person(code),['BBBBBBBB-01','其他合成','已核准','自行購票','待登記',...Array(9).fill('-')]])
  const active={...event,ticketRegistrationEnabled:true}
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  const api={officeView:async()=>({...event,until:table.until,rows:[]}),query:async()=>({rows:[active]})} as unknown as WindowProps['api']
  const download=vi.fn().mockResolvedValue(undefined)
  const getStatus=vi.fn().mockResolvedValue({state:'unlinked',canManage:false})
  render(<AnnualOffice table={table} documents globalAdmin itinerary={modern?{api,event:active}:undefined}
    ticketDesk={modern?()=>null:undefined} workbook={{download,getStatus}}
    verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  const search=screen.getByRole('searchbox')
  fireEvent.change(search,{target:{value:'合成同名'}})
  await waitFor(()=>expect(screen.queryByText('其他合成')).toBeNull())
  const trigger=screen.getByRole('button',{name:'匯出名單'})
  await userEvent.click(trigger)
  const dialog=within(await screen.findByRole('dialog',{name:'匯出名單'}))
  expect(await dialog.findByText('尚未連結')).toBeVisible()
  expect(download).not.toHaveBeenCalled()
  expect(dialog.getAllByRole('button',{name:/下載.*Excel/})).toHaveLength(1)
  await userEvent.click(dialog.getByRole('button',{name:'關閉'}))
  expect(screen.getByRole('searchbox')).toHaveValue('合成同名')
  expect(screen.queryByText('其他合成')).toBeNull()
  await waitFor(()=>expect(trigger).toHaveFocus())
  if(modern){
    await userEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByRole('button',{name:'機票'}))
    await click('匯出名單')
    const ticketExport=within(await screen.findByRole('dialog',{name:'匯出名單'}))
    expect(ticketExport.getAllByRole('button',{name:/下載.*Excel/})).toHaveLength(1)
    await userEvent.click(ticketExport.getByRole('button',{name:'下載 Excel'}))
    expect(download).toHaveBeenCalledOnce()
  }
})

it('uses a fresh proof and explicit workingRoster request while Google sync is disabled, keeping the table intact',async()=>{
  const data=roster()
  const active={...event,workingRosterEnabled:true as const}
  const challenge=vi.fn(async()=>crypto.randomUUID())
  const accountWorkbook=vi.fn().mockRejectedValue({status:404})
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge},annualWorkbook:accountWorkbook}} as unknown as ReturnType<typeof useAuth>)
  const file=new Blob(['synthetic workbook'])
  const officeDownload=vi.fn().mockResolvedValue(file)
  const query=vi.fn().mockResolvedValue({rows:[active]})
  const officeView=vi.fn().mockResolvedValue(data)
  const api={officeView,officeDownload,query} as unknown as WindowProps['api']
  const grants={...registrationGrants([]),logistics:true,export:true,documents:false}
  let filename=''
  const save=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(function(this:HTMLAnchorElement){filename=this.download})
  vi.stubGlobal('URL',class extends URL{static createObjectURL=vi.fn(()=> 'blob:workbook');static revokeObjectURL=vi.fn()})
  try{
    render(<WindowOfficeTables api={api} grants={grants} binding={{authorityId:event.authorityId!}} event={active} eventId={event.eventId}
      eventVersion={event.eventVersion} onDecided={vi.fn()} onRevoked={vi.fn()} reviewRooms={vi.fn()} fallback={null} openRoster modern/>)
    await screen.findByText(code)
    const search=screen.getByRole('searchbox')
    fireEvent.change(search,{target:{value:'合成同名'}})
    await click('匯出名單')
    const dialog=within(await screen.findByRole('dialog',{name:'匯出名單'}))
    expect(await dialog.findByText('目前無法使用 Google 試算表同步。')).toBeVisible()
    expect(dialog.queryByRole('button',{name:/含護照資料/})).toBeNull()
    await userEvent.click(dialog.getByRole('button',{name:'下載 Excel'}))
    await waitFor(()=>expect(save).toHaveBeenCalledOnce())
    expect(challenge).toHaveBeenCalledTimes(2)
    const proofId=await challenge.mock.results[1].value
    expect(officeDownload).toHaveBeenCalledWith({eventId:event.eventId,eventVersion:event.eventVersion,authorityId:event.authorityId,workingRoster:true,proofId},expect.any(AbortSignal))
    expect(filename).toBe('年會工作名冊-'+event.eventId.slice(0,8)+'.xlsx')
    expect(accountWorkbook).toHaveBeenCalledWith({action:'status',authorityId:event.authorityId,eventId:event.eventId,eventVersion:event.eventVersion},expect.any(AbortSignal))
    await userEvent.click(dialog.getByRole('button',{name:'關閉'}))
    expect(screen.getByRole('searchbox')).toHaveValue('合成同名')
    expect(screen.getByText(code)).toBeVisible()
    expect(officeView).toHaveBeenCalledTimes(1)
  }finally{save.mockRestore();vi.unstubAllGlobals()}
})

it('restricts same-entry names to authorized refs across pages, independent of room and code prefix',async()=>{
  const data=many(21),first=data.rows[0][0],last=data.rows[20][0],id=entryId(first)
  data.rows[0][1]='已取消的家屬'
  data.rows[0][2]='已取消'
  data.rows[1][1]='不可辨識的成員'
  data.rows[20][1]='小孩'
  data.participantRefs={[first]:{entryId:id,subjectId:crypto.randomUUID()},[last]:{entryId:id,subjectId:crypto.randomUUID()}}
  delete data.stays![first]
  delete data.stays![last]
  data.stays![data.rows[1][0]].entryId=id
  render(<AnnualOffice table={data} original={vi.fn()} verify={apply=>apply()} documents={false} globalAdmin={false} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:last}})
  await openPerson(last)
  const sheet=within(screen.getByRole('dialog'))
  expect(sheet.getByText('可查看的同筆成員')).toBeVisible()
  expect(sheet.queryByText(/不可辨識的成員/)).toBeNull()
  expect(sheet.getByText(/已取消的家屬/)).toBeVisible()
  expect(sheet.getByText('已取消')).toBeVisible()
})

it.each(['overseas','mixed','unknown','duplicate','bad room','missing source'] as const)('validates the nightly roster independently of passport access (%s)',async mode=>{
  const data=roster(),night='2027-05-18',groupId=crypto.randomUUID()
  const overseas={code:'OVERSEAS-01',groupId,source:'overseas',eligible:true,vacancy:false,blocksLock:false}
  const member={...overseas,code,source:'member'}
  const people=mode==='overseas'?[overseas]:mode==='mixed'?[overseas,member]:mode==='duplicate'?[member,member]:
    mode==='bad room'?[{...member,room:'999'}]:mode==='unknown'?[{...member,code:'UNKNOWN'}]:[{...member,source:undefined}]
  const rooms=vi.fn().mockResolvedValue({night,revision:crypto.randomUUID(),locked:false,
    rooms:[{name:'201',capacity:2,accessible:true,lowFloor:true,nearElevator:true}],people})
  render(<AnnualRooms event={event} table={data} api={{rooms} as unknown as WindowProps['api']} reload={vi.fn()}/>)
  fireEvent.change(screen.getByLabelText(/住宿日期/),{target:{value:night}})
  await click('查詢房況')
  if(mode==='overseas'||mode==='mixed'){
    fireEvent.change(await screen.findByLabelText('同住人員'),{target:{value:overseas.code}})
    expect(await screen.findByText(/海外 · OVERSEAS-01/,{selector:'strong'})).toBeVisible()
    await click('選擇房間 201')
    await click('儲存暫配')
    expect(rooms.mock.calls[1][0]).toMatchObject({codes:mode==='mixed'?[overseas.code,code]:[overseas.code]})
  }else{
    expect(await screen.findByRole('alert')).toHaveTextContent('無法確認最新房況')
    expect(screen.queryByText('儲存暫配')).toBeNull()
    expect(rooms).toHaveBeenCalledTimes(1)
  }
})

it('opens enabled review and nightly allocation from the people desk and returns to the roster',async()=>{
  const active={...event,annual:true,stayLocked:false,ticketDeskEnabled:true,itineraryEnabled:true,ticketRegistrationEnabled:true}
  const data=roster()
  data.participantRefs={[code]:{entryId:entryId(code),subjectId:crypto.randomUUID()}}
  delete data.batchId
  const challenge=vi.fn(async()=>crypto.randomUUID())
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge}}} as unknown as ReturnType<typeof useAuth>)
  const officeView=vi.fn(async({view})=>view==='roster'?data:{...active,until:data.until,rows:[]})
  const entry={entryId:entryId(code),entryVersion:crypto.randomUUID(),revision:crypto.randomUUID(),choice:'family',
    groupId:crypto.randomUUID(),state:'confirmed',people:1}
  const pending={choice:'friends',groupId:crypto.randomUUID(),awaitingHost:true}
  const stayDesk=vi.fn().mockResolvedValueOnce({rows:[{...entry,pending}],total:1,locked:false})
    .mockResolvedValue({rows:[{...entry,revision:crypto.randomUUID()}],total:1,locked:false})
  const decide=vi.fn().mockResolvedValue({...entry,mode:'live'})
  const api={officeView,query:vi.fn().mockResolvedValue({rows:[active]}),desk:vi.fn().mockResolvedValue({rows:[],total:1}),
    stayDesk,decide} as unknown as WindowProps['api']
  render(<WindowDesk event={active} api={api} grants={{...registrationGrants([]),logistics:true,documents:true}} back={vi.fn()} />)
  await click('住宿')
  await click('安排房間')
  expect(await screen.findByLabelText(/住宿日期/)).toBeVisible()
  await click('關閉')
  await click('同房審核')
  expect(await screen.findByText(/可調整同房/)).toBeVisible()
  expect(screen.getByRole('button',{name:'核准調整'})).toBeDisabled()
  await click('拒絕調整')
  expect(decide).not.toHaveBeenCalled()
  await click('確認拒絕調整')
  expect(await screen.findByText(/已拒絕調整，保留原同房安排/)).toBeVisible()
  expect(decide).toHaveBeenCalledTimes(1)
  expect(decide.mock.calls[0][0]).toMatchObject({entryId:entry.entryId,entryVersion:entry.entryVersion,
    stayRevision:entry.revision,decision:'reject',authorityId:event.authorityId})
  expect(await screen.findByText(/與家人同住/)).toHaveTextContent(entry.groupId.slice(0,8).toUpperCase())
  expect(screen.queryByText('拒絕調整')).toBeNull()
  await click('正式名單')
  await click('總覽')
  expect(await screen.findByRole('table',{name:'總覽'})).toBeVisible()
})

it('does not infer family, identity or review authority from a stay when refs are absent',async()=>{
  const data=roster([person(code),person('AAAAAAAA-02')])
  data.rows[1][1]='不可連結的參加者'
  data.stays=Object.fromEntries(data.rows.map(([key])=>[key,{choice:'office',entryId:entryId(code),pending:{choice:'family'}}]))
  const original=vi.fn()
  render(<AnnualOffice table={data} original={original} verify={apply=>apply()} documents={false} globalAdmin={false} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
  await openPerson()
  const drawer=within(screen.getByRole('dialog'))
  expect(drawer.queryByText(/不可連結的參加者/)).toBeNull()
  expect(drawer.getByText('目前無法確認')).toBeVisible()
  expect(drawer.queryByRole('button',{name:'審核同房調整'})).toBeNull()
  expect(drawer.queryByText('更多操作')).toBeNull()
  expect(original).not.toHaveBeenCalled()
})

it('clears nightly assignments on an event change and never derives a restricted name from the member roster',async()=>{
  const data=roster()
  const night='2027-05-18'
  const rooms=vi.fn().mockResolvedValue({night,locked:true,revision:crypto.randomUUID(),rooms:[],people:[
    {code,groupId:crypto.randomUUID(),source:'member',eligible:false,vacancy:false,reason:'ineligible',actor:'office',blocksLock:false},
  ]})
  const api={rooms} as unknown as WindowProps['api']
  const view=render(<AnnualRooms event={event} api={api} table={data} reload={vi.fn()}/>)
  fireEvent.change(screen.getByLabelText(/住宿日期/),{target:{value:night}})
  await click('查詢房況')
  await screen.findByText(/請其他同工確認資格/)
  expect(screen.queryByText(/合成同名/)).toBeNull()
  const eventId=crypto.randomUUID()
  view.rerender(<AnnualRooms event={{...event,eventId}} api={api} table={{...data,eventId}} reload={vi.fn()}/>)
  expect(screen.getByLabelText(/住宿日期/)).toHaveValue('')
  expect(screen.queryByText(new RegExp(code))).toBeNull()
})

it('rechecks initial verification on the live application before offering a decision',async()=>{
  const data=roster()
  data.rows[0][2]='待審查'
  const id=entryId(code)
  data.participantRefs={[code]:{entryId:id,subjectId:crypto.randomUUID()}}
  const {original,decide}=await desk(data)
  original.mockResolvedValue({total:1,rows:[{entryId:id,entryVersion:crypto.randomUUID(),mode:'live',state:'pending',waitReason:'verifying'}]})
  await openPerson()
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'審核報名申請'}))
  const application=within(await screen.findByRole('region',{name:'報名明細'}))
  expect(await application.findByText('已收到，系統核對中')).toBeVisible()
  expect(within(screen.getByRole('dialog')).queryByText('待審查')).toBeNull()
  expect(application.queryByRole('button',{name:/核准|拒絕/})).toBeNull()
  expect(decide).not.toHaveBeenCalled()
})

it('limits a scoped stay review to the selected participant even when the original contains a namesake',async()=>{
  const other='AAAAAAAA-02',data=roster([person(code),person(other)])
  const id=entryId(code),first=crypto.randomUUID(),second=crypto.randomUUID()
  data.participantRefs={[code]:{entryId:id,subjectId:first},[other]:{entryId:id,subjectId:second}}
  const pending={choice:'friends' as const,groupId:crypto.randomUUID(),awaitingHost:true}
  data.stays={[other]:{entryId:id,choice:'office',pending}}
  const entry={entryId:id,entryVersion:crypto.randomUUID(),mode:'live',state:'confirmed',participants:[
    {position:1,state:'active',subjectId:first,revision:crypto.randomUUID()},
    {position:2,state:'active',subjectId:second,revision:crypto.randomUUID(),pendingStay:pending}
  ]}
  const desk=vi.fn().mockResolvedValue({total:1,rows:[entry]}),decide=vi.fn()
  const common={table:data,api:{desk,decide} as unknown as WindowProps['api'],entryId:id,binding:{authorityId:event.authorityId!},
    onBusy:vi.fn(),close:vi.fn(),failed:vi.fn(),done:vi.fn()}
  const view=render(<WindowApplication {...common} selectedCode={code} expectedSubject={first}/>)
  await screen.findByText(/等邀請人完成報名/)
  expect(screen.queryByRole('button',{name:'拒絕同房調整'})).toBeNull()
  view.rerender(<WindowApplication key={second} {...common} selectedCode={other} expectedSubject={second}/>)
  expect(await screen.findByRole('button',{name:'拒絕同房調整'})).toBeEnabled()
  expect(screen.getByRole('button',{name:'核准同房調整'})).toBeDisabled()
  expect(decide).not.toHaveBeenCalled()
})

it.each(['self','affected','whole','duplicate','moved','missing scope','stale','lost member'])('checks the exact scope of a stay beside a restricted participant (%s)',async mode=>{
  const other='AAAAAAAA-02',data=roster([person(code),person(other)])
  const id=entryId(code),subjectId=crypto.randomUUID(),revision=crypto.randomUUID()
  data.rows[1][1]='限制顯名'
  data.rows[1][4]='帳號或代辦資格待確認'
  data.participantRefs={[code]:{entryId:id,subjectId}}
  const pending={choice:'friends' as const,groupId:crypto.randomUUID(),waitReason:'office' as const}
  data.stays={[code]:{entryId:id,choice:'office',pending},[other]:{entryId:id,choice:'office'}}
  const target={position:1,state:'active',subjectId,revision}
  const hidden={position:2,state:'active',subjectId:mode==='duplicate'?subjectId:crypto.randomUUID(),revision:crypto.randomUUID()}
  const entry={entryId:id,entryVersion:crypto.randomUUID(),mode:'live',state:'confirmed'}
  const pendingStay=mode==='whole'?undefined:{...pending,affectedPositions:mode==='affected'?[1,2]:mode==='missing scope'?undefined:[1]}
  const desk=vi.fn().mockResolvedValueOnce({total:1,rows:[{...entry,participants:[
    {...target,pendingStay,subjectId:mode==='moved'?crypto.randomUUID():subjectId},hidden
  ]}]}).mockResolvedValueOnce({total:1,rows:[{...entry,participants:[
    {...target,revision:mode==='stale'?revision:crypto.randomUUID()},...mode==='lost member'?[]:[hidden]
  ]}]})
  const decide=vi.fn().mockResolvedValue(entry),failed=vi.fn(),done=vi.fn()
  render(<WindowApplication table={data} api={{desk,decide} as unknown as WindowProps['api']} entryId={id}
    binding={{authorityId:event.authorityId!}} selectedCode={code} expectedSubject={mode==='stale'?undefined:subjectId} onBusy={vi.fn()}
    close={vi.fn()} failed={failed} done={done}/>)
  if(mode!=='self'&&mode!=='stale'&&mode!=='lost member'){
    await waitFor(()=>expect(failed).toHaveBeenCalledOnce())
    expect(decide).not.toHaveBeenCalled()
    return
  }
  fireEvent.click(await screen.findByRole('button',{name:'核准同房調整'}))
  expect(screen.queryByText(/限制顯名|AAAAAAAA-02/)).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'確認核准同房調整'}))
  await waitFor(()=>expect(mode==='self'?done:failed).toHaveBeenCalledOnce())
  expect(decide).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({subjectId,personRevision:revision,entryVersion:entry.entryVersion}),expect.any(AbortSignal))
  expect(desk).toHaveBeenCalledTimes(2)
})

it.each([true,false])('keeps columns under More and opens authorized tools for the current tab (compact %s)',async compact=>{
  vi.stubGlobal('matchMedia',(query:string)=>({matches:compact&&query==='(max-width: 640px)',addEventListener:vi.fn(),removeEventListener:vi.fn()}))
  try{
    const table=roster()
    table.participantRefs={[code]:{entryId:entryId(code),subjectId:crypto.randomUUID()}}
    const active={...event,ticketRegistrationEnabled:true,ticketDeskEnabled:true,itineraryEnabled:true}
    const group={id:crypto.randomUUID(),version:crypto.randomUUID(),name:'一組',flight:{outFlight:'H1',outDate:'2027-02-03'},default:true}
    const desk={...active,flightChangesEnabled:true,flightGroups:[group],ticketRevision:crypto.randomUUID(),flightRevision:crypto.randomUUID(),
      batchId:table.batchId,until:table.until,rows:[{code,name:'合成同名',englishName:'TEST NAME',mine:false,state:'ready',purchaseBasis:'basis',flightGroup:group,groups:[]}]}
    const api={officeView:async(body:{ticketDesk?:unknown})=>body.ticketDesk?desk:({...event,until:table.until,rows:[]}),query:async()=>({rows:[active]})} as unknown as WindowProps['api']
    vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
    const overseas=vi.fn().mockResolvedValue([])
    const user=userEvent.setup()
    render(<AnnualOffice table={table} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=><TicketDesk api={api} event={active} back={vi.fn()} allowExport/>}
      overseas={{api:{overseas},event:event.eventId,version:event.eventVersion}} workbook={{download:vi.fn()}}
      verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
    const more=()=>{
      expect(screen.queryByRole('button',{name:'欄位'})).toBeNull()
      return user.click(screen.getByRole('button',{name:'更多'}))
    }
    const select=async(name:string)=>user.click(await screen.findByRole('menuitem',{name}))
    expect(document.querySelectorAll('.annual-ops button')).toHaveLength(3)
    await more()
    await select('欄位')
    await user.click(within(await screen.findByRole('dialog',{name:'顯示欄位'})).getByText('家園'))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('columnheader',{name:/家園/})).toBeNull()
    await user.click(screen.getByRole('button',{name:'匯出名單'}))
    const rosterExport=within(await screen.findByRole('dialog',{name:'匯出名單'}))
    expect(rosterExport.getAllByRole('button',{name:/下載.*Excel/})).toHaveLength(1)
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button',{name:'海外連結'}))
    expect(await screen.findByRole('dialog')).toBeVisible()
    expect(overseas).toHaveBeenCalledOnce()
    await user.keyboard('{Escape}')
    await user.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('機票'))
    await user.click(screen.getByRole('button',{name:'匯出名單'}))
    const ticketExport=within(await screen.findByRole('dialog',{name:'匯出名單'}))
    expect(ticketExport.getAllByRole('button',{name:/下載.*Excel/})).toHaveLength(1)
    await user.keyboard('{Escape}')
    await more()
    expect(screen.queryByRole('menuitem',{name:'海外連結'})).toBeNull()
    expect(screen.getByRole('menuitem',{name:'匯出與對帳'})).toBeVisible()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button',{name:'管理航班'}))
    expect(await screen.findByRole('dialog',{name:'管理航班'})).toBeVisible()
    await user.keyboard('{Escape}')
    await more()
    await select('欄位')
    expect(await screen.findByRole('dialog',{name:'顯示欄位'})).toBeVisible()
  }finally{vi.unstubAllGlobals()}
})

it.each(['生日','聯絡手機'])('isolates a reapplication and only displays a verified birthday column (%s)',async header=>{
  const table=roster([person(code),person('AAAAAAAA-02'),person(second),person('CCCCCCCC-01')])
  table.headers=[...headers]
  table.headers[10]=header
  table.rows[0][2]='重新報名待審'
  table.rows[0][10]='1990-05-12'
  table.rows[1][1]='其他家人'
  table.rows[2][1]=' 合成同名 '
  table.rows[3][2]='已取消'
  const id=entryId(code)
  const participants=[1,2].map(position=>({position,state:position===1?'reapply_pending':'active',subjectId:crypto.randomUUID(),revision:crypto.randomUUID()}))
  table.participantRefs=Object.fromEntries(participants.map((p,i)=>[table.rows[i][0],{entryId:id,subjectId:p.subjectId}]))
  const entry={entryId:id,entryVersion:crypto.randomUUID(),state:'confirmed',mode:'live',participants}
  render(<WindowApplication api={{desk:async()=>({rows:[entry],total:1})} as unknown as WindowProps['api']}
    binding={{authorityId:event.authorityId}} table={table} entryId={id} selectedCode={code} expectedSubject={participants[0].subjectId}
    close={vi.fn()} done={vi.fn()} failed={vi.fn()} onBusy={vi.fn()}/>)
  fireEvent.click(await screen.findByRole('button',{name:'核准重新報名'}))
  if(header==='生日')expect(screen.getByText('1990-05-12')).toBeVisible()
  else expect(screen.queryByText('1990-05-12')).toBeNull()
  expect(screen.getByText(/同名提醒/)).toHaveTextContent(second)
  expect(screen.queryByText(/CCCCCCCC|其他家人$/)).toBeNull()
  expect(screen.queryByRole('button',{name:'返回個人資料'})).toBeNull()
  expect(screen.getByRole('button',{name:'確認核准重新報名'})).toBeDisabled()
  fireEvent.click(screen.getByLabelText(/已核對本場所有報名資料/))
  await click('取消')
  expect(screen.getByText('其他家人')).toBeVisible()
  expect(screen.getByRole('button',{name:'核准重新報名'})).toHaveFocus()
  await click('核准重新報名')
  expect(screen.getByRole('button',{name:'確認核准重新報名'})).toBeDisabled()
})

it.each([375,1280])('matches each home separately in the registered overview at %i px',async width=>{
  vi.stubGlobal('matchMedia',(query:string)=>({matches:query==='(max-width: 640px)'&&width<=640,addEventListener:vi.fn(),removeEventListener:vi.fn()}))
  try{
    const data=roster([person(code),person(second),person('CCCCCCCC-01')])
    const groups=[{family:'北區',home:'B'},{family:'南區',home:'A'},{family:'西區',home:''},{family:'南區',home:'A'}]
    data.affiliations={[code]:groups,[second]:groups,'CCCCCCCC-01':[{family:'東區',home:''}]}
    render(<AnnualOffice table={data} documents globalAdmin itinerary={{api:{} as WindowProps['api'],event:{...event,boundAnnualOffice:true}}}
      verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/>)
    const grid=within(await screen.findByRole('table'))
    expect(grid.getAllByText('A、B')).toHaveLength(2)
    expect(grid.getByText('東區')).toBeVisible()
    await click('篩選與排序')
    await userEvent.click(screen.getByRole('button',{name:/全部家園/}))
    expect(screen.queryByRole('option',{name:'西區'})).toBeNull()
    await userEvent.click(await screen.findByRole('option',{name:'B'}))
    expect(grid.queryByText('東區')).toBeNull()
    expect(grid.getAllByText('A、B')).toHaveLength(2)
    const size=grid.getAllByRole('columnheader').length
    for(const row of grid.getAllByRole('row').slice(1))expect(row.children).toHaveLength(size)
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button',{name:'篩選與排序'})).toHaveFocus()
  }finally{vi.unstubAllGlobals()}
})

it('revokes the connected workbook after hiding a nonempty roster',async()=>{
  const active={...event,workingRosterEnabled:true as const}
  const query=vi.fn().mockResolvedValue({rows:[active]})
  const api={officeView:vi.fn().mockResolvedValue(roster()),officeDownload:vi.fn(),query} as unknown as WindowProps['api']
  const annualWorkbook=vi.fn().mockResolvedValue({state:'connected',canManage:true,sheetUrl:'https://docs.google.com/spreadsheets/d/test_123/edit'})
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()},annualWorkbook}} as unknown as ReturnType<typeof useAuth>)
  const onRevoked=vi.fn()
  render(<WindowOfficeTables api={api} grants={{...registrationGrants([]),logistics:true,export:true}}
    binding={{authorityId:event.authorityId!}} event={active} eventId={event.eventId}
    eventVersion={event.eventVersion} onDecided={vi.fn()} onRevoked={onRevoked} fallback={null} openRoster/>)
  await screen.findByText(code)
  await click('隱藏名單')
  expect(screen.queryByText(code)).toBeNull()
  vi.useFakeTimers({toFake:['setInterval','clearInterval']})
  try{
    await click('匯出名單')
    expect(await screen.findByRole('link',{name:'開啟試算表'})).toBeVisible()
    query.mockResolvedValue({rows:[{...active,canViewOverseas:false}]})
    await act(()=>vi.advanceTimersByTimeAsync(30_000))
    expect(onRevoked).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('下載 Excel')).toBeNull()
  }finally{vi.useRealTimers()}
})

it('posts the two selected unpaid fares together from the annual roster and opens their shared receipt',async()=>{
  const codes=[code,'BBBB2222-02']
  const data=roster(codes.map(c=>person(c)))
  const ids=codes.map(()=>({entryId:crypto.randomUUID(),subjectId:crypto.randomUUID()}))
  data.participantRefs=Object.fromEntries(codes.map((c,i)=>[c,ids[i]]))
  const active={...event,ticketRegistrationEnabled:true}
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  const revisions=ids.map(()=>crypto.randomUUID())
  const position:{people?:import('./AnnualPeople').PeoplePosition}={}
  let paid=false
  const officeView=vi.fn(async({itinerary:q})=>{
    if(q.action==='bill')paid=true
    return {...event,until:data.until,rows:ids.map((id,i)=>({...id,code:codes[i],mode:'office',editable:false,revision:revisions[i],out:true,back:true,
      progress:'purchased',canRegister:false,canEdit:true,sharedPurchase:true,sharedRefs:paid?{out:'T-0001',back:'T-0001'}:undefined,
      legs:['out','back'].map(direction=>({direction,office:true,flight:'CI123',date:direction==='out'?'2027-03-01':'2027-03-02',time:'12:30',zone:'Asia/Taipei',route:'TPE-KUL',purchaseDate:'2026-01-01',payer:paid?'office':undefined,amount:paid?4200:undefined}))}))}
  })
  const api={officeView,query:vi.fn().mockResolvedValue({rows:[active]})} as unknown as WindowProps['api']
  const mount=()=>render(<AnnualWorkspace.Provider value={{target:null,initialTab:position.people?.tab}}><AnnualOffice position={position} table={data} documents globalAdmin itinerary={{api,event:active}} ticketDesk={()=>null}
    verify={fn=>fn()} original={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()} hide={vi.fn()}/></AnnualWorkspace.Provider>)
  const page=mount()
  await screen.findAllByText('已完成登記')
  fireEvent.click(within(screen.getByRole('navigation',{name:'報名作業'})).getByText('機票'))
  fireEvent.click(await screen.findByLabelText('全選本頁'))
  fireEvent.click(await screen.findByText('補登來回票款'))
  fireEvent.click(screen.getByRole('radio',{name:/辦公室付款/}))
  fireEvent.change(screen.getByLabelText(/每人票價/),{target:{value:'4200'}})
  fireEvent(window,new Event('pagehide'))
  page.unmount()
  mount()
  expect(await screen.findByLabelText(/每人票價/)).toHaveDisplayValue('4200')
  fireEvent.click(screen.getByText('補登並入帳'))
  fireEvent.click((await screen.findAllByText('編輯共同交易'))[0])
  expect(screen.getByText('儲存整筆更正').closest('button')).toBeDisabled()
  const bills=officeView.mock.calls.map(([b])=>b.itinerary).filter(q=>q.action==='bill')
  expect(bills).toHaveLength(1)
  expect(bills[0].receipt).toMatchObject({amount:8400,kind:'fill',lines:ids.map(id=>({subjectId:id.subjectId,amount:4200,leg:'both'}))})
  expect(bills[0].people[0]).not.toHaveProperty('legs')
})

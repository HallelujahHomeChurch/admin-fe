import {deferred} from '../../test/deferred'
import userEvent from '@testing-library/user-event'
import {useOfficeAccess} from './useOfficeAccess'
import {useState} from 'react'
import {OfficeClock,OfficeSession} from './office-session'
import {OfficeCooldowns} from './useOfficeCooldown'
import { TicketDesk } from './TicketDesk'
import { FeePanel } from './fees/FeePanel'
import { fixture } from './fees/fixture.test-data'
import { registrationGrants } from './registration-finance'
import { today } from './fees/statement'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { RegistrationTools, TicketRoster } from './ticket-roster'
import { beforeEach, expect, it, vi } from 'vitest'
import { DraftContext,createTicketDraftStore,draftValues } from './ticket-draft'
import { useAuth } from '../../auth/auth-context'

import { TicketPurchase, type Purchase } from './TicketPurchase'
import { ticketSheet,workSheet,ticketProgress } from './ticket-tools'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const event={eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID(),assignmentId:crypto.randomUUID(),
  authorityId:crypto.randomUUID(),title:'合成年會',eventAdmin:true,annual:true,paused:false,officeTables:true,liveCount:0}
const code='ABCDEF12-01'
const other='ABCDEF12-02'
const group={id:crypto.randomUUID(),version:crypto.randomUUID(),name:'一組',flight:{outFlight:'H1',outDate:'2027-02-03'},default:true}
const desk={...event,flightChangesEnabled:true,flightGroups:[group],ticketRevision:crypto.randomUUID(),flightRevision:crypto.randomUUID(),batchId:crypto.randomUUID(),until:'',
  rows:[{code,name:'合成甲',englishName:'TEST NAME',mine:false,state:'ready',purchaseBasis:'basis',flightGroup:group,groups:[{family:'北區',home:'一園'},{family:'南區',home:'二園'}]},
    {code:other,name:'合成乙',englishName:'TEST NAME',mine:false,state:'assigned',groups:[{family:'北區',home:'二園'}]}]}
// Each test gets its own fixed expiry, even when the suite takes over a minute.
beforeEach(()=>{desk.until=new Date(Date.now()+60000).toISOString()})

function detailFor(person:{name:string;code:string;state:string;englishName?:string}){
  const status=({ready:'可訂票',assigned:'已交辦',issued:'已出票'} as Record<string,string>)[person.state]
  return {...desk,rows:[person],details:[[person.code,person.name,'TEST','NAME','2000-01-01','男','TW','TESTDOC','TW','2030-01-01','','',status]]}
}
async function setup(parent=false,embedded=false,flightSlot?:HTMLDivElement,segments=false){
  const cooldowns:{ticketDesk?:number}={}
  const profile={id:crypto.randomUUID(),permissions:[],roles:[],annualDesk:true}
  const challenge=vi.fn(async()=>crypto.randomUUID())
  const windows={query:vi.fn().mockResolvedValue({rows:[event]}),desk:vi.fn(),officeView:vi.fn().mockResolvedValue(segments?{...desk,flightSegments:[],usedSegments:[]}:desk)}
  vi.mocked(useAuth).mockReturnValue({status:'authenticated',authorizationStatus:'available',profile,
    refreshProfile:vi.fn().mockResolvedValue(profile),api:{registrationOffice:{challenge}},operationsApi:{windows,registrations:{}}} as unknown as ReturnType<typeof useAuth>)
  const child=<TicketDesk api={windows as never} event={event as never} back={vi.fn()}/>
  function Roster(){
    const [closed,close]=useState(false)
    const access=useOfficeAccess(windows as never,closed?undefined:desk,event,()=>close(true))
    return closed?<button onClick={()=>close(false)}>reopen</button>:<>
      <button onClick={()=>access.verify(()=>{})}>verify roster</button>{child}
    </>
  }
  const {unmount}=render(<OfficeCooldowns.Provider value={cooldowns}><DraftContext.Provider value={createTicketDraftStore()}>{parent?<Roster/>:embedded?<TicketRoster.Provider value={{extras:[],flightSlot}}>{child}</TicketRoster.Provider>:child}</DraftContext.Provider></OfficeCooldowns.Provider>)
  await screen.findByText('合成甲')
  return {...windows,challenge,unmount,profile,cooldowns}
}
it('adds a single return flight in one submission and stays inside the drawer',async()=>{
  const slot=document.createElement('div')
  const api=await setup(false,true,slot,true)
  fireEvent.click(within(slot).getByRole('button',{name:'管理航班'}))
  const panel=within(screen.getByRole('dialog',{name:'管理航班'}))
  fireEvent.click(panel.getByRole('button',{name:'新增回程'}))
  for(const [label,value] of Object.entries({'航班號碼':'MH366','回程日期':'2027-04-08','回程時間':'14:00'}))
    fireEvent.change(panel.getByLabelText(label),{target:{value}})
  expect(panel.getByLabelText('航空公司')).toHaveValue('馬來西亞航空')
  const token=crypto.randomUUID()
  const segment={direction:'back',flight:'MH366',route:'KUL-TPE',zone:'Asia/Kuala_Lumpur',date:'2027-04-08',time:'14:00',airline:'馬來西亞航空'}
  api.officeView.mockResolvedValueOnce({...desk,flightPreview:{token,affected:166,locked:0,unassigned:0}})
    .mockResolvedValueOnce({...desk,flightSegments:[{...segment,id:crypto.randomUUID(),default:true}],usedSegments:[]})
  fireEvent.click(panel.getByRole('button',{name:'新增航班'}))
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(3))
  expect(api.officeView.mock.calls[2][0].ticketDesk).toMatchObject({action:'applyFlight',previewToken:token,flightChange:{kind:'saveSegment',segment}})
  expect(within(screen.getByRole('dialog',{name:'管理航班'})).getByText('MH366')).toBeVisible()
  expect(screen.queryByText(/166/)).toBeNull()
})
it('adds a mixed itinerary inside the drawer using a validated preview and fresh authorization',async()=>{
  const slot=document.createElement('div')
  const api=await setup(false,true,slot)
  fireEvent.click(within(slot).getByRole('button',{name:'管理航班'}))
  const panel=within(screen.getByRole('dialog',{name:'管理航班'}))
  fireEvent.click(panel.getByRole('button',{name:'新增航班'}))
  const flight={outFlight:'BR227',outTime:'09:20',outDate:'2027-04-03',outZone:'Asia/Taipei',outRoute:'TPE-KUL',
    backFlight:'MH366',backTime:'09:20',backDate:'2027-04-08',backZone:'Asia/Kuala_Lumpur',backRoute:'KUL-TPE'}
  const fields={'去程航班':flight.outFlight,'回程航班':flight.backFlight,'去程日期':flight.outDate,
    '回程日期':flight.backDate,'去程時間':flight.outTime,'回程時間':flight.backTime}
  for(const [label,value] of Object.entries(fields))fireEvent.change(panel.getByLabelText(label),{target:{value}})
  expect(panel.getByLabelText('去程航線')).toHaveValue(flight.outRoute)
  expect(panel.getByLabelText('回程時區')).toHaveValue(flight.backZone)
  const token=crypto.randomUUID()
  const added={...group,name:'BR227 / MH366',id:crypto.randomUUID(),default:false,flight}
  api.officeView.mockResolvedValueOnce({...desk,flightPreview:{token,affected:166,locked:38,unassigned:0}})
    .mockResolvedValueOnce({...desk,flightGroups:[group,added]})
  fireEvent.click(panel.getByRole('button',{name:'新增航班'}))
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(3))
  const [,preview,apply]=api.officeView.mock.calls.map(([body])=>body)
  expect(preview.ticketDesk.action).toBe('previewFlight')
  expect(apply.proofId).not.toBe(preview.proofId)
  expect(apply.ticketDesk).toMatchObject({action:'applyFlight',previewToken:token,flightChange:{kind:'upsert',flight}})
  const saved=within(screen.getByRole('dialog',{name:'管理航班'}))
  expect(saved.getByText('長榮航空')).toBeVisible()
  expect(saved.getByText('馬來西亞航空')).toBeVisible()
  expect(screen.queryByText(/影響 166/)).toBeNull()
})

it('keeps flight review in a dialog and cancels back to the manager',async()=>{
  const slot=document.createElement('div')
  const api=await setup(false,true,slot)
  const flight={outFlight:'CI721',outTime:'08:45',outDate:'2027-04-03',outZone:'Asia/Taipei',outRoute:'TPE-KUL',
    backFlight:'CI722',backTime:'14:45',backDate:'2027-04-08',backZone:'Asia/Kuala_Lumpur',backRoute:'KUL-TPE'}
  fireEvent.click(within(slot).getByRole('button',{name:'管理航班'}))
  const panel=within(screen.getByRole('dialog',{name:'管理航班'}))
  fireEvent.click(panel.getByRole('button',{name:'編輯'}))
  for(const [key,value] of Object.entries(flight)){
    fireEvent.change(document.querySelector('input[name="'+key+'"]')!,{target:{value}})
  }
  api.officeView.mockResolvedValueOnce({...desk,flightPreview:{token:crypto.randomUUID(),affected:1,locked:0,unassigned:0}})
  fireEvent.click(panel.getByRole('button',{name:'預覽異動'}))
  const review=within(await screen.findByRole('dialog',{name:'確認航班異動'}))
  expect(review.getByText('CI722')).toBeVisible()
  fireEvent.click(review.getByRole('button',{name:'取消'}))
  expect(await screen.findByRole('dialog',{name:'管理航班'})).toBeVisible()
  expect(api.officeView).toHaveBeenCalledTimes(2)
})
function registrationDesk(officeView:ReturnType<typeof vi.fn>,current=event,officeUntil?:string,flightSettings?:ReturnType<typeof vi.fn>){
  const challenge=vi.fn(async()=>crypto.randomUUID())
  const api={officeView,flightSettings,query:async()=>({rows:[current]})}
  const clock=new OfficeSession()
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge}}} as unknown as ReturnType<typeof useAuth>)
  function Registration(){
    const [slot,setSlot]=useState<HTMLDivElement|null>(null)
    return <RegistrationTools.Provider value={{tickets:true,toolbarSlot:slot}}>
      <div ref={setSlot}/><TicketRoster.Provider value={{extras:[]}}>
        <TicketDesk api={api as never} event={current as never} officeUntil={officeUntil} back={vi.fn()}/>
      </TicketRoster.Provider>
    </RegistrationTools.Provider>
  }
  return {...render(<OfficeClock.Provider value={clock}><Registration/></OfficeClock.Provider>),challenge,clock}
}
function settings(){
  return {kind:'flightSettings',eventId:event.eventId,eventVersion:event.eventVersion,until:desk.until,
    flightChangesEnabled:true,flightGroups:desk.flightGroups.map(g=>({...g,flight:{...g.flight,outRoute:'TPE-KUL',outTime:'11:15',
      outZone:'Asia/Taipei',backZone:'Asia/Kuala_Lumpur',backRoute:'KUL-TPE',backTime:'17:20',backFlight:'JX726',backDate:'2027-04-08'}}))}
}
it('opens immediately, independently loads flights, then enables previews with verified desk revisions',async()=>{
  const list=deferred<typeof desk>()
  const flights=deferred<ReturnType<typeof settings>>()
  const officeView=vi.fn(({ticketDesk:{action}})=>action==='flightSettings'?flights.promise:list.promise)
  registrationDesk(officeView)
  fireEvent.click(screen.getByRole('button',{name:'管理航班'}))
  const panel=within(screen.getByRole('dialog',{name:'管理航班'}))
  expect(panel.queryByText('新增航班')).toBeNull()
  await waitFor(()=>expect(officeView).toHaveBeenCalledTimes(2))
  expect(officeView.mock.calls.map(([body])=>body.ticketDesk)).toContainEqual({action:'flightSettings',flightAware:true})
  expect(new Set(officeView.mock.calls.map(([body])=>body.proofId)).size).toBe(2)
  flights.resolve(settings())
  expect(await panel.findByText('一組')).toBeVisible()
  expect(panel.queryByText(/共 0 人/)).toBeNull()
  fireEvent.click(panel.getByRole('button',{name:'編輯'}))
  expect(panel.getByRole('button',{name:'預覽異動'})).toBeDisabled()
  expect(officeView).toHaveBeenCalledTimes(2)
  list.resolve({...desk,flightGroups:settings().flightGroups})
  await waitFor(()=>expect(panel.getByRole('button',{name:'預覽異動'})).toBeEnabled())
  fireEvent.click(panel.getByRole('button',{name:'取消'}))
  expect(panel.getByText('共 1 人，已鎖定 0 人')).toBeVisible()
  expect(officeView).toHaveBeenCalledTimes(2)
})

it.each([true,false])('prefers the SDK flight settings method and never falls back on denial (allowed=%s)',async allowed=>{
  const list=deferred<typeof desk>()
  const officeView=vi.fn((_body:{ticketDesk:{action:string}})=>list.promise)
  const flightSettings=vi.fn(async()=>{
    if(!allowed)throw {name:'OperationsApiError',status:403}
    return settings()
  })
  registrationDesk(officeView,event,undefined,flightSettings)
  fireEvent.click(screen.getByRole('button',{name:'管理航班'}))
  if(allowed)expect(await screen.findByText('一組')).toBeVisible()
  else await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  const {eventId,eventVersion,authorityId,assignmentId}=event
  expect(flightSettings).toHaveBeenCalledExactlyOnceWith({eventId,eventVersion,authorityId,assignmentId,proofId:expect.any(String)},expect.any(AbortSignal))
  for(const [body] of officeView.mock.calls)expect(body.ticketDesk.action).toBe('list')
})

it('only offers Add after the server confirms an empty group list, with no preview before the full desk',async()=>{
  const list=deferred<Omit<typeof desk,'flightRevision'>&{flightRevision:string}>()
  const officeView=vi.fn(async({ticketDesk:{action}})=>action==='list'?list.promise:{...settings(),flightGroups:[]})
  registrationDesk(officeView)
  expect(screen.queryByRole('button',{name:'新增航班'})).toBeNull()
  fireEvent.click(await screen.findByRole('button',{name:'新增航班'}))
  expect(screen.getByRole('button',{name:'預覽異動'})).toBeDisabled()
  list.resolve({...desk,flightGroups:[],flightRevision:''})
  expect(await screen.findByRole('alert')).toHaveTextContent('無法載入航班人數')
  expect(screen.getByRole('button',{name:'預覽異動'})).toBeDisabled()
  expect(officeView).toHaveBeenCalledTimes(2)
})

it('never starts a paused or unauthorized flight read',()=>{
  const officeView=vi.fn()
  const paused=registrationDesk(officeView,{...event,paused:true})
  expect(screen.getByRole('button',{name:'管理航班'})).toBeDisabled()
  paused.unmount()
  registrationDesk(officeView,{...event,eventAdmin:false})
  expect(screen.queryByRole('button',{name:'管理航班'})).toBeNull()
  expect(officeView).not.toHaveBeenCalled()
})

it('uses the complete list if the settings endpoint is unavailable and never trusts an old event',async()=>{
  const list=deferred<typeof desk>()
  let reads=0
  const officeView=vi.fn(async({ticketDesk:{action}})=>{
    if(action==='list')return list.promise
    if(++reads===1)return {...settings(),eventVersion:crypto.randomUUID(),flightGroups:[]}
    throw {name:'OperationsApiError',status:400}
  })
  registrationDesk(officeView)
  fireEvent.click(screen.getByRole('button',{name:'管理航班'}))
  const panel=within(screen.getByRole('dialog'))
  fireEvent.click(await panel.findByRole('button',{name:'重新載入'}))
  expect(await panel.findByRole('alert')).toHaveTextContent('無法載入航班設定')
  expect(panel.queryByText('新增航班')).toBeNull()
  list.resolve(desk)
  expect(await panel.findByText('共 1 人，已鎖定 0 人')).toBeVisible()
  expect(officeView).toHaveBeenCalledTimes(3)
})

it('prevents stale drafts from previewing automatically when settings differ from the list',async()=>{
  const list=deferred<typeof desk>()
  const officeView=vi.fn(async({ticketDesk:{action}})=>action==='list'?list.promise:settings())
  registrationDesk(officeView)
  fireEvent.click(screen.getByRole('button',{name:'管理航班'}))
  const panel=within(screen.getByRole('dialog'))
  fireEvent.click(await panel.findByRole('button',{name:'編輯'}))
  fireEvent.change(panel.getByLabelText('組別名稱'),{target:{value:'我的草稿'}})
  list.resolve({...desk,flightGroups:[{...group,version:crypto.randomUUID(),name:'新版'}]})
  expect(await panel.findByRole('alert')).toHaveTextContent('新版')
  expect(panel.getByLabelText('組別名稱')).toHaveValue('我的草稿')
  expect(panel.queryByRole('button',{name:'預覽異動'})).toBeNull()
  expect(officeView).toHaveBeenCalledTimes(2)
})

it('revokes access immediately and ignores a late settings response',async()=>{
  const list=deferred<typeof desk>()
  const flights=deferred<ReturnType<typeof settings>>()
  const officeView=vi.fn(({ticketDesk:{action}})=>action==='list'?list.promise:flights.promise)
  registrationDesk(officeView)
  fireEvent.click(screen.getByRole('button',{name:'管理航班'}))
  await waitFor(()=>expect(officeView).toHaveBeenCalledTimes(2))
  list.reject({name:'OperationsApiError',status:403})
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  await act(async()=>flights.resolve(settings()))
  expect(screen.queryByRole('button',{name:'管理航班'})).toBeNull()
  expect(officeView).toHaveBeenCalledTimes(2)
})

it('keeps edits through renewals and clears the drawer at office expiry',async()=>{
  vi.useFakeTimers()
  const revision=crypto.randomUUID()
  let lists=0
  const officeView=vi.fn(async({ticketDesk:{action}})=>{
    if(action==='flightSettings')return settings()
    return {...desk,until:new Date(Date.now()+30000).toISOString(),flightRevision:++lists>=3?revision:desk.flightRevision}
  })
  const page=registrationDesk(officeView,event,new Date(Date.now()+38000).toISOString())
  const advance=(ms:number)=>act(async()=>{await vi.advanceTimersByTimeAsync(ms)})
  try{
    await advance(1)
    fireEvent.click(screen.getByRole('button',{name:'管理航班'}))
    fireEvent.click(screen.getByRole('button',{name:'編輯'}))
    fireEvent.change(screen.getByLabelText('組別名稱'),{target:{value:'草稿'}})
    await advance(15000)
    expect(screen.getByLabelText('組別名稱')).toHaveValue('草稿')
    expect(screen.getByRole('button',{name:'預覽異動'})).toBeEnabled()
    await advance(15000)
    expect(lists).toBe(3)
    expect(screen.getByRole('button',{name:'預覽異動'})).toBeDisabled()
    fireEvent.click(screen.getByRole('button',{name:'重新載入'}))
    await advance(1)
    expect(screen.getByLabelText('組別名稱')).toHaveValue('草稿')
    expect(screen.getByRole('button',{name:'返回核對'})).toBeEnabled()
    await advance(8000)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button',{name:'管理航班'})).toBeNull()
  }finally{
    page.unmount()
    vi.useRealTimers()
  }
})

it('recovers a flight draft after conflict, then requires a fresh preview and explicit apply',async()=>{
  const token=crypto.randomUUID()
  const current={...desk,flightGroups:settings().flightGroups,flightRevision:crypto.randomUUID()}
  let first=true
  const officeView=vi.fn(async({ticketDesk:{action}})=>{
    if(action==='flightSettings')return settings()
    if(action==='previewFlight'){
      if(first){first=false;throw {name:'OperationsApiError',status:409}}
      return {...current,flightPreview:{token,affected:1,locked:0,unassigned:0}}
    }
    return first?{...desk,flightGroups:settings().flightGroups}:current
  })
  const {clock}=registrationDesk(officeView)
  const reads=vi.spyOn(clock,'recordRead')
  fireEvent.click(screen.getByRole('button',{name:'管理航班'}))
  fireEvent.click(await screen.findByRole('button',{name:'編輯'}))
  fireEvent.change(screen.getByLabelText('組別名稱'),{target:{value:'草稿'}})
  fireEvent.click(screen.getByRole('button',{name:'預覽異動'}))
  fireEvent.click(await screen.findByRole('button',{name:'重新載入'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'預覽異動'})).toBeEnabled())
  expect(screen.getByLabelText('組別名稱')).toHaveValue('草稿')
  fireEvent.click(screen.getByRole('button',{name:'預覽異動'}))
  const apply=within(await screen.findByRole('dialog',{name:'確認航班異動'})).getByRole('button',{name:'儲存航班'})
  const actions=()=>officeView.mock.calls.map(([body])=>body.ticketDesk).filter(command=>!['list','flightSettings'].includes(command.action))
  expect(actions()).toMatchObject([{action:'previewFlight',flightRevision:desk.flightRevision},{action:'previewFlight',flightRevision:current.flightRevision}])
  reads.mockClear()
  fireEvent.click(apply)
  await screen.findByText('已儲存')
  expect(reads).not.toHaveBeenCalled()
  expect(actions()).toHaveLength(3)
  expect(actions()[2]).toMatchObject({action:'applyFlight',flightRevision:current.flightRevision,ticketRevision:desk.ticketRevision,previewToken:token,operationId:expect.any(String)})
})

it('opens flight management from the annual navigation without sending a command',async()=>{
  const slot=document.createElement('div')
  const api=await setup(false,true,slot)
  fireEvent.click(within(slot).getByRole('button',{name:'管理航班'}))
  const panel=within(screen.getByRole('dialog',{name:'管理航班'}))
  fireEvent.click(panel.getByRole('button',{name:'編輯'}))
  expect(panel.getByText('編輯航班 · 一組')).toHaveFocus()
  expect(panel.queryByRole('button',{name:'新增航班'})).toBeNull()
  fireEvent.click(panel.getByRole('button',{name:'取消'}))
  expect(panel.getByRole('button',{name:'編輯'})).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'關閉'}))
  expect(api.officeView).toHaveBeenCalledTimes(1)
  const refine=screen.getByRole('button',{name:'篩選與排序'})
  fireEvent.click(refine)
  expect(refine).toHaveAttribute('aria-expanded','true')
  fireEvent.click(refine)
  expect(refine).toHaveAttribute('aria-expanded','false')
})

it('distinguishes a pending ticket search from no matches and returns focus on clear',async()=>{
  await setup(false,true)
  const input=screen.getByLabelText('搜尋機票')
  fireEvent.change(input,{target:{value:'找不到'}})
  expect(screen.getByText('搜尋中…')).toBeVisible()
  expect(await screen.findByText('目前沒有符合的人員。')).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'清除搜尋'}))
  expect(input).toHaveFocus()
  expect(input).toHaveValue('')
  expect(await screen.findByText('合成甲')).toBeVisible()
})

it('persists only known ticket column labels and restores the default table',async()=>{
  const key='hhc.admin.annual.ticket.hidden.v1'
  localStorage.setItem(key,JSON.stringify(['付款資訊','unknown']))
  try{
    await setup(false,true)
    const heads=()=>Array.from(document.querySelectorAll('.annual-ticket-grid th'),e=>e.textContent)
    expect(heads()).not.toContain('付款人')
    expect(screen.queryByRole('button',{name:/欄位/})).toBeNull()
    await userEvent.click(screen.getByRole('button',{name:'更多'}))
    await userEvent.click(await screen.findByRole('menuitem',{name:'欄位 · 1 隱藏'}))
    fireEvent.click(screen.getByLabelText('購票平台／訂單'))
    expect(heads()).not.toContain('購票平台／訂單')
    expect(localStorage.getItem(key)).toBe(JSON.stringify(['付款資訊','平台／訂單']))
    fireEvent.click(screen.getByText('恢復預設'))
    expect(heads()).toHaveLength(12)
    expect(localStorage.getItem(key)).toBe('[]')
  }finally{localStorage.removeItem(key)}
})
it('keeps one annual ticket grid before and after a mixed split purchase',async()=>{
  const api=await setup(false,true)
  const headers=()=>Array.from(document.querySelectorAll('.annual-ticket-grid thead th'),e=>e.querySelector('button span')?.textContent??e.textContent)
  const expected=['','乘客','護照英文姓','護照英文名','航班','購票狀態','購票日期','付款人','票款 (NT$)','訂位代號／票號','購票平台／訂單','操作']
  expect(headers()).toEqual(expected)
  expect(screen.queryByText('TEST NAME')).toBeNull()
  const purchase={order:'O-0001',payer:'office',amount:300,date:'2025-01-01',ref:'T-0001',revision:crypto.randomUUID(),platform:'Trip.com',platformOrder:'SAMPLE-001',bookingCode:'GROUP1',lines:[{code,leg:'out',amount:100,ticketNumber:'000123'},{code,leg:'back',amount:200,bookingCode:'LOCAL2',ticketNumber:'000456'}]}
  api.officeView.mockResolvedValueOnce({...desk,rows:[{...desk.rows[0],state:'issued',paid:true,englishName:'SINGLE NAME',
    passportSurname:'',passportGivenNames:'SINGLE NAME',passportNameBlank:'family'},...desk.rows.slice(1)],purchases:[purchase]})
  fireEvent.click(screen.getByRole('button',{name:'重新查詢'}))
  expect((await screen.findByText('LOCAL2')).closest('button')).toHaveTextContent('000456')
  expect(screen.getByText('GROUP1').closest('button')).toHaveTextContent('000123')
  expect(headers()).toEqual(expected)
  expect(screen.getAllByText('合成甲')).toHaveLength(1)
  expect(screen.getByText('合成甲').closest('td')).toHaveAttribute('rowspan','2')
  const row=screen.getByText('合成甲').closest('tr')!
  expect(row.cells[1]).not.toHaveTextContent('SINGLE NAME')
  expect(row.cells[2]).toHaveTextContent('—')
  expect(row.cells[3]).toHaveTextContent('SINGLE NAME')
  const passenger=screen.getByRole('button',{name:'乘客'})
  fireEvent.click(passenger)
  await waitFor(()=>expect(passenger.closest('th')).toHaveAttribute('aria-sort','ascending'))
  expect(screen.getByText('合成甲').closest('tbody')?.rows).toHaveLength(2)
  const toggle=screen.getByText(/展開購票資料/)
  fireEvent.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded','true')
  expect(api.officeView).toHaveBeenCalledTimes(2)
})

it.each([true,false])('checks passport before embedded booking, matching=%s',async matching=>{
  const api=await setup(false,true)
  const response=detailFor(desk.rows[0])
  if(!matching)response.details[0][2]='OTHER'
  let finish!:(value:typeof response)=>void
  api.officeView.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
  fireEvent.click(within(screen.getByText('合成甲').closest('tr') as HTMLElement).getByText('開始訂票'))
  await screen.findByText('正在讀取護照資料')
  expect(within(screen.getByRole('dialog')).queryByText('登記購票')).toBeNull()
  await waitFor(()=>expect(finish).toBeDefined())
  await act(async()=>finish(response))
  if(matching)expect(await within(screen.getByRole('dialog')).findByText('登記購票')).toBeEnabled()
  else {
    await screen.findByText(/查詢失敗/)
    expect(screen.queryByText('TESTDOC')).toBeNull()
    expect(screen.queryByText('登記購票')).toBeNull()
  }
  expect(api.officeView).toHaveBeenCalledTimes(2)
})

it('starts the booking only after confirming the current passenger and batch',async()=>{
  const api=await setup(false,true)
  api.officeView.mockResolvedValueOnce(detailFor(desk.rows[0]))
  fireEvent.click(within(screen.getByText('合成甲').closest('tr') as HTMLElement).getByText('開始訂票'))
  const confirmed=await within(await screen.findByRole('dialog')).findByRole('button',{name:'確認開始訂票'})
  expect(api.officeView.mock.calls.map(([body])=>body.ticketDesk.action)).toEqual(['list','detail'])
  api.officeView.mockResolvedValueOnce({...desk,rows:[{...desk.rows[0],state:'assigned'},...desk.rows.slice(1)]})
  fireEvent.click(confirmed)
  await waitFor(()=>expect(api.officeView).toHaveBeenNthCalledWith(3,expect.objectContaining({
    ticketDesk:expect.objectContaining({action:'claim',codes:[code],batchId:desk.batchId,ticketRevision:desk.ticketRevision}),
  }),expect.any(AbortSignal)))
})

it('opens an event manager session and never fetches the roster',async()=>{
  const api=await setup()
  expect(api.desk).not.toHaveBeenCalled()
  expect(api.challenge).toHaveBeenCalledWith(expect.objectContaining({assignmentId:event.assignmentId,action:'tickets'}),expect.anything())
  expect(document.body.textContent).not.toMatch(/費用|下載|場次設定|一般審核|查閱乘客|完整名冊/)
  expect(screen.queryByRole('button',{name:/家族/})).toBeNull()
  await selectItem(/家園/,/二園/)
  expect(screen.getByText('合成甲')).toBeVisible()
  expect(screen.getByText('合成乙')).toBeVisible()
  fireEvent.click(screen.getByRole('checkbox',{name:/合成乙/}))
  expect(screen.getByText('查詢原交易')).toBeEnabled()
  expect(screen.queryByText('核實出票')).toBeNull()
  act(()=>window.dispatchEvent(new Event('pagehide')))
  expect(screen.queryByText('合成乙')).toBeNull()
})
it('checks uncertain purchases by operation ID without replay',async()=>{
  const api=await setup()
  fireEvent.click(screen.getByRole('checkbox',{name:/合成甲/}))
  api.officeView.mockResolvedValueOnce({...desk,purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001'})
  fireEvent.click(screen.getByText('登記購票'))
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'200'}})
  api.officeView.mockRejectedValueOnce(new Error())
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  fireEvent.click(await screen.findByText('查詢原操作'))
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(4))
  const command=api.officeView.mock.calls[2][0].ticketDesk
  expect(command).toMatchObject({action:'charge',completeBooking:true,batchId:desk.batchId,codes:[code]})
  expect(api.officeView.mock.calls[3][0].ticketDesk).toMatchObject({action:'status',operationId:command.operationId})
  expect(api.challenge).toHaveBeenCalledTimes(4)
})
it('uses the same form for historical purchases and splits the charge across passengers',()=>{
  const save=vi.fn()
  render(<TicketPurchase names={new Map([[code,'合成甲']])} nextRef="T-0001" nextOrder="O-0001" codes={[code,other]} save={save}/>)
  expect(screen.queryByText(/進階帳務設定/)).toBeNull()
  fireEvent.click(screen.getByLabelText('辦公室付款'))
  fireEvent.change(screen.getByLabelText('金額'),{target:{value:'201'}})
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  const purchase=save.mock.calls[0][0]
  expect(purchase).toMatchObject({ref:'T-0001',order:'O-0001',payer:'office',purchaseDate:today(),amount:201,
    lines:[{code,amount:101,ticketNumber:''},{code:other,amount:100,ticketNumber:''}]})
  const xml=ticketSheet([{...purchase,platformOrder:'=<tag>',bookingCode:'00123',notes:'內部備註'}])
  expect(xml).toContain('ss:Type="String">00123')
  expect(xml).toContain('=&lt;tag&gt;')
  expect(xml).not.toMatch(/Formula|內部備註|undefined/)
})

it('blocks an overlapping purchase and allows the remaining leg',async()=>{
  const save=vi.fn()
  const revision=crypto.randomUUID()
  render(<TicketPurchase names={new Map()} nextRef="T-0002" nextOrder="O-0002" codes={[code]} save={save}
    history={[{revision,ref:'T-0001',order:'O-0001',payer:'office',date:'2026-11-01',amount:200,lines:[{code,leg:'out',amount:200}]}]}/>)
  fireEvent.change(screen.getByLabelText('金額'),{target:{value:'201'}})
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  expect(save).not.toHaveBeenCalled()
  expect(screen.getByText('儲存購票紀錄')).toBeDisabled()
  expect(screen.getByRole('alert')).toHaveTextContent('此航段已登記購票')
  await selectItem(/航段/,/回程$/,'去回程')
  expect(screen.getByText('儲存購票紀錄')).toBeEnabled()
  await selectItem(/航段/,/^去程/)
  expect(screen.getByText('儲存購票紀錄')).toBeDisabled()
  expect(save).not.toHaveBeenCalled()
})

it('remembers only the operation ID before sending and requires checking before dismissal',async()=>{
  const api=await setup()
  fireEvent.click(screen.getByRole('checkbox',{name:/合成甲/}))
  api.officeView.mockResolvedValueOnce({...desk,purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001'})
  fireEvent.click(screen.getByText('登記購票'))
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'200'}})
  api.officeView.mockImplementationOnce(()=>new Promise(()=>{}))
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(3))
  const id=api.officeView.mock.calls[2][0].ticketDesk.operationId
  expect(Object.values(sessionStorage)).toContain(id)
  expect(JSON.stringify(sessionStorage)).not.toContain(code)
  act(()=>window.dispatchEvent(new Event('pagehide')))
  api.unmount()
  render(<DraftContext.Provider value={createTicketDraftStore()}><TicketDesk api={api as never} event={event as never} back={vi.fn()}/></DraftContext.Provider>)
  await screen.findByText(id)
  expect(screen.queryByText(/清除提示/)).toBeNull()
  api.officeView.mockResolvedValueOnce({...desk,completed:false})
  fireEvent.click(screen.getByText('查詢原操作'))
  fireEvent.click(await screen.findByText(/已與主管核對/))
  expect(Object.values(sessionStorage)).not.toContain(id)
  expect(api.officeView.mock.calls[3][0].ticketDesk).toMatchObject({action:'status',operationId:id})
})
it('lists all ticket segments, protects administrative notes, and sends changed files back for review',async()=>{
  const api=await setup()
  const purchase={ref:'T-0001',order:'O-0001',payer:'office',amount:501,date:'2026-01-01',platformOrder:'ORDER1',
    lines:[{code,leg:'out',amount:501,ticketNumber:'0004321'}]}
  api.officeView.mockResolvedValueOnce({...desk,
    rows:[{...desk.rows[0],state:'assigned',mine:true,englishName:'CHEN TEST'},
      {...desk.rows[1],state:'blocked',changed:true,englishName:'CHANG TEST'}],
    notes:[{id:'1',code:other,text:'同工可見',worksheet:true},{id:'2',code:other,text:'PRIVATE'}],
    purchases:[purchase,{...purchase,ref:'T-0002',lines:[{code,leg:'back',amount:500,ticketNumber:'0004322'}]},
      {...purchase,ref:'T-0003',lines:[{code:other,leg:'out',amount:123,ticketNumber:'0004323'}]}]})
  fireEvent.click(screen.getByText('重新查詢'))
  await screen.findByText('需處理',{selector:'.status-badge'})
  expect(screen.queryByText('CHEN TEST')).toBeNull()
  const assigned=detailFor({...desk.rows[0],state:'assigned',englishName:'CHEN TEST'})
  assigned.details[0].splice(2,2,'CHEN','TEST')
  api.officeView.mockResolvedValueOnce(assigned)
  fireEvent.click(screen.getByText('合成甲'))
  await screen.findByRole('dialog')
  expect(screen.getAllByText(/NT\$/,{selector:'h4'})).toHaveLength(2)
  expect(screen.getByText(/0004321/)).toBeVisible()
  expect(screen.getByText(/0004322/)).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'關閉'}))
  fireEvent.click(screen.getByText('合成乙'))
  expect(await screen.findByText(/0004323/)).toBeVisible()
  expect(screen.getAllByText('CHANG TEST')[0]).toBeVisible()
  expect(screen.getByText('同工可見')).toBeVisible()
  expect(screen.queryByText('編輯紀錄')).toBeNull()
  expect(screen.getByText('請回總覽核對最新資料後再登記購票。')).toBeVisible()
  expect(document.body.textContent).not.toMatch(/PRIVATE|下載|查無可見交易/)
  expect(screen.getByRole('dialog')).toHaveAttribute('data-sentry-block')
  await userEvent.click(screen.getByRole('button',{name:'關閉'}))
  fireEvent.click(screen.getByRole('checkbox',{name:/合成甲/}))
  expect(screen.queryByText('登記購票')).toBeNull()
})
it('offers only selected passengers, office and valid external payers to operators',()=>{
  render(<TicketPurchase names={new Map([[code,'甲'],[other,'乙']])} codes={[code]} save={vi.fn()}/>)
  expect(screen.getByLabelText("本人刷卡")).toBeChecked()
  expect(screen.getByLabelText("辦公室付款")).not.toBeChecked()
  expect(screen.queryByText("搜尋其他報名者")).toBeNull()
  fireEvent.click(screen.getByLabelText("由其他人付款"))
  const payer=screen.getByLabelText('代墊人代號')
  fireEvent.change(payer,{target:{value:other}})
  expect(payer).toBeInvalid()
  fireEvent.change(payer,{target:{value:'P-1234'}})
  expect(payer).toBeValid()
})
it('joins only the exact code for the authorized Excel reconciliation',()=>{
  const xml=ticketSheet([{date:'2026-01-01',ref:'T-0001',order:'O-0001',payer:'office',amount:400,
    lines:[{code,leg:'both',amount:400,ticketNumber:'001122'}]}],
    [{code:other,name:'旁人',state:'issued',mine:false},
      {code,name:'本人',state:'issued',mine:false,englishName:'LIN TEST',age:10,groups:[{family:'合成家族',home:'合成家園'}]}])
  expect(xml).toContain('ss:Type="Number">400</Data>')
  expect(xml).toContain('ss:Type="String">001122</Data>')
  expect(xml).not.toContain('旁人')
  for(const cell of ['本人','合成家園','10','已購票','400','LIN TEST','001122'])expect(xml).toContain('>'+cell+'</Data>')
})

function setupManager(ticketRevision?:string){
  const manager={...event,globalAdmin:true,ticketOperator:false,assignmentId:undefined,canExportTickets:true}
  const accountId=crypto.randomUUID()
  const result={...desk,ticketRevision,transferCandidates:[{userId:accountId,assignmentId:event.assignmentId,displayName:'合成主管'}],purchases:[]}
  const officeView=vi.fn().mockResolvedValue(result)
  const api={officeView,query:vi.fn().mockResolvedValue({rows:[manager]})}
  vi.mocked(useAuth).mockReturnValue({profile:{id:crypto.randomUUID()},api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  render(<TicketDesk api={api as never} event={manager as never} back={vi.fn()} allowExport/>)
  return {officeView,accountId,query:api.query}
}

it('refuses a retired operator even when an old summary grants ticket access',()=>{
  const api={officeView:vi.fn()}
  vi.mocked(useAuth).mockReturnValue({profile:{id:crypto.randomUUID()}} as never)
  render(<TicketDesk api={api as never} event={{...event,eventAdmin:false,ticketOperator:true} as never} back={vi.fn()}/>)
  expect(screen.queryByText('查詢機票名單')).toBeNull()
  expect(api.officeView).not.toHaveBeenCalled()
})
it('limits downloads to reconciliation',async()=>{
  const {officeView}=setupManager(crypto.randomUUID())
  await screen.findByText('匯出與對帳')
  officeView.mockResolvedValueOnce({...desk,purchases:[{ref:'T-0001',order:'O-0001',payer:'office',date:'2026-01-01',amount:500,lines:[{code,leg:'both',amount:500}]}]})
  fireEvent.click(screen.getByText('匯出與對帳'))
  expect(await screen.findByText('匯出 Excel')).toBeVisible()
  expect(screen.getByRole('table')).toHaveTextContent('500')
  expect(screen.queryByLabelText('搜尋機票')).toBeNull()
})

it.each([crypto.randomUUID(),undefined])('requires the current flight revision %s when recording a charge',async ticketRevision=>{
  const api=await setup()
  const assigned={...desk,rows:[{...desk.rows[0],mine:true,state:'assigned'}],purchases:[],
    nextRef:'T-0001',nextOrder:'O-0001',ticketRevision:crypto.randomUUID()}
  api.officeView.mockResolvedValueOnce(assigned).mockResolvedValueOnce({...assigned,ticketRevision,selectedPurchases:[]})
  fireEvent.click(screen.getByText('重新查詢'))
  await waitFor(()=>expect(screen.queryByText('合成乙')).toBeNull())
  fireEvent.click(screen.getByRole('checkbox',{name:/合成甲/}))
  fireEvent.click(screen.getByText('登記購票'))
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'500'}})
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  if(!ticketRevision){
    expect(await screen.findByText('票務版本已失效，請重新查詢。')).toBeVisible()
    expect(api.officeView).toHaveBeenCalledTimes(3)
    return
  }
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(4))
  expect(api.officeView.mock.calls[3][0].ticketDesk).toMatchObject({action:'charge',completeBooking:true,ticketRevision,codes:[code]})
})

it.each([
  ['assigned','待購票 · 需處理'],
  ['issued','已購票 · 需處理'],
  [undefined,'需處理']
] as const)('preserves %s progress in blocked rows and reconciliation without enabling booking or issuance',async(bookingState,label)=>{
  const api=await setup()
  const row={code,name:'合成甲',mine:true,state:'blocked' as const,bookingState}
  api.officeView.mockResolvedValueOnce({...desk,rows:[row]})
  fireEvent.click(screen.getByText('重新查詢'))
  expect(await screen.findByText(label,{selector:'span'})).toBeVisible()
  fireEvent.click(screen.getByRole('checkbox',{name:/合成甲/}))
  expect(document.body.textContent).not.toMatch(/開始訂票|查閱乘客資料|核實出票/)
  expect(!!screen.queryByText('查詢原交易')).toBe(bookingState==='issued')
  const xml=ticketSheet([{ref:'T-0001',order:'O-0001',date:'2026-01-01',payer:'office',amount:100,
    lines:[{code,leg:'both',amount:100}]}],[row])
  expect(xml).toContain('>'+label+'</Data>')
})

it.each(['manager','owner','other'])('includes issued follow-ups in both filters and shares transaction access with %s',async role=>{
  const manager=role==='manager'
  const summary={...event,globalAdmin:manager,ticketOperator:!manager,assignmentId:manager?undefined:event.assignmentId}
  const row={code,name:'合成甲',mine:role==='owner',state:'blocked',bookingState:'issued'}
  const purchase={ref:'T-0001',order:'O-0001',date:'2026-01-01',payer:'office',amount:100,
    revision:crypto.randomUUID(),lines:[{code,leg:'both',amount:100}]}
  const result={...desk,rows:[row,desk.rows[1]],purchases:[purchase],ticketRevision:crypto.randomUUID()}
  const officeView=vi.fn().mockResolvedValueOnce(result).mockResolvedValueOnce({...result,selectedPurchases:[purchase]})
  const api={officeView,query:vi.fn().mockResolvedValue({rows:[summary]})}
  vi.mocked(useAuth).mockReturnValue({profile:{id:crypto.randomUUID()},api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  render(<TicketDesk api={api as never} event={summary as never} back={vi.fn()}/>)
  await screen.findByText('已購票 · 需處理')
  for(const name of [/需處理 1/,/已購票 1/]){
    fireEvent.click(screen.getByRole('button',{name}))
    expect(screen.getByText('已購票 · 需處理')).toBeVisible()
    await waitFor(()=>expect(screen.queryByText('合成乙')).toBeNull())
  }
  const select=screen.getByRole('checkbox',{name:/合成甲/})
  expect(select).toBeEnabled()
  fireEvent.click(select)
  fireEvent.click(screen.getByText('查詢原交易'))
  await waitFor(()=>expect(officeView).toHaveBeenCalledTimes(2))
  fireEvent.click(await screen.findByText('合成甲'))
  fireEvent.click(await screen.findByText('編輯紀錄'))
  expect(screen.getByLabelText('電子機票編號')).toBeEnabled()
  expect(screen.queryByText('交易日')).toBeNull()
  fireEvent.click(screen.getByText('取消'))
  expect(screen.queryByText('登記購票')).toBeNull()
  expect(screen.queryByText(/進階帳務設定/)).toBeNull()
})

it('checks an assigned passenger before opening a single charge and keeps dates together by default',async()=>{
  const api=await setup()
  const current={...desk,purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001',ticketRevision:crypto.randomUUID()}
  api.officeView.mockResolvedValue(current)
  fireEvent.click(screen.getAllByText('登記購票')[1])
  await screen.findByLabelText('金額')
  expect(api.officeView.mock.calls[1][0].ticketDesk).toMatchObject({action:'charges',codes:[other]})
  expect(screen.queryByText('平分本筆')).toBeNull()
  expect(screen.queryByLabelText('分攤金額')).toBeNull()
  expect(screen.queryByLabelText('交易編號')).toBeNull()
  fireEvent.change(screen.getByLabelText('金額'),{target:{value:'12629'}})
  api.officeView.mockResolvedValueOnce({...current,rows:current.rows.map(r=>r.code===other?{...r,state:'issued',paid:true}:r)})
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  expect(await screen.findByText('已登記購票')).toBeVisible()
  expect(screen.queryByRole('button',{name:'完成訂票'})).toBeNull()
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(3))
  expect(api.officeView.mock.calls[2][0].ticketDesk.purchase).toMatchObject({date:today(),purchaseDate:today(),payer:other,amount:12629,lines:[{code:other,amount:12629}]})
})

it('does not open a new charge when another operator has just recorded one',async()=>{
  const api=await setup()
  const purchase={ref:'T-0001',order:'O-0001',payer:'office',amount:100,date:'2025-01-01',
    revision:crypto.randomUUID(),lines:[{code:other,amount:100,leg:'both'}]}
  api.officeView.mockResolvedValueOnce({...desk,purchases:[purchase],selectedPurchases:[purchase]})
  fireEvent.click(screen.getAllByText('登記購票')[1])
  expect(await screen.findByText('交易或乘客資料已變更，請重新核對。')).toBeVisible()
  expect(screen.queryByText('儲存購票紀錄')).toBeNull()
  expect(api.officeView).toHaveBeenCalledTimes(2)
})

it('shows ticket identifiers as plain text without reading passports or offering copy actions in records',async()=>{
  const api=await setup()
  const purchase={order:'O-0001',payer:'office',amount:100,date:'2025-01-01',ref:'T-0001',revision:crypto.randomUUID(),
    bookingCode:'ABC123',lines:[{code,amount:100,leg:'both',ticketNumber:'123-0000000000'}]}
  api.officeView.mockResolvedValueOnce({...desk,rows:[{...desk.rows[0],englishName:'TEST NAME',state:'issued',paid:true}],purchases:[purchase]})
  fireEvent.click(screen.getByText('重新查詢'))
  await screen.findByText('已購票',{selector:'.status-badge'})
  fireEvent.click(screen.getByText('查看紀錄'))
  const record=within(await screen.findByRole('dialog'))
  for(const text of ['TEST NAME','ABC123','123-0000000000'])expect(record.getByText(text)).toBeVisible()
  expect(record.queryByRole('button',{name:/複製/})).toBeNull()
  expect(api.officeView).toHaveBeenCalledTimes(2)
})

it('rechecks the full order before opening a ticket number update',async()=>{
  const api=await setup()
  const order={order:'O-0001',payer:'office',amount:100,date:'2025-01-01'}
  const purchases=[code,other].map((c,i)=>({...order,ref:'T-000'+(i+1),revision:crypto.randomUUID(),lines:[{code:c,amount:100,leg:'both'}]}))
  const result={...desk,rows:desk.rows.map(r=>({...r,state:'issued'})),purchases}
  api.officeView.mockResolvedValueOnce(result).mockResolvedValueOnce({...result,selectedPurchases:purchases})
  fireEvent.click(screen.getByText('重新查詢'))
  await screen.findAllByText('已購票',{selector:'.status-badge'})
  fireEvent.click(screen.getAllByText('查看紀錄')[0])
  fireEvent.click(await screen.findByText('編輯紀錄'))
  expect(await screen.findByLabelText('電子機票編號')).toBeEnabled()
  expect(api.officeView.mock.calls[2][0].ticketDesk).toMatchObject({action:'charges',codes:[code,other]})
  expect(screen.getByLabelText('金額')).toHaveAttribute('readonly')
})

it('registers a group from ready with one atomic charge after a read-only lookup',async()=>{
  const api=await setup()
  const current={...desk,rows:desk.rows.map(r=>({...r,state:'ready',flightGroup:group,purchaseBasis:r.code})),purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001'}
  api.officeView.mockResolvedValue(current)
  fireEvent.click(screen.getByText('重新查詢'))
  await waitFor(()=>expect(screen.getAllByText('登記購票')).toHaveLength(2))
  for(const el of screen.getAllByRole('checkbox',{name:/合成/}))fireEvent.click(el)
  expect(document.body.textContent).not.toMatch(/開始訂票|核對訂票乘客/)
  fireEvent.click(screen.getByText('登記購票'))
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'201'}})
  expect(screen.getByPlaceholderText('2 人合計（NT$）')).toHaveValue(201)
  expect(screen.getByText(/2 人合計 NT\$ 201/)).toBeVisible()
  expect(screen.getByLabelText('共用訂位代號（PNR）')).toBeEnabled()
  fireEvent.click(screen.getByLabelText('辦公室付款'))
  expect(api.officeView.mock.calls.map(([b])=>b.ticketDesk.action)).toEqual(['list','list','charges'])
  api.officeView.mockResolvedValueOnce({...current,rows:current.rows.map(r=>({...r,state:'issued',paid:true}))})
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  expect(await screen.findByText('已登記購票')).toBeVisible()
  expect(api.officeView.mock.calls[3][0].ticketDesk).toMatchObject({action:'charge',completeBooking:true,codes:[code,other],batchId:desk.batchId,purchase:{lines:[{code,amount:101},{code:other,amount:100}]}})
})

it('recovers a rejected concurrent purchase with fresh defaults and no automatic write',async()=>{
  const api=await setup()
  const current={...desk,purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001',ticketRevision:crypto.randomUUID()}
  api.officeView.mockResolvedValue(current)
  fireEvent.click(screen.getAllByText('登記購票')[1])
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'12629'}})
  fireEvent.change(screen.getByLabelText('電子機票編號'),{target:{value:'0012300'}})
  api.officeView.mockRejectedValueOnce({name:'OperationsApiError',status:409})
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  const resume=await screen.findByText('繼續未完成的登記')
  api.officeView.mockResolvedValue({...current,nextRef:'T-0002',nextOrder:'O-0002'})
  fireEvent.click(resume)
  expect(await screen.findByLabelText('金額')).toHaveValue(12629)
  expect(screen.getByLabelText('電子機票編號')).toHaveValue('0012300')
  expect(screen.queryByLabelText('交易編號')).toBeNull()
  expect(api.officeView.mock.calls.at(-1)?.[0].ticketDesk.action).toBe('charges')
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  await waitFor(()=>expect(api.officeView.mock.calls.at(-1)?.[0].ticketDesk.purchase).toMatchObject({ref:'T-0002',order:'O-0002'}))
})
it.each([false,true])('rechecks a hidden draft before restoring it, changed revision %s',async changed=>{
  const api=await setup()
  const current={...desk,purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001',ticketRevision:crypto.randomUUID()}
  api.officeView.mockResolvedValue(current)
  fireEvent.click(screen.getAllByText('登記購票')[1])
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'12629'}})
  fireEvent.change(screen.getByLabelText('電子機票編號'),{target:{value:'0012300'}})
  const hidden=vi.spyOn(document,'hidden','get')
  try{
    hidden.mockReturnValue(true)
    act(()=>document.dispatchEvent(new Event('visibilitychange')))
    expect(screen.queryByLabelText('金額')).toBeNull()
    expect(JSON.stringify(sessionStorage)).not.toContain('0012300')
    hidden.mockReturnValue(false)
    api.officeView.mockResolvedValue({...current,nextRef:'T-0002',nextOrder:'O-0002',ticketRevision:changed?crypto.randomUUID():current.ticketRevision})
    act(()=>document.dispatchEvent(new Event('visibilitychange')))
    if(!changed){
      fireEvent.click(await screen.findByText('查詢機票名單'))
      await screen.findByText('合成甲')
      api.officeView.mockRejectedValueOnce(new Error('connection lost'))
      fireEvent.click(screen.getByText('繼續未完成的登記'))
      await screen.findByText('查詢失敗，請確認場次、權限及資料版本後再試。')
    }
    fireEvent.click(await screen.findByText('繼續未完成的登記'))
    if(changed){
      expect(await screen.findByText('交易或乘客資料已變更，請重新核對。')).toBeVisible()
      expect(screen.queryByLabelText('金額')).toBeNull()
    }else{
      expect(await screen.findByLabelText('金額')).toHaveValue(12629)
      expect(screen.getByLabelText('電子機票編號')).toHaveValue('0012300')
      expect(screen.queryByLabelText('交易編號')).toBeNull()
      expect(screen.queryByLabelText('內部訂單')).toBeNull()
    }
    expect(api.officeView.mock.calls.at(-1)?.[0].ticketDesk).toMatchObject({action:'charges',codes:[other]})
  }finally{hidden.mockRestore()}
})
it('opens read-only details for the exact roster code without starting it',async()=>{
  const api=await setup()
  render(<TicketDesk api={api as never} event={event as never} focusCode={code} back={vi.fn()}/>)
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(3))
  expect(api.officeView.mock.calls.map(([q])=>q.ticketDesk.action)).toEqual(['list','list','detail'])
})

it('opens personal notes in one drawer without asking for a visibility level',async()=>{
  const api=await setup()
  api.unmount()
  const back=vi.fn()
  const clock=new OfficeSession()
  clock.start()
  for(let i=0;i<6;i++)clock.recordRead()
  expect(clock.nextAutomaticRead()).toBeGreaterThan(0)
  render(<OfficeClock.Provider value={clock}><TicketDesk api={api as never} event={event as never} person={code} back={back}/></OfficeClock.Provider>)
  const panel=within(await screen.findByRole('dialog',{name:'同工備註'}))
  expect(await panel.findByLabelText('備註內容')).toBeInstanceOf(HTMLTextAreaElement)
  expect(panel.queryByRole('button',{name:/誰可以看/})).toBeNull()
  expect(panel.queryByText('隱藏資料')).toBeNull()
  fireEvent.change(panel.getByLabelText('備註內容'),{target:{value:'請聯絡本人'}})
  fireEvent.click(panel.getByText('儲存備註'))
  await panel.findByText('已儲存')
  expect(api.officeView.mock.calls.at(-1)?.[0].ticketDesk).not.toHaveProperty('audience')
  expect(api.officeView.mock.calls.at(-1)?.[0].ticketDesk).toMatchObject({action:'note',codes:[code],text:'請聯絡本人'})
})

it.each(['ready','assigned','issued','blocked'])('adds a ticket note without taking ownership in %s',async state=>{
  const api=await setup()
  const view={...desk,rows:[{...desk.rows[0],state}]}
  api.officeView.mockResolvedValue(view)
  fireEvent.click(screen.getByText('重新查詢'))
  await waitFor(()=>expect(screen.queryByText('合成乙')).toBeNull())
  if(state!=='blocked')api.officeView.mockResolvedValueOnce(detailFor(view.rows[0]))
  fireEvent.click(screen.getByText('合成甲'))
  fireEvent.click(await screen.findByRole('button',{name:'同工備註'}))
  expect(screen.queryByRole('button',{name:/誰可以看/})).toBeNull()
  expect(screen.queryByRole('button',{name:/訂正紀錄/})).toBeNull()
  fireEvent.change(screen.getByLabelText('備註內容'),{target:{value:'等候回覆'}})
  api.officeView.mockResolvedValue({...view,notes:[{id:'1',code,text:'等候回覆',author:'測試同工',at:'2026-12-21T12:00:00Z'}]})
  fireEvent.click(screen.getByText('儲存備註'))
  await screen.findByText('已儲存')
  expect(api.officeView.mock.calls.map(([req])=>req.ticketDesk.action)).toEqual(state==='blocked'?['list','list','note']:['list','list','detail','note'])
  expect(api.officeView.mock.calls.at(-1)?.[0].ticketDesk).toMatchObject({codes:[code],text:'等候回覆'})
  if(state!=='blocked')api.officeView.mockResolvedValueOnce(detailFor(view.rows[0]))
  fireEvent.click(screen.getByText('合成甲'))
  fireEvent.click(await screen.findByRole('button',{name:'同工備註'}))
  expect(screen.getByRole('button',{name:/訂正紀錄/})).toBeVisible()
  expect(screen.getByText(/測試同工 · 2026-12-21T12:00:00Z/,{selector:'p'})).toBeVisible()
})

it('requires a flight for unassigned passengers and sends it only with the charge',async()=>{
  const api=await setup()
  const b={...group,id:crypto.randomUUID(),version:crypto.randomUUID(),name:'二組',default:false}
  const multi={...desk,flightGroups:[group,b],rows:[{...desk.rows[0],flightGroup:undefined}],purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001'}
  api.officeView.mockResolvedValue(multi)
  fireEvent.click(screen.getByText('重新查詢'))
  await screen.findByRole('button',{name:/篩選航班/})
  expect(document.body.textContent).not.toMatch(/安排航班|開始訂票/)
  fireEvent.click(screen.getByText('登記購票'))
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'500'}})
  expect(screen.getByText('儲存購票紀錄').closest('button')).toBeDisabled()
  await selectItem(/請選擇航班/,/二組/)
  expect(api.officeView.mock.calls.map(([b])=>b.ticketDesk.action)).toEqual(['list','list','charges'])
  api.officeView.mockResolvedValueOnce({...multi,rows:multi.rows.map(r=>({...r,state:'issued',paid:true,flightGroup:b}))})
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  await screen.findByText('已登記購票')
  expect(api.officeView.mock.calls[3][0].ticketDesk).toMatchObject({action:'charge',codes:[code],flightGroupIds:{[code]:b.id},flightRevision:desk.flightRevision,completeBooking:true})
})

it('only stashes valid values belonging to the requested passenger leg',()=>{
  const data=new FormData()
  const key=code+'-out'
  data.set('ticket'+key,'0000021')
  data.set('ticket'+other+'-out','999')
  data.set('confirmDuplicate','on')
  data.set('text','private')
  data.set('platformOrder','not valid')
  data.set('payer','P-1234')
  expect(draftValues(data,[key])).toEqual({['ticket'+key]:'0000021',payer:'P-1234'})
})

it('keeps separate outbound and inbound tickets in one receipt',async()=>{
  const save=vi.fn()
  render(<TicketPurchase names={new Map([[code,'甲']])} codes={[code]} save={save} nextRef="T-0001" nextOrder="O-0001"/>)
  fireEvent.change(screen.getByLabelText('金額'),{target:{value:'5000'}})
  await selectItem(/航段/,/分開填寫/)
  const numbers=screen.getAllByLabelText('電子機票編號')
  numbers.forEach((n,i)=>fireEvent.change(n,{target:{value:'000'+i}}))
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  expect(save.mock.calls[0][0].lines).toMatchObject([{code,leg:'out',amount:2500,ticketNumber:'0000'},{code,leg:'back',amount:2500,ticketNumber:'0001'}])
})

it('requires an explicit original receipt check before verifying a legacy flight',async()=>{
  const api=await setup()
  const verified={...group,flight:{...group.flight,outZone:'Asia/Taipei',backZone:'Asia/Kuala_Lumpur'}}
  const row={...desk.rows[1],flightLocked:true,canVerifyFlight:true}
  const old={...desk,flightGroups:[verified],rows:[row]}
  const token=crypto.randomUUID()
  api.officeView.mockResolvedValueOnce(old).mockResolvedValueOnce(detailFor(row)).mockResolvedValueOnce({...old,flightPreview:{token,affected:1,unassigned:0,locked:1}})
    .mockResolvedValueOnce({...old,rows:[{...row,canVerifyFlight:false,flightGroup:verified}]})
  fireEvent.click(screen.getByText('重新查詢'))
  await screen.findByText('歷史航班未知')
  fireEvent.click(screen.getByText('合成乙'))
  await screen.findByText(/請單選此人/)
  fireEvent.click(screen.getByRole('button',{name:'關閉'}))
  expect(screen.queryByText('登記購票')).toBeNull()
  fireEvent.click(screen.getByRole('checkbox',{name:/合成乙/}))
  expect(screen.queryByText('查詢原交易')).toBeNull()
  await selectItem(/補登已確認航班/,/一組/)
  const save=await screen.findByText('確認送出')
  expect(save).toBeDisabled()
  expect(api.officeView.mock.calls[3][0].ticketDesk).toMatchObject({action:'previewFlight',flightChange:{kind:'verify',id:group.id},codes:[other]})
  fireEvent.click(screen.getByLabelText(/我已核對原始憑證/))
  fireEvent.click(save)
  await screen.findByText('登記購票')
  expect(api.officeView.mock.calls[4][0].ticketDesk).toMatchObject({action:'applyFlight',previewToken:token,flightChange:{kind:'verify',id:group.id},codes:[other]})
})

it('does not verify paid bookings and ignores legacy transfer candidates',async()=>{
  const api=await setup()
  const own={userId:api.profile.id,assignmentId:event.assignmentId,displayName:'合成甲'}
  api.officeView.mockResolvedValueOnce({...desk,transferCandidates:[own],rows:[{...desk.rows[1],paid:true,flightLocked:true}]})
  fireEvent.click(screen.getByText('重新查詢'))
  await screen.findByText('歷史航班未知')
  fireEvent.click(screen.getByRole('checkbox',{name:/合成乙/}))
  expect(screen.queryByLabelText('補登已確認航班')).toBeNull()
  expect(screen.queryByLabelText('轉派案件')).toBeNull()
  expect(screen.queryByText(/不可轉派給自己/)).toBeNull()
})

it('does not permit one booking for two versions of the same group',async()=>{
  const api=await setup()
  const revised={...group,version:crypto.randomUUID(),flight:{...group.flight,outFlight:'H2'}}
  api.officeView.mockResolvedValueOnce({...desk,rows:[desk.rows[0],{...desk.rows[1],state:'ready',flightGroup:revised}]})
  fireEvent.click(screen.getByText('重新查詢'))
  await screen.findByText(/H2/,{selector:'small'})
  for(const name of [/合成甲/,/合成乙/])fireEvent.click(screen.getByRole('checkbox',{name}))
  expect(screen.getByText('請確認這些乘客是同一筆付款。')).toBeVisible()
  expect(screen.queryByRole('button',{name:'開始訂票'})).toBeNull()
})

it('keeps the assigned purchase draft and requests review when the booking basis changes during renewal', async () => {
  const api = await setup()
  vi.useFakeTimers()
  try {
    const current = {
      ...desk, until: new Date(Date.now() + 30000).toISOString(),
      rows: [desk.rows[0], {...desk.rows[1], purchaseBasis: 'original'}],
      purchases: [], selectedPurchases: [], nextRef: 'T-0001', nextOrder: 'O-0001',
    }
    const updated = {
      ...current, batchId: crypto.randomUUID(),
      rows: [desk.rows[0], {...desk.rows[1], purchaseBasis: 'corrected'}],
    }
    api.officeView.mockResolvedValueOnce(current).mockResolvedValueOnce(updated)
    await act(async () => { fireEvent.click(screen.getAllByText('登記購票')[1]) })
    fireEvent.change(screen.getByLabelText('金額'), {target: {value: '321'}})
    await act(async () => { await vi.advanceTimersByTimeAsync(15000) })
    expect(within(screen.getByRole('dialog')).getByText('資料已變更，請重新查詢後核對。')).toBeVisible()
    expect(screen.getByLabelText('金額')).toHaveValue(321)
    expect(api.officeView.mock.calls.map(([q]) => q.ticketDesk.action)).toEqual(['list', 'charges', 'charges'])
  } finally {
    api.unmount()
    vi.useRealTimers()
  }
})

it.each(['recover','expired','revision','revoked'])('captures an unsent foreground purchase on a throttled charges renewal: %s',async scenario=>{
  const api=await setup()
  vi.useFakeTimers()
  try{
    const current={...desk,until:new Date(Date.now()+30000).toISOString(),purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001'}
    api.officeView.mockResolvedValueOnce(current).mockRejectedValueOnce({status:429,retryAfter:scenario==='expired'?20:5})
    await act(async()=>{fireEvent.click(screen.getAllByText('登記購票')[1])})
    fireEvent.change(screen.getByLabelText('金額'),{target:{value:'321'}})
    fireEvent.change(screen.getByLabelText('電子機票編號'),{target:{value:'0012345'}})
    fireEvent.change(screen.getByLabelText('訂單編號'),{target:{value:'not a valid code'}})
    await act(async()=>{await vi.advanceTimersByTimeAsync(15000)})
    expect(screen.queryByLabelText('金額')).toBeNull()
    expect(screen.getByText('繼續未完成的登記')).toBeDisabled()
    expect(JSON.stringify(sessionStorage)).not.toContain('0012345')
    await act(async()=>{await vi.advanceTimersByTimeAsync(scenario==='expired'?20000:5000)})
    expect(api.officeView.mock.calls.map(([q])=>q.ticketDesk.action)).toEqual(['list','charges','charges'])
    if(scenario==='expired'){
      expect(screen.queryByText('繼續未完成的登記')).toBeNull()
      expect(screen.getByText(/暫存期限已過/)).toBeVisible()
      return
    }
    if(scenario==='revoked')api.officeView.mockRejectedValueOnce({name:'OperationsApiError',status:403})
    else api.officeView.mockResolvedValueOnce({...current,flightRevision:scenario==='revision'?crypto.randomUUID():current.flightRevision})
    await act(async()=>{fireEvent.click(screen.getByText('繼續未完成的登記'))})
    expect(screen.queryByText('繼續未完成的登記')).toBeNull()
    expect(api.officeView.mock.calls[3][0].ticketDesk).toMatchObject({action:'charges',codes:[other]})
    if(scenario==='recover'){
      expect(screen.getByLabelText('金額')).toHaveValue(321)
      expect(screen.getByLabelText('電子機票編號')).toHaveValue('0012345')
      expect(screen.getByLabelText('訂單編號')).toHaveValue('')
    }else expect(screen.queryByLabelText('金額')).toBeNull()
  }finally{
    api.unmount()
    vi.useRealTimers()
  }
})

it.each(['challenge','summary','sent','other-tab'])('protects purchase input on throttled %s without replay',async source=>{
  if(source==='summary')vi.useFakeTimers({toFake:['setInterval','clearInterval']})
  try{
  const api=await setup()
  const current={...desk,purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001',ticketRevision:crypto.randomUUID()}
  api.officeView.mockResolvedValue(current)
  fireEvent.click(screen.getAllByText('登記購票')[1])
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'12629'}})
  fireEvent.change(screen.getByLabelText('電子機票編號'),{target:{value:'0012300'}})
  const limit={status:429,retryAfter:10}
  if(source==='other-tab'){
    api.cooldowns.ticketDesk=Date.now()+10000
    act(()=>{window.dispatchEvent(new Event('hhc-office-cooldown'))})
    vi.spyOn(document,'hidden','get').mockReturnValue(true)
    try{ act(()=>{document.dispatchEvent(new Event('visibilitychange'))}) }
    finally{vi.restoreAllMocks()}
  }else if(source==='summary'){
    api.query.mockRejectedValueOnce(limit)
    await act(()=>vi.advanceTimersByTimeAsync(30000))
    expect(api.query).toHaveBeenCalledOnce()
  }else{
    if(source==='challenge')api.challenge.mockRejectedValueOnce(limit)
    else api.officeView.mockRejectedValueOnce(limit)
    fireEvent.click(screen.getByText('儲存購票紀錄'))
  }
  if(source==='sent'){
    expect(await screen.findByText('查詢原操作')).toBeDisabled()
    expect(screen.queryByText('繼續未完成的登記')).toBeNull()
  }else{
    expect(await screen.findByText('繼續未完成的登記')).toBeDisabled()
    expect(api.officeView.mock.calls.some(([b])=>b.ticketDesk.action==='charge')).toBe(false)
  }
  expect(screen.queryByLabelText('金額')).toBeNull()
  }finally{if(source==='summary')vi.useRealTimers()}
},9000)

it('preserves unsent input when the parent roster throttles and unmounts the ticket form first',async()=>{
  const api=await setup(true)
  const current={...desk,purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001'}
  api.officeView.mockResolvedValue(current)
  fireEvent.click(screen.getAllByText('登記購票')[1])
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'12629'}})
  fireEvent.change(screen.getByLabelText('電子機票編號'),{target:{value:'0012300'}})
  api.query.mockRejectedValueOnce({status:429,retryAfter:1})
  fireEvent.click(screen.getByText('verify roster'))
  const reopen=await screen.findByText('reopen')
  expect(screen.queryByLabelText('金額')).toBeNull()
  fireEvent.click(reopen)
  const resume=await screen.findByText('繼續未完成的登記')
  await waitFor(()=>expect(resume).toBeEnabled(),{timeout:3000})
  fireEvent.click(resume)
  expect(await screen.findByLabelText('金額')).toHaveValue(12629)
  expect(screen.getByLabelText('電子機票編號')).toHaveValue('0012300')
})

it('keeps the worksheet passenger-scoped, including unpaid children and matching ticket notes only',()=>{
  const xml=workSheet([{ref:'T-0001',order:'O-0001',date:'2026-12-21',payer:'office',amount:700,bookingCode:'SHARED',
    lines:[{code,leg:'out',amount:300,ticketNumber:'0001'},{code,leg:'back',amount:400,bookingCode:'BACK'}]}],
    [{code,name:'同名',state:'issued',mine:false},{code:other,name:'同名',age:0,state:'ready',mine:false}],
    [{code,text:'PRIVATE'},{code,worksheet:true,text:'<new>&'},{code,worksheet:true,text:'OLD'},
      {code:'unrelated',worksheet:true,text:'OUTSIDE'}])
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  expect(doc.querySelector('parsererror')).toBeNull()
  const rows=Array.from(doc.querySelectorAll('Row'),row=>Array.from(row.querySelectorAll('Data'),n=>n.textContent))
  expect(rows.map(row=>row.length)).toEqual([13,13,13])
  expect(rows[0].slice(11)).toEqual(['護照英文姓','護照英文名'])
  expect(rows[1][0]).toContain(code)
  expect(rows[1].slice(3,5)).toEqual(['已購票','700'])
  expect(rows[1][8]).toContain('0001')
  expect(rows[1][9]).toMatch(/SHARED.*BACK/)
  expect(rows[1][10]).toBe('<new>&')
  expect(rows[2].slice(2,5)).toEqual(['0','待安排航班',''])
  expect(xml).not.toMatch(/PRIVATE|OLD|OUTSIDE/)
})

it('offers the confirmed worksheet even before the first purchase and rechecks export access',async()=>{
  const {officeView,query}=setupManager(crypto.randomUUID())
  fireEvent.click(await screen.findByText('匯出與對帳'))
  fireEvent.click(await screen.findByText('匯出機票工作表'))
  expect(screen.getByText(/含全場 2 位乘客.*不含新增的同工備註/)).toBeVisible()
  expect(officeView.mock.calls.at(-1)?.[0].ticketDesk.action).toBe('reconcile')
  const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{})
  try{
    query.mockResolvedValueOnce({rows:[]} as never)
    fireEvent.click(screen.getByText('確認下載機票工作表'))
    await waitFor(()=>expect(screen.queryByText('確認下載機票工作表')).toBeNull())
    expect(click).not.toHaveBeenCalled()
  }finally{click.mockRestore()}
})

it.each([true,false])('previews a first flight after collapsing with custom name %s',async custom=>{
  const api=await setup()
  api.officeView.mockResolvedValue({...desk,flightGroups:[],rows:[{...desk.rows[0],flightGroup:undefined}]})
  fireEvent.click(screen.getByText('重新查詢'))
  await screen.findAllByText('尚未設定航班')
  expect(document.querySelectorAll('.booking-list thead th')).toHaveLength(7)
  fireEvent.click(screen.getByText('新增航班',{selector:'summary'}))
  expect(screen.queryByLabelText('組別名稱')).toBeNull()
  if(custom){
    fireEvent.click(await screen.findByText('自訂組名'))
    fireEvent.change(screen.getByLabelText('組別名稱'),{target:{value:'晨班'}})
  }
  const name=await screen.findByLabelText(custom?'組別名稱':'去程航線')
  const summary=screen.getByText('新增航班',{selector:'summary'})
  fireEvent.click(summary)
  expect(name).not.toBeVisible()
  fireEvent.click(summary)
  expect(name).toBeVisible()
  if(custom)expect(name).toHaveValue('晨班')
  const fields={'去程航線':'TPE-KUL','去程日期':'2027-04-03','去程時間':'11:15','去程時區':'Asia/Taipei','去程航班':'JX725',
    '回程航線':'KUL-TPE','回程日期':'2027-04-08','回程時間':'17:20','回程時區':'Asia/Kuala_Lumpur','回程航班':'JX726'}
  for(const [label,value] of Object.entries(fields))fireEvent.change(screen.getByLabelText(label),{target:{value}})
  if(!custom)expect(screen.getByText('組別名稱 · JX725 / JX726')).toBeVisible()
  fireEvent.click(screen.getByText('預覽異動'))
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(3))
  expect(api.officeView.mock.calls[2][0].ticketDesk).toMatchObject({action:'previewFlight',flightChange:{
    kind:'upsert',name:custom?'晨班':'JX725 / JX726',flight:{outFlight:'JX725',outTime:'11:15',backFlight:'JX726',backTime:'17:20'}}})
})

it('opens directly through a fresh read and blocks dismissal during a pending purchase',async()=>{
  const api=await setup()
  const assigned={...desk,rows:[{...desk.rows[0],state:'assigned',mine:true}],purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001'}
  api.officeView.mockResolvedValue(assigned)
  fireEvent.click(screen.getAllByText('登記購票')[0])
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'100'}})
  expect(api.officeView.mock.calls.map(([b])=>b.ticketDesk.action)).toEqual(['list','charges'])
  api.officeView.mockImplementationOnce(()=>new Promise(()=>{}))
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  await waitFor(()=>expect(screen.getByRole('dialog').querySelector('[aria-busy=true]')).toBeTruthy())
  fireEvent.click(screen.getByRole('dialog').querySelector('.hhc-dialog__close')!)
  await userEvent.keyboard('{Escape}')
  expect(screen.getByLabelText('金額')).toHaveValue(100)
})

it('repeats a fresh authorized review for the same passenger from the original record',async()=>{
  const api=await setup()
  api.unmount()
  const view=(intent:number)=><TicketDesk api={api as never} event={event as never} focusCode={code} intent={intent} recheckRow={()=>['unverified']} back={vi.fn()}/>
  const {rerender}=render(view(1))
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(2))
  rerender(view(2))
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(3))
  expect(api.officeView.mock.calls.map(([b])=>b.ticketDesk.action)).toEqual(['list','recheck','recheck'])
  expect(screen.queryByText('確認開始訂票')).toBeNull()
})

it.each([['ready','可訂票'],['assigned','已交辦'],['issued','已出票']])('reads %s documents on open without claiming, even without flights',async(state,label)=>{
  const api=await setup()
  const person={...desk.rows[1],state,englishName:'DE LA CRUZ JUAN'}
  const current={...desk,rows:[person],flightGroups:[]}
  api.officeView.mockResolvedValueOnce(current)
  fireEvent.click(screen.getByText('重新查詢'))
  await waitFor(()=>expect(screen.queryByText('合成甲')).toBeNull())
  const row=[other,person.name,'DE LA CRUZ JUAN','2000-01-01','男','TW','TESTDOC','TW','2030-01-01','','',label]
  api.officeView.mockResolvedValueOnce({...current,details:[row]})
  fireEvent.click(screen.getByText('合成乙'))
  expect(await screen.findByText('TESTDOC')).toBeVisible()
  expect(screen.getAllByText('DE LA CRUZ JUAN').length).toBeGreaterThan(0)
  expect(screen.getByRole('button',{name:'複製護照號碼'})).toBeEnabled()
  const user=userEvent.setup()
  await user.click(screen.getByRole('button',{name:'複製護照英文姓名'}))
  expect(await navigator.clipboard.readText()).toBe('DE LA CRUZ JUAN')
  await user.click(screen.getByRole('button',{name:'複製護照號碼'}))
  expect(await navigator.clipboard.readText()).toBe('TESTDOC')
  const copy=screen.getByRole('button',{name:'複製護照號碼'})
  expect(copy).toHaveAttribute('data-copied','true')
  expect(copy).toHaveTextContent('')
  expect(screen.queryByText('護照號碼已複製')).toBeNull()
  expect(api.officeView.mock.calls[2][0].ticketDesk).toMatchObject({action:'detail',codes:[other]})
  fireEvent.click(screen.getByRole('button',{name:'關閉'}))
  await waitFor(()=>expect(screen.queryByText('TESTDOC')).toBeNull())
  expect(api.officeView).toHaveBeenCalledTimes(3)
})

it.each(['list','response','blank','conflict','legacy-short'])('discards uncorroborated detail and removes all document actions: %s',async mode=>{
  const api=await setup()
  const person={...desk.rows[0],englishName:mode==='list'||mode==='legacy-short'?undefined:'TEST NAME'}
  api.officeView.mockResolvedValueOnce({...desk,rows:[person]})
  fireEvent.click(screen.getByText('重新查詢'))
  await waitFor(()=>expect(screen.queryByText('合成乙')).toBeNull())
  const response=detailFor({...person,englishName:mode==='list'?'TEST NAME':mode==='blank'?'  ':mode==='conflict'?'OTHER NAME':undefined})
  if(mode==='legacy-short')response.details[0].splice(3,1)
  api.officeView.mockResolvedValueOnce(response)
  fireEvent.click(screen.getByText('合成甲'))
  await screen.findByText(/查詢失敗/)
  expect(screen.queryByText('TESTDOC')).toBeNull()
  expect(screen.queryAllByRole('button',{name:/複製|登記購票|儲存購票/})).toHaveLength(0)
  expect(api.officeView.mock.calls.map(([q])=>q.ticketDesk.action)).toEqual(['list','list','detail'])
})

it.each([false,true])('checks split names against the list even without englishName (conflict=%s)',async conflict=>{
  const api=await setup()
  const person={...desk.rows[1],englishName:undefined,passportSurname:'DE LA',passportGivenNames:'CRUZ JUAN'}
  const current={...desk,rows:[person],flightGroups:[]}
  api.officeView.mockResolvedValueOnce(current)
  fireEvent.click(screen.getByText('重新查詢'))
  await waitFor(()=>expect(screen.queryByText('合成甲')).toBeNull())
  const changed=conflict?{...person,passportSurname:'DE LA CRUZ',passportGivenNames:'JUAN'}:person
  api.officeView.mockResolvedValueOnce({...current,rows:[changed],
    details:[[other,person.name,'','2000-01-01','男','TW','TESTDOC','TW','2030-01-01','','','已交辦']]})
  fireEvent.click(screen.getByText('合成乙'))
  if(conflict){
    await screen.findByText(/查詢失敗/)
    expect(screen.queryByText('TESTDOC')).toBeNull()
    return
  }
  expect(await screen.findByText('TESTDOC')).toBeVisible()
  const user=userEvent.setup()
  await user.click(screen.getByRole('button',{name:'複製護照英文姓'}))
  expect(await navigator.clipboard.readText()).toBe('DE LA')
  await user.click(screen.getByRole('button',{name:'複製護照英文名'}))
  expect(await navigator.clipboard.readText()).toBe('CRUZ JUAN')
})

it('confirms booking fields for the exact checked passport and reservation',async()=>{
  const api=await setup()
  const document=crypto.randomUUID()
  const person={...desk.rows[0],state:'blocked',englishName:'SAMPLE',passportSurname:'SAMPLE',passportGivenNames:'',
    passportNameBlank:'given',bookingNamePending:true,canConfirmBookingName:true}
  const listing={...desk,rows:[person]}
  api.officeView.mockResolvedValueOnce(listing)
  fireEvent.click(screen.getByText('重新查詢'))
  await waitFor(()=>expect(screen.queryByText('合成乙')).toBeNull())
  api.officeView.mockResolvedValueOnce({...listing,rows:[{...person,passportDocument:document}],
    details:[[code,person.name,'SAMPLE','2000-01-01','男','TW','TESTDOC','TW','2030-01-01','','','待出票方確認填法']]})
    .mockResolvedValueOnce({...listing,rows:[{...person,state:'ready',bookingNamePending:false}]})
  fireEvent.click(screen.getByText('合成甲'))
  await screen.findByText('TESTDOC')
  expect(screen.queryByRole('button',{name:'登記購票'})).toBeNull()
  for(const [label,value] of Object.entries({
    '購票平台':'Example Tickets','平台訂單編號':'ORDER-1','訂位代號':'PNR-1','訂位姓氏':'SAMPLE',
    '訂位名字':'FNU','確認來源':'Synthetic support','適用的實際承運航段（含轉機）':'DEMO81, DEMO82',
  })){
    fireEvent.change(screen.getByLabelText(label),{target:{value}})
  }
  fireEvent.change(screen.getByLabelText('航段'),{target:{value:'out'}})
  fireEvent.click(screen.getByRole('checkbox',{name:/我已向出票方/}))
  fireEvent.click(screen.getByRole('button',{name:'儲存訂位填法'}))
  await waitFor(()=>expect(api.officeView.mock.lastCall?.[0].ticketDesk).toMatchObject({
    action:'confirmName',codes:[code],ticketRevision:desk.ticketRevision,flightRevision:desk.flightRevision,
    nameConfirmation:{document,platform:'Example Tickets',order:'ORDER-1',bookingCode:'PNR-1',leg:'out',surname:'SAMPLE',
      givenNames:'FNU',source:'Synthetic support',segments:'DEMO81, DEMO82',allSegmentsConfirmed:true},
  }))
})

it('prevents copying a stale passport name when the document disagrees with the list',async()=>{
  const api=await setup()
  const person={...desk.rows[1],englishName:'OLDER NAME'}
  api.officeView.mockResolvedValueOnce({...desk,rows:[person]})
  fireEvent.click(screen.getByText('重新查詢'))
  await waitFor(()=>expect(screen.queryByText('合成甲')).toBeNull())
  api.officeView.mockResolvedValueOnce(detailFor(person))
  fireEvent.click(screen.getByText('合成乙'))
  await screen.findByText(/查詢失敗/)
  expect(screen.queryByText('TESTDOC')).toBeNull()
  expect(screen.queryByRole('button',{name:'複製護照英文姓名'})).toBeNull()
})

it('rejects mismatched detail and never displays a different passport',async()=>{
  const api=await setup()
  api.officeView.mockResolvedValueOnce(detailFor(desk.rows[0]))
  fireEvent.click(screen.getByText('合成乙'))
  await screen.findByText(/查詢失敗/)
  expect(screen.queryByText('TESTDOC')).toBeNull()
})
it('aborts late document reads on closing the passenger sheet',async()=>{
  const api=await setup()
  let finish!:(r:unknown)=>void
  api.officeView.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
  fireEvent.click(screen.getByText('合成乙'))
  await screen.findByText('正在讀取護照資料')
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(2))
  fireEvent.click(screen.getByRole('button',{name:'關閉'}))
  expect(api.officeView.mock.calls[1][1].aborted).toBe(true)
  const first=detailFor(desk.rows[0])
  first.details[0][7]='NEXTDOC'
  api.officeView.mockResolvedValueOnce(first)
  fireEvent.click(screen.getByText('合成甲'))
  await screen.findByText('NEXTDOC')
  await act(async()=>finish(detailFor(desk.rows[1])))
  expect(screen.queryByText('TESTDOC')).toBeNull()
  expect(screen.getByText('NEXTDOC')).toBeVisible()
})

it('removes the old document before the renewed desk reads the same person again',async()=>{
  const api=await setup()
  vi.useFakeTimers()
  try{
    const current={...desk,until:new Date(Date.now()+30000).toISOString()}
    api.officeView.mockResolvedValueOnce(current).mockResolvedValueOnce(detailFor(desk.rows[1]))
      .mockResolvedValueOnce({...desk,rows:desk.rows.map(r=>({...r})),until:new Date(Date.now()+60000).toISOString()})
      .mockImplementationOnce(()=>new Promise(()=>{}))
    await act(async()=>{fireEvent.click(screen.getByText('重新查詢'))})
    await act(async()=>{fireEvent.click(screen.getByText('合成乙'))})
    expect(screen.getByText('TESTDOC')).toBeVisible()
    await act(async()=>{await vi.advanceTimersByTimeAsync(15000)})
    expect(screen.queryByText('TESTDOC')).toBeNull()
    expect(screen.getByText('正在讀取護照資料')).toBeVisible()
  }finally{vi.useRealTimers()}
})

it('preserves the group label on edit and rejects a duplicate before preview',async()=>{
  const api=await setup()
  const flight={outRoute:'TPE-KUL',outFlight:'JX725',outDate:'2027-04-03',outTime:'11:15',outZone:'Asia/Taipei',
    backRoute:'KUL-TPE',backFlight:'JX726',backDate:'2027-04-08',backTime:'17:20',backZone:'Asia/Kuala_Lumpur'}
  const first={...group,flight}
  api.officeView.mockResolvedValueOnce({...desk,flightGroups:[first,{...first,id:crypto.randomUUID(),name:'Other',default:false}]})
  fireEvent.click(screen.getByText('重新查詢'))
  fireEvent.click(await screen.findByText(/管理航班 · 2/))
  fireEvent.click(screen.getAllByText('編輯')[0])
  fireEvent.change(screen.getByLabelText('去程航班'),{target:{value:'JX727'}})
  const field=screen.getByLabelText('組別名稱')
  expect(field).toHaveValue(first.name)
  fireEvent.change(field,{target:{value:'other'}})
  fireEvent.click(screen.getByText('預覽異動'))
  expect(await screen.findByText(/請填寫未重複的組別名稱/)).toBeVisible()
  expect(api.officeView).toHaveBeenCalledTimes(2)
})

async function selectItem(name:RegExp,option:RegExp,exclude?:string){
  await userEvent.click(screen.getByRole('button',{name}))
  const choices=await screen.findAllByRole('option',{name:option})
  await userEvent.click(choices.find(item=>!exclude||!item.textContent?.includes(exclude))!)
}

it('records personal card, shared PNR and optional channel with no order number',async()=>{
  const save=vi.fn()
  render(<TicketPurchase manager names={new Map([[code,'乘客']])} codes={[code]} save={save} nextRef="T-0001" nextOrder="O-0001"/>)
  expect(screen.getByLabelText('本人刷卡')).toBeChecked()
  expect(screen.queryByLabelText('代墊人代號')).toBeNull()
  fireEvent.change(screen.getByLabelText('金額'),{target:{value:'5400'}})
  fireEvent.change(screen.getByLabelText('航空公司訂位代號（PNR）'),{target:{value:'test01'}})
  fireEvent.change(screen.getByLabelText('電子機票編號'),{target:{value:'123-0000000001'}})
  fireEvent.click(screen.getByText('購票平台與訂單編號'))
  await selectItem(/購票平台/,/Trip.com/)
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  expect(save.mock.calls[0][0]).toMatchObject({platform:'Trip.com',payer:code,bookingCode:'TEST01',platformOrder:'',lines:[{leg:'both',ticketNumber:'123-0000000001'}]})
})

it('keeps the return ticket on its leg after splitting and merging',async()=>{
  render(<TicketPurchase names={new Map([[code,'乘客']])} defaultLegs={{[code]:"back"}} codes={[code]} save={vi.fn()} nextRef="T-0002" nextOrder="O-0002"/>)
  fireEvent.change(screen.getByLabelText('電子機票編號'),{target:{value:'BACK1'}})
  await selectItem(/航段/,/分開填寫/)
  const fields=screen.getAllByLabelText('電子機票編號')
  expect(fields[0]).toHaveValue('')
  expect(fields[1]).toHaveValue('BACK1')
  fireEvent.change(fields[1],{target:{value:'BACK2'}})
  fireEvent.change(screen.getAllByLabelText('個別訂位代號（PNR）')[1],{target:{value:'AB12'}})
  await selectItem(/航段/,/^回程$/)
  expect(screen.getByLabelText('電子機票編號')).toHaveValue('BACK2')
  expect(screen.getByLabelText('個別訂位代號（PNR）')).toHaveValue('AB12')
})
it('keeps single-leg status in its existing column after adding the two name columns',()=>{
  const xml=workSheet([{ref:'T-0001',order:'O-0001',date:'2026-12-21',payer:code,amount:700,
    lines:[{code,leg:'back',amount:700,ticketNumber:'123-0000000001'}]}],
    [{code,name:'測試',state:'issued',mine:false}],[])
  const data=new DOMParser().parseFromString(xml,'application/xml').querySelectorAll('Row')[1].querySelectorAll('Data')
  expect(data).toHaveLength(13)
  expect(data[3].textContent).toBe('已購回程')
  expect(data[8].textContent).toContain('回程')
})
it('requires one actual payer for a shared purchase and allows a passenger to cover the group',async()=>{
  const save=vi.fn()
  render(<TicketPurchase manager names={new Map([[code,'甲'],[other,'乙']])} codes={[code,other]} save={save} nextRef="T-0001" nextOrder="O-0001"/>)
  fireEvent.change(screen.getByLabelText('金額'),{target:{value:'800'}})
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  expect(save).not.toHaveBeenCalled()
  await selectItem(/付款人/,/乙/)
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  expect(save.mock.calls[0][0]).toMatchObject({payer:other,lines:[{code,amount:400},{code:other,amount:400}]})
})
it('preserves immutable third-party payer and original booking fields on edits',()=>{
  const save=vi.fn()
  const existing={payer:other,ref:'T-0001',order:'O-0001',date:'2026-01-01',amount:200,platform:'Trip.com',lines:[{code,amount:200,leg:'both' as const}]}
  render(<TicketPurchase manager names={new Map([[code,'甲'],[other,'乙']])} codes={[code]} save={save} existing={existing}/>)
  expect(screen.queryByLabelText('本人刷卡')).toBeNull()
  fireEvent.click(screen.getByText('儲存變更'))
  expect(save.mock.calls[0][0]).toMatchObject(existing)
})
it('records just one return after a shared outbound without granting whole-order edits',async()=>{
  const api=await setup()
  const shared={ref:'T-0001',order:'O-0001',date:'2026-12-21',payer:code,amount:800,revision:crypto.randomUUID(),
    lines:[code,other].map(code=>({code,leg:'out',amount:400}))}
  const current={...desk,rows:desk.rows.map(r=>({...r,flightGroup:group,state:'issued',paid:true})),purchases:[shared]}
  api.officeView.mockResolvedValueOnce(current).mockResolvedValueOnce({...current,selectedPurchases:[]})
  fireEvent.click(screen.getByText('重新查詢'))
  await screen.findAllByText('已購去程')
  fireEvent.click(screen.getAllByText('登記購票')[0])
  expect(await screen.findByRole('button',{name:/航段/})).toHaveTextContent('回程')
  expect(screen.getByRole('button',{name:/航段/})).not.toHaveTextContent('去回程')
  expect(screen.queryByText('編輯紀錄')).toBeNull()
})
it('allocates by passenger before splitting legs without manual inputs',async()=>{
  const save=vi.fn()
  render(<TicketPurchase manager names={new Map([[code,'甲'],[other,'乙']])} codes={[other,code]} nextRef="T-0001" nextOrder="O-0001" save={save}/>)
  fireEvent.click(screen.getByLabelText('辦公室付款'))
  fireEvent.change(screen.getByLabelText('金額'),{target:{value:'3001'}})
  await userEvent.click(screen.getAllByRole('button',{name:/航段/})[1])
  await userEvent.click(await screen.findByRole('option',{name:/分開填寫/}))
  expect(screen.queryByLabelText('分攤金額')).toBeNull()
  expect(screen.queryByText('平分本筆')).toBeNull()
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  expect(save.mock.calls[0][0].lines).toMatchObject([{code:other,amount:1500},{code,amount:751},{code,amount:750}])
})
it('preserves the original accounting date and IDs when correcting ticket details',()=>{
  const save=vi.fn()
  const existing:Purchase={ref:'T-0010',order:'O-0012',date:'2025-02-04',purchaseDate:'2025-02-03',payer:'office',amount:500,lines:[{code,leg:'both',amount:500}]}
  render(<TicketPurchase names={new Map([[code,'甲']])} codes={[code]} save={save} existing={existing} nextRef="T-0020" nextOrder="O-0020"/>)
  fireEvent.change(screen.getByLabelText('電子機票編號'),{target:{value:'123-4567890123'}})
  fireEvent.click(screen.getByText('儲存變更'))
  expect(save.mock.calls[0][0]).toMatchObject({...existing,lines:[{...existing.lines[0],ticketNumber:'123-4567890123'}]})
})
it('does not save when the ledger did not supply IDs',()=>{
  const save=vi.fn()
  render(<TicketPurchase names={new Map([[code,'甲']])} codes={[code]} save={save}/>)
  fireEvent.change(screen.getByLabelText('金額'),{target:{value:'500'}})
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  expect(save).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('無法取得帳務編號')
})

it('retains each leg when a return is split, combined and split again',async()=>{
  render(<TicketPurchase names={new Map([[code,'甲']])} codes={[code]} defaultLegs={{[code]:'back'}} save={vi.fn()}/>)
  await selectItem(/航段/,/分開填寫/)
  for(const [i,leg] of ['OUT','BACK'].entries()){
    fireEvent.change(screen.getAllByLabelText('電子機票編號')[i],{target:{value:leg+'1'}})
    fireEvent.change(screen.getAllByLabelText('個別訂位代號（PNR）')[i],{target:{value:leg+'2'}})
  }
  await selectItem(/航段/,/^去回程$/)
  await selectItem(/航段/,/分開填寫/)
  for(const [i,leg] of ['OUT','BACK'].entries()){
    expect(screen.getAllByLabelText('電子機票編號')[i]).toHaveValue(leg+'1')
    expect(screen.getAllByLabelText('個別訂位代號（PNR）')[i]).toHaveValue(leg+'2')
  }
})

it('restores the matching ticket and PNR on direct leg changes',async()=>{
  render(<TicketPurchase names={new Map([[code,'甲']])} codes={[code]} defaultLegs={{[code]:'back'}} save={vi.fn()}/>)
  await selectItem(/航段/,/分開填寫/)
  for(const [i,leg] of ['OUT','BACK'].entries()){
    fireEvent.change(screen.getAllByLabelText('電子機票編號')[i],{target:{value:leg+'1'}})
    fireEvent.change(screen.getAllByLabelText('個別訂位代號（PNR）')[i],{target:{value:leg+'2'}})
  }
  await selectItem(/航段/,/^去程$/)
  expect(screen.getByLabelText('電子機票編號')).toHaveValue('OUT1')
  await selectItem(/航段/,/^回程$/)
  expect(screen.getByLabelText('電子機票編號')).toHaveValue('BACK1')
  expect(screen.getByLabelText('個別訂位代號（PNR）')).toHaveValue('BACK2')
  fireEvent.change(screen.getByLabelText('電子機票編號'),{target:{value:'BACK3'}})
  await selectItem(/航段/,/^去程$/)
  await selectItem(/航段/,/分開填寫/)
  for(const [i,leg] of ['OUT','BACK'].entries()){
    expect(screen.getAllByLabelText('電子機票編號')[i]).toHaveValue(i?'BACK3':'OUT1')
    expect(screen.getAllByLabelText('個別訂位代號（PNR）')[i]).toHaveValue(leg+'2')
  }
})

it.each([true,false])('saves one mixed receipt and preserves locked routes (locked: %s)',async locked=>{
  const api=await setup()
  const b={...group,id:crypto.randomUUID(),version:crypto.randomUUID(),name:'二組',default:false}
  const current={...desk,flightGroups:[group,b],rows:[{...desk.rows[0],flightGroup:undefined},
    {...desk.rows[1],state:locked?'assigned':'ready',flightLocked:locked,flightGroup:group}],
    purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001'}
  api.officeView.mockResolvedValue(current)
  fireEvent.click(screen.getByText('重新查詢'))
  await screen.findByRole('button',{name:/篩選航班/})
  for(const el of screen.getAllByRole('checkbox',{name:/合成/}))fireEvent.click(el)
  fireEvent.click(screen.getByText('登記購票'))
  fireEvent.change(await screen.findByLabelText('金額'),{target:{value:'500'}})
  fireEvent.click(screen.getByLabelText('辦公室付款'))
  await selectItem(locked?/請選擇航班/:/選擇航班.*合成甲/,/二組/)
  fireEvent.click(screen.getByRole('checkbox',{name:/已核對付款人/}))
  api.officeView.mockResolvedValueOnce({...current,rows:current.rows.map(r=>({...r,state:'issued',paid:true}))})
  fireEvent.click(screen.getByText('儲存購票紀錄'))
  await screen.findByText('已登記購票')
  const command=api.officeView.mock.calls[3][0].ticketDesk
  expect(command.flightGroupIds).toEqual({[code]:b.id})
  expect(command.mixedReceipt).toBe(true)
})

it('filters the embedded table and opens the shared actions menu without a new request',async()=>{
  const api=await setup(false,true)
  const purchased=screen.getByRole('button',{name:'已購票 0'})
  fireEvent.click(purchased)
  await screen.findByText('目前沒有符合的人員。')
  fireEvent.click(screen.getByRole('button',{name:'全部 2'}))
  await screen.findByText('合成甲')
  await userEvent.click(screen.getByRole('button',{name:'更多'}))
  expect(await screen.findByRole('menuitem',{name:'清除本頁資料'})).toBeVisible()
  expect(api.officeView).toHaveBeenCalledOnce()
})

it('shows a modern completed registration and never offers a legacy purchase for it', async () => {
  const api=await setup()
  api.officeView.mockResolvedValueOnce({...desk,rows:[{...desk.rows[0],ticketProgress:'purchased',registrationManaged:true}]})
  fireEvent.click(screen.getByText('重新查詢'))
  expect(await screen.findByText('已完成登記',{selector:'.status-badge'})).toBeVisible()
  expect(screen.getByText('請至機票登記名單處理')).toBeVisible()
  fireEvent.click(screen.getByRole('checkbox',{name:/合成甲/}))
  expect(screen.queryByRole('button',{name:'登記購票'})).toBeNull()
})

it('shows historical issued registration progress beside the itinerary review exception', async () => {
  const row={code:'AAAAAAAA-01',name:'合成姓名',state:'issued' as const,mine:false,ticketProgress:'purchased' as const,itineraryReview:true}
  expect(ticketProgress(row)).toBe('已完成登記 · 需處理')
  expect(workSheet([], [row], [])).toContain('已完成登記 · 需處理')
  const api=await setup()
  api.officeView.mockResolvedValueOnce({...desk,rows:[{...desk.rows[0],state:'issued',ticketProgress:'purchased',itineraryReview:true}]})
  fireEvent.click(screen.getByText('重新查詢'))
  expect(await screen.findByText('已完成登記 · 需處理',{selector:'.status-badge'})).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'需處理 1'}))
  expect(screen.getByText('合成甲')).toBeVisible()
})

it('keeps a single home, numeric fares and text IDs in both spreadsheets',()=>{
  const people=[{code,name:'本人',state:'issued' as const,mine:false,groups:[{family:'甲族',home:'B'},{family:'乙族',home:'A'}]}]
  const items=[{date:'2026-01-01',ref:'T-0001',order:'O-0001',payer:'office',amount:400,platformOrder:'0001',
    lines:[{code,leg:'both' as const,amount:400,ticketNumber:'001122'}]}]
  for(const xml of [ticketSheet(items,people),workSheet(items,people,[])]){
    const [headers,row]=Array.from(new DOMParser().parseFromString(xml,'text/xml').querySelectorAll('Row'),r=>Array.from(r.querySelectorAll('Data')))
    const names=headers.map(c=>c.textContent)
    expect(names.filter(n=>n.includes('家'))).toEqual(['家園'])
    expect(row[names.indexOf('家園')].textContent).toBe('A、B')
    for(const [key,value,type] of [['金額','400','Number'],['訂單編號','0001','String'],['電子機票編號','001122','String']]){
      const cell=row[names.indexOf(key)]
      expect(cell.textContent).toBe(value)
      expect(cell.getAttribute('ss:Type')).toBe(type)
    }
  }
})

it('aborts the ticket read from fee details on overseas access loss',async()=>{
  const {view,scope}=fixture()
  const officeView=vi.fn().mockImplementation(()=>new Promise(()=>{}))
  const challenge=vi.fn(async()=>crypto.randomUUID())
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge}}} as unknown as ReturnType<typeof useAuth>)
  const windows={officeView,query:vi.fn()}
  const panel=(canViewOverseas:boolean)=><FeePanel windows={windows as never}
    deskEvent={{...event,...scope,canViewOverseas,ticketDeskEnabled:true} as never}
    tickets={vi.fn()} memory={{}} capture={{current:null}} view={view} grants={registrationGrants([])}
    busy={false} blocked={false} check={vi.fn()} post={vi.fn()}/>
  const {rerender}=render(panel(true))
  fireEvent.click(await screen.findByRole('button',{name:/ABCD1234-01/}))
  fireEvent.click(await screen.findByRole('button',{name:'同工備註'}))
  await waitFor(()=>expect(officeView).toHaveBeenCalledOnce())
  const signal=officeView.mock.calls[0][1]
  expect(signal.aborted).toBe(false)
  rerender(panel(false))
  expect(signal.aborted).toBe(true)
  expect(screen.getByRole('button',{name:'同工備註'})).toBeVisible()
})

it('resumes the ticket list after a 41 second server cooldown',async()=>{
  vi.useFakeTimers()
  const officeView=vi.fn().mockRejectedValueOnce({status:429,retryAfter:'41'}).mockResolvedValue({...desk,until:new Date(Date.now()+120000).toISOString()})
  const page=registrationDesk(officeView)
  try{
    await act(async()=>vi.advanceTimersByTimeAsync(40999))
    expect(officeView).toHaveBeenCalledOnce()
    await act(async()=>vi.advanceTimersByTimeAsync(50))
    expect(officeView.mock.calls.map(([body])=>body.ticketDesk.action)).toEqual(['list','list','flightSettings'])
  }finally{page.unmount();vi.useRealTimers()}
})

it('shows a standalone return leg before usage arrives and keeps an assigned leg protected',async()=>{
  const segment={id:crypto.randomUUID(),direction:'back',default:true,flight:'MH366',route:'KUL-TPE',zone:'Asia/Kuala_Lumpur',date:'2027-04-08',time:'14:00',airline:'馬來西亞航空'}
  const plan={flightGroups:[],flightSegments:[segment]}
  const list=deferred<typeof desk & {usedSegments:string[];flightSegments:typeof plan.flightSegments}>()
  const officeView=vi.fn(async({ticketDesk:{action}})=>action==='list'?list.promise:{...settings(),...plan})
  registrationDesk(officeView)
  fireEvent.click(screen.getByRole('button',{name:'管理航班'}))
  const panel=within(screen.getByRole('dialog',{name:'管理航班'}))
  expect(await panel.findByText('MH366')).toBeVisible()
  expect(panel.queryByRole('button',{name:'管理 MH366'})).toBeNull()
  list.resolve({...desk,...plan,usedSegments:[segment.id]})
  fireEvent.click(await panel.findByRole('button',{name:'管理 MH366'}))
  expect(await screen.findByRole('menuitem',{name:'使用名單'})).toBeVisible()
  expect(screen.queryByRole('menuitem',{name:'刪除航班'})).toBeNull()
  expect(officeView).toHaveBeenCalledTimes(2)
})

it('restores a new segment after conflict without issuing an apply',async()=>{
  const data={...desk,flightGroups:[],flightSegments:[],usedSegments:[]}
  const officeView=vi.fn(async({ticketDesk:{action}})=>{
    if(action==='flightSettings')return {...settings(),flightGroups:[],flightSegments:[]}
    if(action==='previewFlight')throw {name:'OperationsApiError',status:409}
    return data
  })
  registrationDesk(officeView)
  fireEvent.click(screen.getByRole('button',{name:'管理航班'}))
  fireEvent.click(await screen.findByRole('button',{name:'新增回程'}))
  for(const [label,value] of Object.entries({'航班號碼':'MH366','回程日期':'2027-04-08','回程時間':'14:00'}))
    fireEvent.change(screen.getByLabelText(label),{target:{value}})
  fireEvent.click(screen.getByRole('button',{name:'新增航班'}))
  fireEvent.click(await screen.findByRole('button',{name:'重新載入'}))
  expect(await screen.findByLabelText('航班號碼')).toHaveValue('MH366')
  expect(screen.getByLabelText('回程時間')).toHaveValue('14:00')
  expect(officeView.mock.calls.map(([body])=>body.ticketDesk.action).filter(a=>a.endsWith('Flight'))).toEqual(['previewFlight'])
})

it('recovers one transient check but never retries a denied roster interaction',async()=>{
  const api=await setup(true)
  api.query.mockRejectedValueOnce({status:503}).mockResolvedValueOnce({rows:[{...event,liveCount:2}]})
  fireEvent.click(screen.getByText('verify roster'))
  await waitFor(()=>expect(api.query).toHaveBeenCalledTimes(2))
  expect(screen.getByText('合成甲')).toBeVisible()
  api.query.mockRejectedValueOnce({status:403})
  fireEvent.click(screen.getByText('verify roster'))
  await screen.findByText('reopen')
  expect(api.query).toHaveBeenCalledTimes(3)
})

it('does not renew the original ten-second deadline when a retry hangs',async()=>{
  const api=await setup(true)
  vi.useFakeTimers()
  try{
    api.query.mockRejectedValueOnce({status:503}).mockImplementationOnce(()=>new Promise(()=>{}))
    fireEvent.click(screen.getByText('verify roster'))
    await act(()=>vi.advanceTimersByTimeAsync(9999))
    expect(api.query).toHaveBeenCalledTimes(2)
    expect(screen.getByText('合成甲')).toBeVisible()
    await act(()=>vi.advanceTimersByTimeAsync(1))
    expect(screen.queryByText('合成甲')).toBeNull()
    expect(screen.getByText('reopen')).toBeVisible()
  }finally{api.unmount();vi.useRealTimers()}
})

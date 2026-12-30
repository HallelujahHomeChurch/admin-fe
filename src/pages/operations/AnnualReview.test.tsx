import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {expect,it,vi} from 'vitest'
import {useAuth} from '../../auth/auth-context'
import {WindowDesk} from './WindowDesk'
import {registrationGrants} from './registration-finance'
import {RegistrationWindows,type WindowProps} from './RegistrationWindows'
import type {AnnualEvent} from './annual-deadlines'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const id=crypto.randomUUID()
const code=id.slice(0,8).toUpperCase()+'-01'
const participant={subjectId:crypto.randomUUID(),revision:crypto.randomUUID(),position:1,state:'active'}
const entry={entryId:id,entryVersion:crypto.randomUUID(),mode:'live',state:'pending',participants:[participant],submittedAt:new Date().toISOString(),answers:[{label:'問題',value:'合成答案'}]}
function fixture(row=entry,assigned=false,capability='review'){
  const event={eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID(),authorityId:crypto.randomUUID(),
    opensAt:new Date().toISOString(),closesAt:new Date(Date.now()+3600000).toISOString(),phase:'open',trialCount:0,
    title:'合成年會',annual:true,boundAnnualOffice:true,roomsEnabled:false,paused:false,officeTables:true,
    itineraryEnabled:capability!=='itinerary',ticketDeskEnabled:capability!=='desk',ticketRegistrationEnabled:capability!=='registration',
    endsAt:new Date(Date.now()+86400000).toISOString(),liveCount:1,globalAdmin:!assigned,eventAdmin:assigned,assignmentId:assigned?crypto.randomUUID():undefined} as AnnualEvent
  const desk=vi.fn().mockResolvedValue({rows:[row],total:1})
  const challenge=vi.fn().mockResolvedValue(crypto.randomUUID())
  const overseas=vi.fn()
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge},overseas}} as unknown as ReturnType<typeof useAuth>)
  const table={eventId:event.eventId,eventVersion:event.eventVersion,view:'roster',headers:Array(14).fill('欄位'),until:new Date(Date.now()+90000).toISOString(),
    rows:[[code,'合成旅客','待審查','自行安排','不適用',...Array(9).fill('-')]],
    participantRefs:{[code]:{entryId:id,subjectId:participant.subjectId,review:'entry'}}}
  const officeView=vi.fn().mockResolvedValue(table)
  const decide=vi.fn().mockImplementation(async({decision})=>({...row,state:row.state==='pending'?(decision==='approve'?'confirmed':'rejected'):
    row.state==='cancel_pending'&&decision==='approve'?'canceled':'confirmed'}))
  const query=vi.fn().mockResolvedValue({rows:[event]})
  const api={query,desk,decide,officeView} as unknown as WindowProps['api']
  const grants={...registrationGrants([]),logistics:capability!=='review',documents:!['documents','review'].includes(capability)}
  const mount=()=>render(<WindowDesk api={api} event={event} grants={grants} assigned={assigned} back={vi.fn()}/>)
  return {mount,event,api,query,desk,decide,challenge,officeView,overseas,table}
}
const click=async(name:string)=>fireEvent.click(await screen.findByRole('button',{name}))
const cases=[
  ['pending','active','整單','整單'],
  ['cancel_pending','active','整單取消','整單取消'],
  ['confirmed','cancel_pending','取消報名','取消報名'],
  ['confirmed','append_pending','追加家屬','此人'],
  ['confirmed','reapply_pending','重新報名','重新報名'],
  ['confirmed','active','改為自行購票','此人'],
]
it.each(cases.flatMap(c=>[...['核准','拒絕'].map(d=>[...c,d])]))('uses one fresh original for %s %s %s %s %s without office reads',async(state,status,label,confirm,choice)=>{
  const row={...entry,state,participants:[{...participant,state:status,...(label==='改為自行購票'?{ticketChange:'pending'}:{})}]}
  const {mount,desk,decide,challenge,officeView,overseas}=fixture(row,choice==='拒絕')
  mount()
  await screen.findByRole('table',{name:'報名審核'})
  expect(screen.queryByText('合成答案')).toBeNull()
  await click('核對原單')
  expect(await screen.findByText('合成答案')).toBeVisible()
  expect(desk.mock.calls[1][0]).toMatchObject({entryId:id,page:1,size:1})
  await click(choice+label)
  if(choice==='核准'&&label==='重新報名')fireEvent.click(screen.getByRole('checkbox'))
  await click('確認'+choice+confirm)
  await waitFor(()=>expect(decide).toHaveBeenCalledOnce())
  expect(decide.mock.calls[0][0]).toMatchObject({entryId:id,entryVersion:entry.entryVersion,decision:choice==='核准'?'approve':'reject',
    ...(state==='confirmed'?{subjectId:participant.subjectId,personRevision:participant.revision}:{})})
  expect(challenge).not.toHaveBeenCalled()
  expect(officeView).not.toHaveBeenCalled()
  expect(overseas).not.toHaveBeenCalled()
})
it.each(['documents','itinerary','desk','registration'])('keeps bound annual reviews on one roster without %s or stay data',async missing=>{
  const {mount,desk,officeView,overseas}=fixture(entry,true,missing)
  mount()
  await screen.findByRole('table',{name:'總覽'})
  expect(desk).not.toHaveBeenCalled()
  expect(officeView).toHaveBeenCalledOnce()
  expect(overseas).not.toHaveBeenCalled()
  await click('待處理 (1)')
  fireEvent.click(screen.getByText(code))
  await click('審核申請')
  expect(await screen.findByRole('button',{name:'核准整單'})).toBeVisible()
  expect(desk).toHaveBeenCalledOnce()
})
it('refuses a changed original and requires a fresh list',async()=>{
  const {mount,desk,decide}=fixture()
  mount()
  await screen.findByRole('table',{name:'報名審核'})
  desk.mockResolvedValueOnce({rows:[{...entry,entryVersion:crypto.randomUUID()}],total:1})
  await click('核對原單')
  await screen.findByText(/無法核對報名資料/)
  expect(screen.queryByText('合成答案')).toBeNull()
  expect(decide).not.toHaveBeenCalled()
})
it.each([409,503])('retries a bound roster with a fresh proof and no fallback after %i',async status=>{
  const {mount,officeView,desk,challenge,decide}=fixture(entry,false,'documents')
  const first=crypto.randomUUID(),second=crypto.randomUUID()
  challenge.mockResolvedValueOnce(first).mockResolvedValueOnce(second)
  officeView.mockRejectedValueOnce({status})
  vi.useFakeTimers()
  try{
    mount()
    await act(async()=>vi.advanceTimersByTimeAsync(20))
    if(status===503){
      expect(screen.queryByText(/名單暫時無法讀取/)).toBeNull()
      expect(officeView).toHaveBeenCalledOnce()
      await act(async()=>vi.advanceTimersByTimeAsync(5500))
    }
  }finally{vi.useRealTimers()}
  expect(screen.queryByText('重新查詢基本審核名單')).toBeNull()
  expect(await screen.findByRole('table',{name:'總覽'})).toBeVisible()
  expect(challenge).toHaveBeenCalledTimes(2)
  expect(officeView.mock.calls.map(([request])=>request.proofId)).toEqual([first,second])
  expect(desk).not.toHaveBeenCalled()
  expect(decide).not.toHaveBeenCalled()
})

it.each([409,429,503])('retries a restricted desk read without any sensitive fallback after status %i',async status=>{
  const {mount,desk,officeView}=fixture()
  desk.mockRejectedValueOnce({status,retryAfter:1})
  mount()
  const retry=await screen.findByRole('button',{name:'重查審核名單'})
  if(status===429)expect(retry).toBeDisabled()
  await waitFor(()=>expect(retry).toBeEnabled(),{timeout:2500})
  fireEvent.click(retry)
  await screen.findByRole('table',{name:'報名審核'})
  expect(officeView).not.toHaveBeenCalled()
})
it('shows a verified empty review table without requesting a sensitive roster',async()=>{
  const {mount,desk,officeView,event}=fixture()
  event.liveCount=0
  desk.mockResolvedValue({rows:[],total:0})
  mount()
  expect(await screen.findByText('目前沒有報名資料。')).toBeVisible()
  expect(officeView).not.toHaveBeenCalled()
})
it('revokes the restricted drawer if the bound annual authority disappears',async()=>{
  const {mount,event,query,desk}=fixture()
  mount()
  await screen.findByRole('table',{name:'報名審核'})
  query.mockResolvedValue({rows:[{...event,boundAnnualOffice:false}]})
  await click('核對原單')
  await screen.findByText(/無法確認本場最新權限/)
  expect(desk).toHaveBeenCalledOnce()
  expect(screen.queryByText('合成答案')).toBeNull()
})

it.each([
  ['all','核准',false],['documents','拒絕',false],['documents','拒絕',true]
] as const)('reviews the selected room request on the bound roster %s %s blocked=%s',async(capability,choice,blocked)=>{
  const pending={choice:'friends',...(blocked?{invitationInvalid:true}:{groupId:crypto.randomUUID()})}
  const companion={...participant,subjectId:crypto.randomUUID(),revision:crypto.randomUUID(),position:2}
  const row={...entry,state:'confirmed',participants:[{...participant,pendingStay:{...pending,affectedPositions:[1,2]}},companion]}
  const {mount,decide,table}=fixture(row,false,capability)
  const other=code.slice(0,-1)+'2'
  table.rows[0][2]='已核准'
  table.rows.push([other,'合成同行者','已核准','自行安排','不適用',...Array(9).fill('-')])
  Object.assign(table,{stays:{[code]:{entryId:id,choice:'office',pending},[other]:{entryId:id,choice:'office'}},
    participantRefs:{[code]:{entryId:id,subjectId:participant.subjectId},[other]:{entryId:id,subjectId:companion.subjectId}}})
  mount()
  await click('待處理 (1)')
  expect((await screen.findAllByText('同房調整待審')).length).toBeGreaterThan(0)
  fireEvent.click(screen.getByText(code))
  expect(screen.queryByRole('button',{name:'審核申請'})).toBeNull()
  await click('審核同房調整')
  if(blocked)expect(await screen.findByRole('button',{name:'核准同房調整'})).toBeDisabled()
  await click(choice+'同房調整')
  expect(await screen.findByText(/確定.*合成旅客.*合成同行者.*同房調整/)).toBeVisible()
  await click('確認'+choice+'同房調整')
  await waitFor(()=>expect(decide).toHaveBeenCalledOnce())
  expect(decide.mock.calls[0][0]).toMatchObject({entryId:id,entryVersion:entry.entryVersion,subjectId:participant.subjectId,
    personRevision:participant.revision,decision:choice==='核准'?'approve':'reject'})
})

it.each(['approve','reject','cancel_pending','confirmed','cancel_person'])('routes basic staff to original initial review only (%s)',async mode=>{
  const state=mode==='approve'||mode==='reject'?'pending':mode==='cancel_person'?'confirmed':mode
  const row={...entry,state,participants:[{...participant,state:mode==='cancel_person'?'cancel_pending':'active'}]}
  const {api,event,decide,officeView,challenge}=fixture(row)
  Object.assign(event,{globalAdmin:false,eventAdmin:false,officeTables:false})
  render(<RegistrationWindows api={api} grants={registrationGrants([])} client={{} as WindowProps['client']} events={[]} assigned back={vi.fn()}/>)
  await click('核對原單')
  await screen.findByText('合成答案')
  expect(screen.getByRole('button',{name:'返回名冊'})).toBeVisible()
  expect(screen.queryByRole('button',{name:/整單取消|取消報名|代填人|退回資料|移交代辦|同房調整/})).toBeNull()
  if(state==='pending'){
    const choice=mode==='approve'?'核准':'拒絕'
    await click(choice+'整單')
    await click('確認'+choice+'整單')
    await waitFor(()=>expect(decide).toHaveBeenCalledOnce())
    expect(decide.mock.calls[0][0]).toMatchObject({entryId:id,entryVersion:entry.entryVersion,decision:mode})
    expect(decide.mock.calls[0][0]).not.toHaveProperty('subjectId')
  }else expect(decide).not.toHaveBeenCalled()
  expect(officeView).not.toHaveBeenCalled()
  expect(challenge).not.toHaveBeenCalled()
})

it('sorts only the current review page without issuing another sensitive query',async()=>{
  const {mount,desk}=fixture()
  const first={...entry,entryId:'10000000-0000-4000-8000-000000000001'}
  const last={...entry,entryId:'90000000-0000-4000-8000-000000000002'}
  desk.mockResolvedValue({rows:[last,first],total:11})
  mount()
  await screen.findByRole('table',{name:'報名審核'})
  const column=screen.getByRole('columnheader',{name:/報名編號/})
  fireEvent.click(column.querySelector('button')!)
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('10000000')
  fireEvent.click(column.querySelector('button')!)
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('90000000')
  expect(desk).toHaveBeenCalledOnce()
})

import {useRegistrations} from './annual-registration'
import {act,fireEvent,render,renderHook,screen,waitFor} from '@testing-library/react'
import {expect,it,vi} from 'vitest'
import {ItineraryDesk} from './ItineraryDesk'
import * as tools from './ticket-tools'
import {exportTrips,travelers,mergeTrips} from './itinerary'
import type {OfficeTable} from './office-rows'
import type {Person} from './usePassports'

const id=()=>crypto.randomUUID()
const challenge=vi.hoisted(()=>vi.fn(async()=>crypto.randomUUID()))
vi.mock('../../auth/auth-context',()=>({useAuth:()=>({api:{registrationOffice:{challenge}}})}))
const event={canViewOverseas:true,eventId:id(),eventVersion:id(),authorityId:id(),eventAdmin:true,assignmentId:id(),paused:false,itineraryEnabled:true}
const person={entryId:id(),subjectId:id(),revision:id(),mode:'special',code:'AAA-01',editable:true,out:true,back:false}
const visitor={...person,entryId:id(),subjectId:id(),code:'BBB-01',mode:'overseas',out:false}
const office={...person,entryId:id(),subjectId:id(),code:'CCC-01',mode:'office',editable:false}
const table={...event,until:new Date(Date.now()+120000).toISOString(),rows:[[person.code,'王小美'],[office.code,'王小美']],participantRefs:{[person.code]:person,[office.code]:office}} as unknown as OfficeTable
const guests=[{Entry:visitor.entryId,Subject:visitor.subjectId,Code:visitor.code,Name:'Sam',GroupLabel:'團一'}] as Person[]
const rows=[person,visitor,office]
const list={...event,until:new Date(Date.now()+60000).toISOString(),rows}
const leg={direction:'out',flight:'CI123',route:'TPE-KUL',date:'2027-04-01',time:'11:30',zone:'Asia/Taipei',ticketNumber:'000123'}
function setup(filter:string,target?:typeof person){
  const officeView=vi.fn().mockImplementation(({itinerary:q})=>{
    if(q.action!=='detail')return list
    const p=rows.find(r=>r.subjectId===q.people[0].subjectId)
    return {...list,rows:[{...p,legs:p?.out?[leg]:[]}]}
  })
  const api={officeView,query:async()=>({rows:[event]})}
  render(<ItineraryDesk event={event as never} api={api as never} guests={guests} table={table} filter={filter} target={target}/>)
  return officeView
}

it.each(['all','overseas'])('only shows members on the restricted legacy itinerary (%s)',async filter=>{
  const restricted={...event,canViewOverseas:false}
  const officeView=vi.fn().mockResolvedValue({...list,rows:[{...person,mode:'overseas'},visitor,{...visitor,entryId:id(),mode:'review',editable:false}]})
  const api={officeView,query:async()=>({rows:[restricted]})}
  render(<ItineraryDesk event={restricted as never} api={api as never} guests={guests} table={table} filter={filter}/>)
  expect(await screen.findByText('王小美')).toBeVisible()
  expect(screen.getByText('海外')).toBeVisible()
  expect(screen.queryByText('Sam')).toBeNull()
  expect(screen.getByRole('searchbox')).toHaveAttribute('placeholder','搜尋姓名或編號')
})
it('only shows overseas passengers, opens a full-key detail and never sends a ticket purchase',async()=>{
  const api=setup('overseas')
  expect(await screen.findByText('Sam')).toBeVisible()
  const filter=screen.getByRole('searchbox')
  fireEvent.change(filter,{target:{value:'其他團'}})
  expect(screen.queryByText('Sam')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'清除搜尋'}))
  expect(filter).toHaveFocus()
  expect(screen.getByText('Sam')).toBeVisible()
  expect(screen.queryByText('王小美')).toBeNull()
  expect(screen.queryByText('登記機票')).toBeNull()
  expect(screen.queryByRole('checkbox',{name:/Sam/})).toBeNull()
  fireEvent.click(screen.getByText('查看'))
  await screen.findByRole('dialog')
  expect(screen.queryByText('登記機票')).toBeNull()
  expect(screen.queryByText('編輯機票')).toBeNull()
  expect(challenge).toHaveBeenCalledWith(expect.objectContaining({action:'roster'}),expect.anything())
  expect(api.mock.calls[1][0].view).toBe('tickets')
  expect(api.mock.calls[1][0].itinerary.people).toEqual([{entryId:visitor.entryId,subjectId:visitor.subjectId}])
  expect(api.mock.calls[1][0]).not.toHaveProperty('ticketDesk')
})
it('only reads an individual on request and voids one leg against its revision',async()=>{
  const api=setup('all',person)
  expect(api).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('查看機票行程'))
  expect(await screen.findByText('000123')).toBeVisible()
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(true)
  try{
    fireEvent.click(screen.getByText('撤銷去程'))
    await waitFor(()=>expect(api).toHaveBeenCalledTimes(2))
    expect(api.mock.calls[1][0].itinerary).toMatchObject({action:'void',selectedOnly:true,direction:'out',people:[{entryId:person.entryId,subjectId:person.subjectId,revision:person.revision}]})
  }finally{confirm.mockRestore()}
})
it('keeps office receipts read-only in the itinerary viewer',async()=>{
  setup('all',office)
  fireEvent.click(screen.getByText('查看機票行程'))
  expect(await screen.findByText('000123')).toBeVisible()
  expect(screen.queryByText('撤銷去程')).toBeNull()
  expect(screen.queryByText('編輯機票')).toBeNull()
})
it('rejects ambiguous identities, incomplete exports, stale access and attempts to make bookings writable',()=>{
  const valid=travelers(list,table,guests)
  expect(valid.rows.map(p=>p.name)).toEqual(['王小美','Sam','王小美'])
  expect(()=>exportTrips({...valid,partial:true})).toThrow()
  expect(()=>exportTrips(valid)).toThrow()
  const masked={...table,rows:[[person.code,'資料待確認'],[office.code,'王小美']]} as OfficeTable
  expect(travelers(list,masked,guests).partial).toBe(true)
  expect(()=>travelers({...list,rows:[person]},masked,guests,person)).toThrow()
  expect(()=>travelers(list,table,[...guests,...guests])).toThrow()
  expect(travelers({...list,rows:[{...office,mode:'review'}]},table,guests).partial).toBe(true)
  const partial=travelers(list,table,[])
  expect(partial.partial).toBe(true)
  expect(partial.rows.map(p=>p.code)).toEqual([person.code,office.code])
  expect(()=>travelers({...list,rows:[person,person]},table,guests)).toThrow()
  expect(()=>travelers({...list,rows:[{...office,editable:true}]},table,guests)).toThrow()
  expect(()=>travelers({...list,eventVersion:id()},table,guests)).toThrow()
  expect(()=>travelers({...list,rows:[office]},table,guests,person)).toThrow()
})

it('sends the reviewed identity and itinerary only through the existing office client',async()=>{
  const {createRegistrationWindowsClient}=await import('@hallelujahhomechurch/operations-client')
  const requests:Record<string,unknown>[]=[]
  const api=createRegistrationWindowsClient({
    baseUrl:location.origin,getAccessToken:async()=>'synthetic',refreshAfterUnauthorized:async()=>null,
    async fetcher(input){
      const request=input as Request
      expect(new URL(request.url).pathname).toBe('/api/admin/operations/registrations/windows/office-view')
      requests.push(await request.json())
      return Response.json(requests.length===1?{...list,rows:[{...person,legs:[leg]}]}:{...list,rows:[person]})
    }
  }).admin
  render(<ItineraryDesk event={event as never} api={api as never} guests={guests} table={table} filter="all" target={person}/>)
  fireEvent.click(screen.getByText('查看機票行程'))
  fireEvent.click(await screen.findByText('編輯機票'))
  fireEvent.change(screen.getByDisplayValue('000123'),{target:{value:'000124'}})
  fireEvent.click(screen.getByRole('button',{name:'儲存'}))
  await screen.findByText('已儲存')
  expect(requests[1]).not.toHaveProperty('ticketDesk')
  expect(requests[1].itinerary).toEqual({action:'save',selectedOnly:true,operationId:expect.any(String),people:[
    {entryId:person.entryId,subjectId:person.subjectId,revision:person.revision,legs:[{...leg,ticketNumber:'000124'}]},
  ]})
})

it('identifies both booking methods in the exported itinerary',()=>{
  const sheet=vi.spyOn(tools,'downloadSheet').mockImplementation(()=>{})
  try{
    exportTrips(travelers({...list,rows:[{...office,back:true,legs:[{...leg,office:true},{...leg,direction:'back',flight:'CI222',selfArranged:true}]}]},table,guests))
    const xml=sheet.mock.calls[0][1]
    expect(xml).toContain('回程自行安排')
    expect(xml).toContain('代訂 · CI123')
    expect(xml).toContain('自行安排 · CI222')
  }finally{sheet.mockRestore()}
})

it('exports only the complete current selection',()=>{
  const sheet=vi.spyOn(tools,'downloadSheet').mockImplementation(()=>{})
  try{
    const data=travelers({...list,rows:[{...person,legs:[leg]}]},table,guests)
    for(const selected of [[],[person,person],[person,visitor],[office],[{...person,revision:id()}]]){
      expect(()=>exportTrips(data,selected)).toThrow()
    }
    expect(sheet).not.toHaveBeenCalled()
    exportTrips(data,[person])
    expect(sheet).toHaveBeenCalledOnce()
    expect(sheet.mock.calls[0][0]).toBe('所選行程')
  }finally{sheet.mockRestore()}
})

it('merges exactly the selected trips without extending access for the rest',()=>{
  const previous=travelers(list,table,guests)
  const next=travelers({...list,until:new Date(Date.now()+120000).toISOString(),rows:[{...visitor,out:true},{...person,back:true}]},table,guests)
  const updated=mergeTrips(previous,next,[person,visitor])
  expect(updated.until).toBe(previous.until)
  expect(()=>mergeTrips({...previous,until:new Date(0).toISOString()},next,[person,visitor])).toThrow()
  expect(updated.rows).toEqual([next.rows[1],next.rows[0],previous.rows[2]])
  expect(()=>mergeTrips(previous,next,[visitor])).toThrow()
  expect(()=>mergeTrips(previous,next,[visitor,office])).toThrow()
})

it('requests a partial batch and keeps the unselected member in the table',async()=>{
  const tickets=rows.map(row=>({...row,progress:'pending',canRegister:true,canEdit:false,legs:[]}))
  const officeView=vi.fn().mockResolvedValueOnce({...list,rows:tickets})
    .mockResolvedValueOnce({...list,rows:tickets.slice(0,2).map(row=>({...row,progress:'booking'}))})
  const api={officeView,query:async()=>({rows:[event]})}
  const {result}=renderHook(()=>useRegistrations({api:api as never,event:event as never},table,guests,false,vi.fn()))
  await waitFor(()=>expect(result.current.data?.rows).toHaveLength(3))
  await act(()=>result.current.registerBatch([person,visitor].map(({entryId,subjectId,revision})=>({entryId,subjectId,revision,legs:[{...leg,direction:'out'}]}))))
  expect(officeView.mock.calls[1][0].itinerary).toMatchObject({action:'batch',selectedOnly:true})
  expect(result.current.data?.rows.map(r=>r.progress)).toEqual(['booking','booking','pending'])
})

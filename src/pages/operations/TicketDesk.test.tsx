import { TicketDesk } from './TicketDesk'
import { today } from './fees/statement'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { RegistrationsPage } from './RegistrationsPage'
import { TicketPurchase } from './TicketPurchase'
import { ticketSheet } from './ticket-tools'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const event={eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID(),assignmentId:crypto.randomUUID(),
  authorityId:crypto.randomUUID(),title:'合成年會',ticketOperator:true,annual:true,paused:false,officeTables:true,liveCount:0}
const code='ABCDEF12-01'
const other='ABCDEF12-02'
const desk={...event,batchId:crypto.randomUUID(),until:new Date(Date.now()+60000).toISOString(),
  rows:[{code,name:'合成甲',mine:false,state:'ready',groups:[{family:'北區',home:'一園'},{family:'南區',home:'二園'}]},
    {code:other,name:'合成乙',mine:false,state:'assigned',groups:[{family:'北區',home:'二園'}]}]}
async function setup(){
  const profile={id:crypto.randomUUID(),permissions:[],roles:[],annualDesk:true}
  const challenge=vi.fn(async()=>crypto.randomUUID())
  const windows={query:vi.fn().mockResolvedValue({rows:[event]}),desk:vi.fn(),officeView:vi.fn().mockResolvedValue(desk)}
  vi.mocked(useAuth).mockReturnValue({status:'authenticated',authorizationStatus:'available',profile,
    refreshProfile:vi.fn().mockResolvedValue(profile),api:{registrationOffice:{challenge}},operationsApi:{windows,registrations:{}}} as unknown as ReturnType<typeof useAuth>)
  render(<RouterProvider router={createMemoryRouter([{path:'/',element:<RegistrationsPage/>}])}/>)
  fireEvent.click(await screen.findByText('查詢代訂清單'))
  await screen.findByText('合成甲')
  return {...windows,challenge}
}
it('opens a ticket-only session without registration permissions and never fetches the roster',async()=>{
  const api=await setup()
  expect(api.desk).not.toHaveBeenCalled()
  expect(api.challenge).toHaveBeenCalledWith(expect.objectContaining({assignmentId:event.assignmentId,action:'tickets'}),expect.anything())
  expect(document.body.textContent).not.toMatch(/費用|下載|場次設定|一般審核|查閱乘客|完整名冊/)
  fireEvent.change(screen.getByLabelText('家族'),{target:{value:'北區'}})
  await waitFor(()=>expect(screen.getByLabelText('家族')).toHaveValue('北區'))
  fireEvent.change(screen.getByLabelText('家園'),{target:{value:'二園'}})
  await waitFor(()=>expect(screen.queryByText('合成甲')).toBeNull())
  expect(screen.getByText('合成乙')).toBeVisible()
  fireEvent.click(screen.getByRole('checkbox',{name:/合成乙/}))
  expect(screen.getByText('查詢原交易')).toBeEnabled()
  expect(screen.queryByText('核實出票')).toBeNull()
  act(()=>window.dispatchEvent(new Event('pagehide')))
  expect(screen.queryByText('合成乙')).toBeNull()
})
it('requires confirmation and checks uncertain booking starts by operation ID without replay',async()=>{
  const api=await setup()
  fireEvent.click(screen.getByRole('checkbox',{name:/合成甲/}))
  fireEvent.click(screen.getByText('開始訂票'))
  expect(api.officeView).toHaveBeenCalledTimes(1)
  api.officeView.mockRejectedValueOnce(new Error())
  fireEvent.click(screen.getByText('確認開始訂票'))
  fireEvent.click(await screen.findByText('查詢原操作'))
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(3))
  const command=api.officeView.mock.calls[1][0].ticketDesk
  expect(command).toMatchObject({action:'claim',batchId:desk.batchId,codes:[code]})
  expect(api.officeView.mock.calls[2][0].ticketDesk).toMatchObject({action:'status',operationId:command.operationId})
  expect(api.challenge).toHaveBeenCalledTimes(3)
})
it('uses the same form for historical purchases and splits the charge across passengers',()=>{
  const save=vi.fn()
  render(<TicketPurchase names={new Map([[code,'合成甲']])} nextRef="T-0001" nextOrder="O-0001" codes={[code,other]} save={save}/>)
  expect(screen.getByLabelText('交易日')).toHaveValue(today())
  expect(screen.getByLabelText('購票日')).toHaveValue(today())
  fireEvent.change(screen.getByLabelText('交易日'),{target:{value:'2026-12-01'}})
  expect(screen.getByLabelText('購票日')).toHaveValue('2026-12-01')
  fireEvent.change(screen.getByLabelText('實扣總額'),{target:{value:'201'}})
  fireEvent.click(screen.getByText('登記並完成訂票'))
  const purchase=save.mock.calls[0][0]
  expect(purchase).toMatchObject({ref:'T-0001',order:'O-0001',payer:'office',purchaseDate:'2026-12-01',amount:201,
    lines:[{code,amount:101,ticketNumber:''},{code:other,amount:100,ticketNumber:''}]})
  const xml=ticketSheet([{...purchase,platformOrder:'=<tag>',bookingCode:'00123',notes:'內部備註'}])
  expect(xml).toContain('ss:Type="String">00123')
  expect(xml).toContain('=&lt;tag&gt;')
  expect(xml).not.toMatch(/Formula|內部備註|undefined/)
})

it('checks the exact visible charge revisions and clears confirmation on segment changes',()=>{
  const save=vi.fn()
  const revision=crypto.randomUUID()
  render(<TicketPurchase names={new Map()} nextRef="T-0002" nextOrder="O-0002" codes={[code]} save={save}
    history={[{revision,ref:'T-0001',order:'O-0001',payer:'office',date:'2026-11-01',amount:200,lines:[{code,leg:'out',amount:200}]}]}/>)
  fireEvent.change(screen.getByLabelText('交易日'),{target:{value:'2026-12-01'}})
  fireEvent.change(screen.getByLabelText('實扣總額'),{target:{value:'201'}})
  fireEvent.click(screen.getByText('登記並完成訂票'))
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.change(screen.getByLabelText('航段'),{target:{value:'back'}})
  expect(screen.queryByRole('checkbox')).toBeNull()
  fireEvent.change(screen.getByLabelText('航段'),{target:{value:'out'}})
  expect(screen.getByRole('checkbox')).not.toBeChecked()
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByText('登記並完成訂票'))
  expect(save.mock.calls[0][0]).toMatchObject({confirmDuplicate:true,reviewedRevisions:[revision]})
})

it('remembers only the operation ID before sending and requires checking before dismissal',async()=>{
  const api=await setup()
  fireEvent.click(screen.getByRole('checkbox',{name:/合成甲/}))
  fireEvent.click(screen.getByText('開始訂票'))
  api.officeView.mockImplementationOnce(()=>new Promise(()=>{}))
  fireEvent.click(screen.getByText('確認開始訂票'))
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(2))
  const id=api.officeView.mock.calls[1][0].ticketDesk.operationId
  expect(Object.values(sessionStorage)).toContain(id)
  expect(JSON.stringify(sessionStorage)).not.toContain(code)
  act(()=>window.dispatchEvent(new Event('pagehide')))
  render(<RouterProvider router={createMemoryRouter([{path:'/',element:<RegistrationsPage/>}])}/>)
  await screen.findByText(id)
  expect(screen.queryByText(/清除提示/)).toBeNull()
  api.officeView.mockResolvedValueOnce({...desk,completed:false})
  fireEvent.click(screen.getByText('查詢原操作'))
  fireEvent.click(await screen.findByText(/已與主管核對/))
  expect(Object.values(sessionStorage)).not.toContain(id)
  expect(api.officeView.mock.calls[2][0].ticketDesk).toMatchObject({action:'status',operationId:id})
})
it('lists all ticket segments, protects administrative notes, and sends changed files back for review',async()=>{
  const api=await setup()
  const purchase={ref:'T-0001',order:'O-0001',payer:'office',amount:501,date:'2026-01-01',platformOrder:'ORDER1',
    lines:[{code,leg:'out',amount:501,ticketNumber:'0004321'}]}
  api.officeView.mockResolvedValueOnce({...desk,
    rows:[{...desk.rows[0],state:'assigned',mine:true,englishName:'CHEN TEST'},
      {...desk.rows[1],state:'blocked',changed:true,englishName:'CHANG TEST'}],
    notes:[{id:'1',code:other,text:'同工可見',audience:'ticket'},{id:'2',code:other,text:'PRIVATE',audience:'admin'}],
    purchases:[purchase,{...purchase,ref:'T-0002',lines:[{code,leg:'back',amount:500,ticketNumber:'0004322'}]},
      {...purchase,ref:'T-0003',lines:[{code:other,leg:'out',amount:123,ticketNumber:'0004323'}]}]})
  fireEvent.click(screen.getByText('重新查詢'))
  expect(await screen.findByText('CHEN TEST')).toBeVisible()
  const segments=screen.getAllByText(/NT\$/,{selector:'summary'})
  expect(segments).toHaveLength(3)
  for(const segment of segments)fireEvent.click(segment)
  expect(screen.getByText(/0004321/)).toBeVisible()
  expect(screen.getByText(/0004322/)).toBeVisible()
  expect(screen.getByText(/0004323/)).toBeVisible()
  expect(screen.getByText('CHANG TEST')).toBeVisible()
  expect(screen.getByText('同工可見')).toBeVisible()
  expect(screen.queryByText('編輯紀錄')).toBeNull()
  expect(screen.getByText('請管理員核對最新資料後再開始訂票。')).toBeVisible()
  expect(document.body.textContent).not.toMatch(/PRIVATE|下載|登記購票|查無可見交易/)
  fireEvent.click(screen.getByRole('checkbox',{name:/合成甲/}))
  expect(screen.queryByText('登記購票')).toBeNull()
})
it('offers only selected passengers, office and valid external payers to operators',()=>{
  render(<TicketPurchase names={new Map([[code,'甲'],[other,'乙']])} codes={[code]} save={vi.fn()}/>)
  const select=screen.getByLabelText('付款人') as HTMLSelectElement
  expect(Array.from(select.options,o=>o.value)).toEqual(['office',code,'external'])
  fireEvent.change(select,{target:{value:'external'}})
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
  for(const cell of ['本人','合成家族','合成家園','10','已出票','400','LIN TEST','001122'])expect(xml).toContain('>'+cell+'</Data>')
})

function setupManager(ticketRevision?:string){
  const manager={...event,globalAdmin:true,ticketOperator:false,assignmentId:undefined,canExportTickets:true}
  const accountId=crypto.randomUUID()
  const result={...desk,ticketRevision,operators:[{id:accountId,name:'合成主管'}],purchases:[]}
  const officeView=vi.fn().mockResolvedValue(result)
  const api={officeView,query:vi.fn().mockResolvedValue({rows:[manager]})}
  vi.mocked(useAuth).mockReturnValue({profile:{id:crypto.randomUUID()},api:{registrationOffice:{challenge:async()=>crypto.randomUUID()}}} as unknown as ReturnType<typeof useAuth>)
  render(<TicketDesk api={api as never} event={manager as never} back={vi.fn()} allowExport/>)
  fireEvent.click(screen.getByText('查詢代訂清單'))
  return {officeView,accountId}
}

it.each([crypto.randomUUID(),undefined,'invalid'])('validates ticket revision %s before adding an operator',async ticketRevision=>{
  const {officeView}=setupManager(ticketRevision)
  const accountId=crypto.randomUUID()
  fireEvent.click(await screen.findByText('票務同工與共用航班'))
  fireEvent.change(screen.getByLabelText('票務同工帳號 UUID'),{target:{value:accountId}})
  fireEvent.click(screen.getByText('新增票務同工'))
  fireEvent.click(screen.getByText('確認送出'))
  if(!ticketRevision||ticketRevision==='invalid'){
    expect(await screen.findByText('票務版本已失效，請重新查詢。')).toBeVisible()
    expect(officeView).toHaveBeenCalledTimes(1)
    return
  }
  await waitFor(()=>expect(officeView).toHaveBeenCalledTimes(2))
  expect(officeView.mock.calls[1][0].ticketDesk).toMatchObject({action:'addOperator',ticketRevision,accountId})
})

it('binds operator removal to the current ticket revision and limits downloads to reconciliation',async()=>{
  const ticketRevision=crypto.randomUUID()
  const {officeView,accountId}=setupManager(ticketRevision)
  fireEvent.click(await screen.findByText('票務同工與共用航班'))
  expect(screen.queryByText('匯出 Excel')).toBeNull()
  fireEvent.click(screen.getByText('撤銷'))
  fireEvent.click(screen.getByText('確認送出'))
  await waitFor(()=>expect(officeView).toHaveBeenCalledTimes(2))
  expect(officeView.mock.calls[1][0].ticketDesk).toMatchObject({action:'removeOperator',ticketRevision,accountId})
  await screen.findByText('票務對帳')
  officeView.mockResolvedValueOnce({...desk,purchases:[{ref:'T-0001',order:'O-0001',payer:'office',date:'2026-01-01',amount:500,lines:[{code,leg:'both',amount:500}]}]})
  fireEvent.click(screen.getByText('票務對帳'))
  expect(await screen.findByText('匯出 Excel')).toBeVisible()
  expect(screen.getByRole('table')).toHaveTextContent('500')
  expect(screen.queryByLabelText('搜尋代訂')).toBeNull()
})

it.each([crypto.randomUUID(),undefined])('requires the current flight revision %s when recording a charge',async ticketRevision=>{
  const api=await setup()
  const assigned={...desk,rows:[{...desk.rows[0],mine:true,state:'assigned'}],purchases:[],
    nextRef:'T-0001',nextOrder:'O-0001',ticketRevision:crypto.randomUUID()}
  api.officeView.mockResolvedValueOnce(assigned).mockResolvedValueOnce({...assigned,ticketRevision,selectedPurchases:[]})
  fireEvent.click(screen.getByText('重新查詢'))
  await screen.findByText('本人承辦')
  fireEvent.click(screen.getByRole('checkbox',{name:/合成甲/}))
  fireEvent.click(screen.getByText('查詢原交易'))
  fireEvent.click(await screen.findByText('登記購票'))
  fireEvent.change(screen.getByLabelText('實扣總額'),{target:{value:'500'}})
  fireEvent.click(screen.getByText('登記並完成訂票'))
  if(!ticketRevision){
    expect(await screen.findByText('票務版本已失效，請重新查詢。')).toBeVisible()
    expect(api.officeView).toHaveBeenCalledTimes(3)
    return
  }
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(4))
  expect(api.officeView.mock.calls[3][0].ticketDesk).toMatchObject({action:'charge',completeBooking:true,ticketRevision,codes:[code]})
})

it.each([
  ['assigned','訂票中 · 需處理'],
  ['issued','已出票 · 需處理'],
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
  fireEvent.click(screen.getByText('查詢代訂清單'))
  await screen.findByText('已出票 · 需處理')
  for(const name of [/需處理 1/,/已出票 1/]){
    fireEvent.click(screen.getByRole('button',{name}))
    expect(screen.getByText('已出票 · 需處理')).toBeVisible()
    expect(screen.queryByText('合成乙')).toBeNull()
  }
  const select=screen.getByRole('checkbox',{name:/合成甲/})
  expect(select).toBeEnabled()
  fireEvent.click(select)
  fireEvent.click(screen.getByText('查詢原交易'))
  fireEvent.click(await screen.findByText('編輯紀錄'))
  expect(screen.getByLabelText('電子機票票號')).toBeEnabled()
  expect(screen.getByLabelText('交易日')).toHaveAttribute('readonly')
  fireEvent.click(screen.getByText('返回核對'))
  fireEvent.click(screen.getByText('登記購票'))
  fireEvent.change(screen.getByLabelText('交易日'),{target:{value:'2025-12-01'}})
  expect(screen.getByLabelText('購票日')).toHaveValue('2025-12-01')
})

it('checks an assigned passenger before opening a single charge and keeps dates together by default',async()=>{
  const api=await setup()
  const current={...desk,purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001',ticketRevision:crypto.randomUUID()}
  api.officeView.mockResolvedValue(current)
  fireEvent.click(screen.getByText('登記購票'))
  await screen.findByLabelText('實扣總額')
  expect(api.officeView.mock.calls[1][0].ticketDesk).toMatchObject({action:'charges',codes:[other]})
  expect(screen.queryByText('平分本筆')).toBeNull()
  expect(screen.queryByLabelText('分攤金額')).toBeNull()
  expect(screen.getByLabelText('交易編號')).not.toBeVisible()
  fireEvent.change(screen.getByLabelText('購票日'),{target:{value:'2025-11-03'}})
  fireEvent.change(screen.getByLabelText('實扣總額'),{target:{value:'12629'}})
  api.officeView.mockResolvedValueOnce({...current,rows:current.rows.map(r=>r.code===other?{...r,state:'issued',paid:true}:r)})
  fireEvent.click(screen.getByText('登記並完成訂票'))
  expect(await screen.findByText('已登記購票，訂票完成')).toBeVisible()
  expect(screen.queryByRole('button',{name:'完成訂票'})).toBeNull()
  await waitFor(()=>expect(api.officeView).toHaveBeenCalledTimes(3))
  expect(api.officeView.mock.calls[2][0].ticketDesk.purchase).toMatchObject({date:'2025-11-03',purchaseDate:'2025-11-03',amount:12629,lines:[{code:other,amount:12629}]})
})

it('does not open a new charge when another operator has just recorded one',async()=>{
  const api=await setup()
  const purchase={ref:'T-0001',order:'O-0001',payer:'office',amount:100,date:'2025-01-01',
    revision:crypto.randomUUID(),lines:[{code:other,amount:100,leg:'both'}]}
  api.officeView.mockResolvedValueOnce({...desk,purchases:[purchase],selectedPurchases:[purchase]})
  fireEvent.click(screen.getByText('登記購票'))
  expect(await screen.findByText('交易或乘客資料已變更，請重新核對。')).toBeVisible()
  expect(screen.queryByText('登記並完成訂票')).toBeNull()
  expect(api.officeView).toHaveBeenCalledTimes(2)
})

it('rechecks the full order before opening a ticket number update',async()=>{
  const api=await setup()
  const order={order:'O-0001',payer:'office',amount:100,date:'2025-01-01'}
  const purchases=[code,other].map((c,i)=>({...order,ref:'T-000'+(i+1),revision:crypto.randomUUID(),lines:[{code:c,amount:100,leg:'both'}]}))
  const result={...desk,rows:desk.rows.map(r=>({...r,state:'issued'})),purchases}
  api.officeView.mockResolvedValueOnce(result).mockResolvedValueOnce({...result,selectedPurchases:purchases})
  fireEvent.click(screen.getByText('重新查詢'))
  fireEvent.click((await screen.findAllByText('更新票號'))[0])
  expect(await screen.findByLabelText('電子機票票號')).toBeEnabled()
  expect(api.officeView.mock.calls[2][0].ticketDesk).toMatchObject({action:'charges',codes:[code,other]})
  expect(screen.getByLabelText('實扣總額')).toHaveAttribute('readonly')
})

it('starts booking in one confirmation and shows the server-recorded handler',async()=>{
  const api=await setup()
  expect(document.body.textContent).not.toMatch(/認領|我的案件/)
  fireEvent.click(screen.getByRole('button',{name:'開始訂票'}))
  expect(screen.getByText('核對訂票乘客')).toBeVisible()
  expect(document.body.textContent).not.toMatch(/自動記錄|鎖定|生日|性別/)
  expect(api.officeView).toHaveBeenCalledTimes(1)
  api.officeView.mockResolvedValueOnce({...desk,rows:[{...desk.rows[0],state:'assigned',mine:true,handler:'合成同工'}]})
  fireEvent.click(screen.getByRole('button',{name:'確認開始訂票'}))
  expect(await screen.findByText('合成同工')).toBeVisible()
  expect(screen.getByText('訂票中',{selector:'span'})).toBeVisible()
  const command=api.officeView.mock.calls[1][0].ticketDesk
  expect(command).toMatchObject({action:'claim',codes:[code],batchId:desk.batchId})
  expect(command).not.toHaveProperty('accountId')
  expect(api.officeView).toHaveBeenCalledTimes(2)
})

it('recovers a rejected concurrent purchase with fresh defaults and no automatic write',async()=>{
  const api=await setup()
  const current={...desk,purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001',ticketRevision:crypto.randomUUID()}
  api.officeView.mockResolvedValue(current)
  fireEvent.click(screen.getByText('登記購票'))
  fireEvent.change(await screen.findByLabelText('實扣總額'),{target:{value:'12629'}})
  fireEvent.change(screen.getByLabelText('電子機票票號'),{target:{value:'0012300'}})
  api.officeView.mockRejectedValueOnce({name:'OperationsApiError',status:409})
  fireEvent.click(screen.getByText('登記並完成訂票'))
  const resume=await screen.findByText('繼續未完成的登記')
  api.officeView.mockResolvedValue({...current,nextRef:'T-0002',nextOrder:'O-0002'})
  fireEvent.click(resume)
  expect(await screen.findByLabelText('實扣總額')).toHaveValue(12629)
  expect(screen.getByLabelText('電子機票票號')).toHaveValue('0012300')
  expect(screen.getByLabelText('交易編號')).toHaveValue('T-0002')
  expect(api.officeView.mock.calls.at(-1)?.[0].ticketDesk.action).toBe('charges')
})
it.each([false,true])('rechecks a hidden draft before restoring it, changed revision %s',async changed=>{
  const api=await setup()
  const current={...desk,purchases:[],selectedPurchases:[],nextRef:'T-0001',nextOrder:'O-0001',ticketRevision:crypto.randomUUID()}
  api.officeView.mockResolvedValue(current)
  fireEvent.click(screen.getByText('登記購票'))
  fireEvent.change(await screen.findByLabelText('實扣總額'),{target:{value:'12629'}})
  fireEvent.change(screen.getByLabelText('電子機票票號'),{target:{value:'0012300'}})
  const hidden=vi.spyOn(document,'hidden','get')
  try{
    hidden.mockReturnValue(true)
    act(()=>document.dispatchEvent(new Event('visibilitychange')))
    expect(screen.queryByLabelText('實扣總額')).toBeNull()
    expect(JSON.stringify(sessionStorage)).not.toContain('0012300')
    hidden.mockReturnValue(false)
    api.officeView.mockResolvedValue({...current,nextRef:'T-0002',nextOrder:'O-0002',ticketRevision:changed?crypto.randomUUID():current.ticketRevision})
    act(()=>document.dispatchEvent(new Event('visibilitychange')))
    if(!changed){
      fireEvent.click(await screen.findByText('查詢代訂清單'))
      await screen.findByText('合成甲')
      api.officeView.mockRejectedValueOnce(new Error('connection lost'))
      fireEvent.click(screen.getByText('繼續未完成的登記'))
      await screen.findByText('查詢失敗，請確認場次、權限及資料版本後再試。')
    }
    fireEvent.click(await screen.findByText('繼續未完成的登記'))
    if(changed){
      expect(await screen.findByText('交易或乘客資料已變更，請重新核對。')).toBeVisible()
      expect(screen.queryByLabelText('實扣總額')).toBeNull()
    }else{
      expect(await screen.findByLabelText('實扣總額')).toHaveValue(12629)
      expect(screen.getByLabelText('電子機票票號')).toHaveValue('0012300')
      expect(screen.getByLabelText('交易編號')).toHaveValue('T-0002')
      expect(screen.getByLabelText('內部訂單')).toHaveValue('O-0002')
    }
    expect(api.officeView.mock.calls.at(-1)?.[0].ticketDesk).toMatchObject({action:'charges',codes:[other]})
  }finally{hidden.mockRestore()}
})
it('opens a fresh confirmation for the exact roster code without starting it',async()=>{
  const api=await setup()
  render(<TicketDesk api={api as never} event={event as never} focusCode={code} back={vi.fn()}/>)
  expect(await screen.findByText('確認開始訂票')).toBeVisible()
  expect(api.officeView.mock.calls.map(([q])=>q.ticketDesk.action)).toEqual(['list','list'])
})

it.each(['ready','assigned','issued','blocked'])('adds a ticket note without taking ownership in %s',async state=>{
  const api=await setup()
  const view={...desk,rows:[{...desk.rows[0],state}]}
  api.officeView.mockResolvedValue(view)
  fireEvent.click(screen.getByText('重新查詢'))
  await waitFor(()=>expect(screen.getAllByText('同工備註')).toHaveLength(1))
  fireEvent.click(screen.getByText('同工備註'))
  expect(screen.queryByLabelText('備註範圍')).toBeNull()
  expect(screen.queryByLabelText('訂正紀錄')).toBeNull()
  fireEvent.change(screen.getByLabelText('備註內容'),{target:{value:'等候回覆'}})
  api.officeView.mockResolvedValue({...view,notes:[{id:'1',code,audience:'ticket',text:'等候回覆',author:'測試同工',at:'2026-12-21T12:00:00Z'}]})
  fireEvent.click(screen.getByText('儲存備註'))
  await screen.findByText('已儲存')
  expect(api.officeView.mock.calls.map(([req])=>req.ticketDesk.action)).toEqual(['list','list','note'])
  expect(api.officeView.mock.calls.at(-1)?.[0].ticketDesk).toMatchObject({codes:[code],audience:'ticket',text:'等候回覆'})
  fireEvent.click(screen.getByText('同工備註'))
  expect(screen.getByText(/測試同工 · 2026-12-21T12:00:00Z/)).toBeVisible()
})

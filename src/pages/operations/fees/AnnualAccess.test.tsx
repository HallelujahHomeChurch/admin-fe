import userEvent from '@testing-library/user-event'
import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {useAuth} from '../../../auth/auth-context'
import {RegistrationsPage} from '../RegistrationsPage'
import {fixture} from './fixture.test-data'
import type {Command} from './ledger'

vi.mock('../../../auth/auth-context',()=>({useAuth:vi.fn()}))
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks()})
const button=(name:string|RegExp)=>screen.findByRole('button',{name})
async function click(name:string|RegExp){fireEvent.click(await button(name))}
function fill(label:string,value:string){fireEvent.change(screen.getByLabelText(label),{target:{value}})}
async function filterFees(option:string){
  await screen.findByLabelText('查詢人員')
  await click('篩選與排序')
  await userEvent.click(await button(/篩選費用狀態/))
  await userEvent.click(await screen.findByRole('option',{name:option}))
  await click('收合篩選')
}
async function openSummary(){
  await click('帳務摘要')
  return screen.findByRole('dialog',{name:'帳務摘要'})
}
async function enterExternalPayer(code:string) {
  await screen.findByRole('table',{name:'逐人明細'})
  await click('更多')
  fireEvent.click(await screen.findByRole('menuitem',{name:'新增代墊人'}))
  fill('查本場人員與既有代墊人','另位合成付款人')
  fireEvent.click(screen.getByText('找不到付款人？核對外部代墊人'))
  fill('代墊人代號',code)
  fireEvent.click(screen.getByLabelText(/已核對本場報名名單/))
  fireEvent.click(screen.getByLabelText(/已核對既有外部代號/))
}
function visibility(hidden:boolean){
  vi.spyOn(document,'hidden','get').mockReturnValue(hidden)
  act(()=>{document.dispatchEvent(new Event('visibilitychange'))})
}

function setup({assigned=false,ended=false,available=true,exporting=false,exportOnly=false,mixed=false,unified=false}={}) {
  const {scope,view,people}=fixture()
  const profile={id:crypto.randomUUID(),roles:assigned?[]:['admin'],annualDesk:true,
    permissions:mixed?['operations:registrations:manage','operations:registrations:finance']:
      exporting?['operations:registrations:manage','operations:registrations:export']:
        exportOnly?['operations:registrations:export']:[]}
  const authorityId=crypto.randomUUID()
  const binding={authorityId,...(assigned?{assignmentId:crypto.randomUUID()}:{})}
  const summary={...scope,...binding,ticketDeskEnabled:unified,globalAdmin:!assigned,eventAdmin:assigned,annual:true,paused:false,
    officeTables:true,stayLocked:false,roomsEnabled:true,phase:'scheduled',liveCount:3,
    endsAt:new Date(Date.now()+3600000).toISOString(),closesAt:scope.expiresAt,opensAt:scope.expiresAt}
  const office={...scope,...binding}
  const roster={...scope,view:'roster',until:new Date(Date.now()+60000).toISOString(),headers:Array.from({length:14},(_,i)=>'欄位'+i),
    rows:people.map((code,i)=>[code,'合成同工'+i,'已核准','自行安排','不適用',...Array(9).fill('敏感聯絡值')])}
  const query=vi.fn(async(body:Record<string,unknown>)=>{
    if(body.annualSettlement) {
      if(body.office!==true) throw Error('unexpected legacy call')
      return body.eventId?structuredClone(view):{items:[{...office}]}
    }
    return {rows:ended?[]:[summary],annualFees:available}
  })
  const decide=vi.fn(async(body:{command:Command;operationId:string})=>{
    view.entries.push(body.command)
    view.operationIds.push(body.operationId)
    view.version=crypto.randomUUID()
    return structuredClone(view)
  })
  const manager=crypto.randomUUID()
  const managers=vi.fn(async(body:{action:string})=>({revision:crypto.randomUUID(),managerIds:body.action==='list'?[manager]:[]}))
  const windows={query,decide,managers,manageRegistrationWindowFormStudio:vi.fn(),
    officeView:vi.fn(async()=>roster),desk:vi.fn(async()=>({rows:[],total:3}))}
  const legacy=vi.fn()
  const challenge=vi.fn(async()=>crypto.randomUUID())
  const auth={profile,status:'authenticated',authorizationStatus:'available',refreshProfile:vi.fn(async()=>profile),
    api:{registrationOffice:{challenge},getUser:vi.fn(async()=>({id:manager,roles:[],nickname:'測試同工'}))},
    operationsApi:{windows,registrations:{queryRegistrationFees:legacy,assessRegistrationFees:legacy,queryRegistrationEvents:vi.fn(async()=>({rows:[],total:0,maxRetentionDays:0,intakeEnabled:false}))}}}
  vi.mocked(useAuth).mockReturnValue(auth as unknown as ReturnType<typeof useAuth>)
  const mounted=render(<RegistrationsPage/>)
  return {...windows,legacy,profile,challenge,office,scope,view,roster,people,manager,mounted}
}
it.each([false,true])('shows the scoped draft status without leaving the roster, assigned %s',async assigned=>{
  const {decide,legacy}=setup({assigned})
  const row=(await screen.findByText('合成同工0')).closest('tr')!
  expect(row.children).toHaveLength(7)
  expect(row.closest('table')!.querySelectorAll('th')).toHaveLength(7)
  expect(screen.queryByText('下一步')).toBeNull()
  expect(await within(row).findByText('待退款')).toBeVisible()
  expect(screen.queryByText('查帳')).toBeNull()
  expect(screen.queryByLabelText('查詢人員')).toBeNull()
  expect(decide).not.toHaveBeenCalled()
  expect(legacy).not.toHaveBeenCalled()
})
it.each([false,true])('opens bound fee commands through the desk without general permissions, assigned %s',async assigned=>{
  const {query,decide,legacy,office,scope,challenge,view}=setup({assigned})
  const tabs=['總覽','機票','住宿','費用']
  const nav=async()=>within(await screen.findByRole('navigation',{name:'報名作業'})).getAllByRole('button').map(b=>b.textContent)
  expect(await nav()).toEqual(tabs)
  expect(screen.getByRole('button',{name:'住宿'})).toBeDisabled()
  await click('費用')
  await screen.findByLabelText('查詢人員')
  await screen.findByRole('button',{name:/合成同工0.*ABCD1234-01/})
  expect(await nav()).toEqual(tabs)
  expect(screen.getByLabelText('查詢人員').closest('.annual-fee-toolbar')).not.toBeNull()
  expect(screen.queryByRole('button',{name:'核對發布內容'})).toBeNull()
  expect(screen.queryByRole('columnheader',{name:'通知狀態'})).toBeNull()
  const summary=screen.getByRole('button',{name:/帳務摘要/})
  expect(summary).toHaveAttribute('aria-haspopup','dialog')
  const stats=await openSummary()
  expect(within(stats).getByRole('button',{name:/查看未結清/})).toBeVisible()
  expect(within(stats).getByText('應補合計')).toBeVisible()
  await click('關閉')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(decide).not.toHaveBeenCalled()
  const {authorityId,assignmentId}=office
  const body={annualSettlement:true,office:true,eventId:scope.eventId,eventVersion:scope.eventVersion,authorityId,...assigned?{assignmentId}:{}}
  expect(query).toHaveBeenCalledWith({annualSettlement:true,office:true},expect.anything())
  expect(query).toHaveBeenCalledWith(body,expect.anything())
  expect(screen.queryByText(/敏感聯絡值/)).toBeNull()
  expect(screen.queryByText('下載對帳')).toBeNull()
  const version=view.version
  await enterExternalPayer('P-0009')
  await click('確認登記')
  await screen.findByText(/新增代墊人 · 已記錄/)
  expect(decide).toHaveBeenCalledWith({...body,command:{action:'payer',code:'P-0009'},version,operationId:expect.any(String)},expect.anything())
  const rooms=screen.getByRole('button',{name:'住宿'})
  expect(rooms).toBeDisabled()
  fireEvent.click(rooms)
  expect(screen.getByRole('button',{name:'費用'})).toHaveAttribute('aria-current','page')
  await click('總覽')
  await waitFor(()=>expect(screen.getByRole('button',{name:'總覽'})).toHaveAttribute('aria-current','page'))
  expect(screen.queryByText('安排房間')).toBeNull()
  expect(challenge).toHaveBeenCalledTimes(2)
  expect(legacy).not.toHaveBeenCalled()
})
it.each([true,false])('leaves only fees after the event and only the global manager can remove assignments, assigned %s',async assigned=>{
  const {managers,manager,challenge,office,view}=setup({assigned,ended:true,exporting:true})
  view.canExport=true
  await click('年會費用')
  await click('費用')
  await screen.findByText('逐人明細')
  expect(await button('下載對帳')).toBeVisible()
  expect(screen.queryByText(/合成同工/)).toBeNull()
  expect(challenge).not.toHaveBeenCalled()
  expect(screen.queryByRole('navigation',{name:'報名作業'})).toBeNull()
  if(assigned) {
    expect(screen.queryByText('管理單場權限')).toBeNull()
    expect(managers).not.toHaveBeenCalled()
  } else {
    await click('管理單場權限')
    await click('移除')
    expect(screen.queryByText('加入')).toBeNull()
    expect(screen.queryByText('搜尋帳號')).toBeNull()
    await click('確認移除')
    await screen.findByText('目前沒有單場管理員。')
    expect(managers.mock.calls[1][0]).toEqual({eventId:office.eventId,eventVersion:office.eventVersion,
      authorityId:office.authorityId,action:'remove',revision:expect.any(String),accountId:manager})
  }
})
it('never calls generic fee APIs when the office server flag is absent',async()=>{
  const {legacy}=setup({available:false})
  await screen.findByRole('navigation',{name:'報名作業'})
  expect(screen.queryByText('費用')).toBeNull()
  expect(legacy).not.toHaveBeenCalled()
})
it('rejects a new assignment between tabs without showing the aliases or falling back',async()=>{
  const {legacy,office,decide}=setup({assigned:true})
  await screen.findByRole('navigation',{name:'報名作業'})
  office.assignmentId=crypto.randomUUID()
  await click('費用')
  await screen.findByText(/原場次或管理權限已變更/)
  expect(screen.queryByText(/合成同工/)).toBeNull()
  expect(legacy).not.toHaveBeenCalled()
  expect(decide).not.toHaveBeenCalled()
})
it('retains only safe unsent fields on a short suspension, then discards on stale version',async()=>{
  const {decide,view,challenge}=setup({assigned:true})
  await screen.findByRole('navigation',{name:'報名作業'})
  await click('費用')
  await openSummary()
  await click('登記購票')
  fill('交易碼','T-0002');fill('訂單碼','O-0002');fill('本筆金額（元）','750')
  await click(/合成同工0.*全程/)
  expect(screen.queryByText('平分本筆')).toBeNull()
  visibility(true)
  expect(screen.queryByRole('dialog')).toBeNull()
  visibility(false)
  await screen.findByText(/恢復未送出/)
  expect(screen.queryByText(/合成同工0/)).toBeNull()
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('750')
  expect(screen.getByLabelText('交易碼')).toHaveValue('T-0002')
  expect(screen.getByLabelText(/ABCD1234-01 · 全程/)).toHaveValue('750')
  expect(challenge).toHaveBeenCalledTimes(1)
  visibility(true)
  view.version=crypto.randomUUID()
  visibility(false)
  await screen.findByText('逐人明細')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(decide).not.toHaveBeenCalled()
})
it('hides an expired name and search without resetting the open editor',async()=>{
  const {roster}=setup()
  roster.until=new Date(Date.now()+1500).toISOString()
  await screen.findByRole('navigation',{name:'報名作業'})
  await click('費用')
  await screen.findByLabelText('查詢人員')
  await screen.findByRole('button',{name:/合成同工0.*ABCD1234-01/})
  fill('查詢人員','合成同工0')
  await enterExternalPayer('P-0011')
  await waitFor(()=>expect(screen.queryByText(/合成同工0/)).toBeNull(),{timeout:3000})
  expect(screen.getByLabelText('查詢人員')).toHaveValue('')
  expect(screen.getByLabelText('查本場人員與既有代墊人')).toHaveValue('')
  expect(screen.queryByLabelText(/已核對本場報名名單/)).toBeNull()
  expect(screen.getByLabelText('代墊人代號')).toHaveValue('P-0011')
})
it('waits for Retry-After and resumes the roster once without manual retries or writes',async()=>{
  const {challenge,decide}=setup({assigned:true})
  let retryAt=0
  challenge.mockImplementationOnce(async()=>{retryAt=Date.now()+2000;throw {status:429,retryAfter:'2'}})
    .mockImplementationOnce(async()=>{expect(Date.now()).toBeGreaterThanOrEqual(retryAt);return crypto.randomUUID()})
  await screen.findByText(/秒後自動重試/)
  expect(screen.queryByRole('button',{name:'查詢工作名單'})).toBeNull()
  expect(challenge).toHaveBeenCalledTimes(1)
  await screen.findByRole('navigation',{name:'報名作業'},{timeout:5000})
  expect(challenge).toHaveBeenCalledTimes(2)
  expect(decide).not.toHaveBeenCalled()
})
it('returns to 訂票 from multiple legs and restores draft only on the original ledger',async()=>{
  const {decide,challenge}=setup({assigned:true})
  await screen.findByRole('navigation',{name:'報名作業'})
  await click('費用')
  await openSummary()
  await click('登記購票')
  fill('付款人','office');fill('本筆金額（元）','1900')
  fill('航段','out')
  await click(/合成同工0.*去程/)
  fill('航段','back')
  await click(/合成同工0.*回程/)
  fill('合成同工0 · ABCD1234-01 · 去程','930')
  fill('合成同工0 · ABCD1234-01 · 回程','970')
  await click(/暫存並回機票/)
  await waitFor(()=>expect(screen.getByRole('button',{name:'機票'})).toHaveAttribute('aria-current','page'))
  await click('費用')
  await screen.findByText(/恢復未送出/)
  expect(screen.getByLabelText(/ABCD1234-01 · 去程/)).toHaveValue('930')
  expect(screen.getByLabelText(/ABCD1234-01 · 回程/)).toHaveValue('970')
  expect(screen.getByLabelText('付款人')).toHaveValue('office')
  expect(decide).not.toHaveBeenCalled()
  expect(challenge).toHaveBeenCalledTimes(2)
})
it('clears a suspended draft when the authenticated account changes',async()=>{
  const {profile,mounted}=setup({assigned:true})
  await screen.findByRole('navigation',{name:'報名作業'})
  await click('費用')
  await enterExternalPayer('P-0011')
  visibility(true)
  profile.id=crypto.randomUUID()
  visibility(false)
  mounted.rerender(<RegistrationsPage/>)
  await screen.findByRole('navigation',{name:'報名作業'})
  await click('費用')
  await screen.findByText('逐人明細')
  expect(screen.queryByRole('dialog')).toBeNull()
})
it.each([429,403])('removes visible details on a failed monitor, restoring only after a temporary cooldown, status %s',async status=>{
  const intervals=vi.spyOn(globalThis,'setInterval')
  const {query,decide}=setup({assigned:true})
  await screen.findByRole('navigation',{name:'報名作業'})
  await click('費用')
  await enterExternalPayer('P-0011')
  query.mockRejectedValueOnce({name:'OperationsApiError',status,retryAfter:1})
  const tick=[...intervals.mock.calls].reverse().find(([,ms])=>ms===30_000)?.[0] as ()=>void
  await act(async()=>tick())
  await screen.findByText(/費用已隱藏/,{},{timeout:6300})
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByText(/合成同工/)).toBeNull()
  if(status===429){
    expect(await button('重新查詢')).toBeDisabled()
    await waitFor(()=>expect(screen.getByRole('button',{name:'重新查詢'})).toBeEnabled(),{timeout:2300})
  }
  await click('重新查詢')
  await screen.findByText('逐人明細')
  if (status===429) expect(screen.getByLabelText('代墊人代號')).toHaveValue('P-0011')
  else expect(screen.queryByRole('dialog')).toBeNull()
  expect(decide).not.toHaveBeenCalled()
},12000)
it('checks the management list independently after an event ledger conflict',async()=>{
  const {query}=setup({ended:true})
  await click('年會費用')
  await button('費用')
  query.mockRejectedValueOnce({name:'OperationsApiError',status:409})
  await click('費用')
  await screen.findByText(/無法核對最新費用/)
  await click('管理單場權限')
  expect(await button('移除')).toBeVisible()
  expect(screen.queryByText('搜尋帳號')).toBeNull()
})
it.each([true,false])('keeps an independent code-only entry after roster throttling or hiding, throttled %s',async limited=>{
  const {challenge}=setup({assigned:true})
  if(limited) {
    challenge.mockRejectedValueOnce({status:429,retryAfter:'30'})
    await screen.findByText(/秒後自動重試/)
  } else {
    await screen.findByRole('navigation',{name:'報名作業'})
    fireEvent.click(screen.getByRole('button',{name:'更多'}))
    fireEvent.click(await screen.findByRole('menuitem',{name:'隱藏名單'}))
  }
  await click('費用')
  await screen.findByText('逐人明細')
  expect(screen.queryByText(/合成同工/)).toBeNull()
  expect(challenge).toHaveBeenCalledTimes(1)
})
it('prefers the office binding over legacy finance on the general overview and links back',async()=>{
  const {legacy,query}=setup({assigned:true,mixed:true})
  await click('年會費用')
  await click('費用')
  await screen.findByText('逐人明細')
  expect(await button('登記購票')).toBeEnabled()
  expect(query).toHaveBeenCalledWith({annualSettlement:true,office:true},expect.anything())
  expect(legacy).not.toHaveBeenCalled()
  await click('返回報名管理')
  await button('報名排程與名單')
})
it('discards a suspended purchase after a ticket changed the ledger source',async()=>{
  const {view,decide}=setup({assigned:true})
  await screen.findByRole('navigation',{name:'報名作業'})
  await click('費用')
  await openSummary()
  await click('登記購票')
  fill('本筆金額（元）','1900')
  expect(screen.getByText(/訂票或帳目變更後需重新填寫/)).toBeVisible()
  await click(/暫存並回機票/)
  await screen.findByRole('navigation',{name:'報名作業'})
  view.version=crypto.randomUUID()
  await click('費用')
  await screen.findByText(/未恢復上次輸入/)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(decide).not.toHaveBeenCalled()
})
it('drops roster names and checks both finance authority and source when the event ends during editing',async()=>{
  const intervals=vi.spyOn(globalThis,'setInterval')
  const {query,decide}=setup({assigned:true})
  await screen.findByRole('navigation',{name:'報名作業'})
  await click('費用')
  await enterExternalPayer('P-0011')
  query.mockResolvedValueOnce({rows:[],annualFees:true})
  const tick=[...intervals.mock.calls].reverse().find(([,ms])=>ms===30_000)?.[0] as ()=>void
  await act(async()=>tick())
  await screen.findByText(/恢復未送出/,{},{timeout:7000})
  expect(screen.getByLabelText('代墊人代號')).toHaveValue('P-0011')
  expect(screen.queryByText(/合成同工/)).toBeNull()
  expect(screen.queryByRole('navigation',{name:'報名作業'})).toBeNull()
  expect(decide).not.toHaveBeenCalled()
},10000)

it('requires both management and export permission even when the office view advertises export',async()=>{
  const {view}=setup({assigned:true,ended:true,exportOnly:true})
  view.canExport=true
  await click('年會費用')
  await click('費用')
  await screen.findByText('逐人明細')
  expect(screen.queryByText('下載對帳')).toBeNull()
  expect(screen.queryByRole('button',{name:/登記購票|平台實退|改票加價/})).toBeNull()
})

async function ticketRoster(assigned=false) {
  const ctx=setup({assigned})
  const {roster,view}=ctx
  roster.rows.slice(0,2).forEach(row=>{
    row[1]='同名乘客'
    row[3]='請辦公室協助訂票'
    row[4]='已出票'
  })
  view.entries=[]; view.operationIds=[]
  await click('機票')
  await screen.findByRole('checkbox',{name:'選取乘客 '+ctx.people[0]})
  return ctx
}

it.each([false,true])('selects a same-name pair once, registers one charge and finds it in both tabs, assigned %s',async assigned=>{
  const {people,decide,challenge,view,office}=await ticketRoster(assigned)
  for (const code of people.slice(0,2)) fireEvent.click(screen.getByRole('checkbox',{name:'選取乘客 '+code}))
  await click('登記購票')
  await screen.findByRole('dialog')
  fill('付款人',people[1])
  fill('本筆金額（元）','21001')
  await click('確認登記')
  await screen.findByText(/登記購票 · T-0001 · 已記錄/)
  const command=view.entries[0]
  expect(command).toMatchObject({action:'buy',order:'O-0001',ref:'T-0001',payer:people[1],amount:21001,lines:[
    {code:people[0],amount:10501,leg:'both'},{code:people[1],amount:10500,leg:'both'}]})
  expect(decide).toHaveBeenCalledOnce()
  expect(decide).toHaveBeenCalledWith(expect.objectContaining({office:true,authorityId:office.authorityId,command}),expect.anything())
  expect(await button('查詢票款 '+people[0])).toHaveTextContent('10,501')
  await click('查詢票款 '+people[0])
  const history=await screen.findByRole('dialog')
  expect(history).toHaveTextContent('T-0001')
  const search=within(history).getByRole('searchbox',{name:'查詢票款'})
  fireEvent.change(search,{target:{value:'missing'}})
  expect(history).toHaveTextContent('查無符合的票款。')
  fireEvent.click(within(history).getByRole('button',{name:'清除搜尋'}))
  expect(search).toHaveFocus()
  expect(history).toHaveTextContent('T-0001')
  expect(decide).toHaveBeenCalledOnce()
  fireEvent.click(within(history).getByRole('button',{name:'補登另一筆實扣款'}))
  await screen.findByLabelText('本筆金額（元）')
  expect(screen.getByLabelText('付款人')).toHaveValue('')
  expect(screen.getByLabelText('訂單碼')).toHaveValue('O-0001')
  expect(screen.getByLabelText('交易碼')).not.toHaveValue('T-0001')
  await click('關閉')
  await click('費用')
  await openSummary()
  await screen.findByText(/歷次登記/)
  expect(screen.getAllByText(/T-0001/).length).toBeGreaterThan(0)
  expect(decide).toHaveBeenCalledOnce()
  expect(challenge).toHaveBeenCalledOnce()
})

it('requires checking the original operation across desks when the response is lost',async()=>{
  const {people,decide,view}=await ticketRoster(true)
  decide.mockImplementationOnce(async ({operationId,command})=>{
    view.operationIds.push(operationId);view.entries.push(command);view.version=crypto.randomUUID()
    throw Error('lost')
  })
  fireEvent.click(screen.getByRole('checkbox',{name:'選取乘客 '+people[0]}))
  await click('登記購票')
  await screen.findByRole('dialog')
  fill('付款人','office')
  fill('本筆金額（元）','5300')
  await click('確認登記')
  await click('核對上次操作')
  await screen.findByText(/查到這筆操作/)
  await openSummary()
  expect(await button('登記購票')).toBeDisabled()
  await click('關閉')
  expect(await button('登記費用')).toBeDisabled()
  await click('更多')
  const more=within(await screen.findByRole('menu'))
  expect(more.getAllByRole('menuitem').map(item=>item.textContent)).toEqual(['欄位'])
  await userEvent.keyboard('{Escape}')
  await click('已核對紀錄')
  expect(decide).toHaveBeenCalledOnce()
})

it('checks the current assignment before revealing fares on the ticket tab',async()=>{
  const ctx=setup({assigned:true})
  ctx.office.assignmentId=crypto.randomUUID()
  await click('機票')
  await screen.findByText('無法核對票款，請重新查詢。')
  expect(ctx.query.mock.calls.some(([q])=>q.eventId&&q.annualSettlement)).toBe(false)
  expect(screen.queryByRole('button',{name:'登記購票'})).toBeNull()
})

it('anchors a split-order refund to the selected passenger and preserves the other fare',async()=>{
  const {people:[a,b],view,decide}=await ticketRoster()
  for(const code of [a,b]) fireEvent.click(screen.getByRole('checkbox',{name:'選取乘客 '+code}))
  await click('登記購票')
  await screen.findByRole('dialog')
  fill('付款人',b)
  fill('套用全部乘客','out')
  fill('本筆金額（元）','9201')
  await click('確認登記')
  await click('查詢票款 '+a)
  await click('補登另一筆實扣款')
  expect(await screen.findByLabelText('套用全部乘客')).toHaveValue('out')
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('')
  await click('關閉')
  await click('查詢票款 '+a)
  await click('平台實退')
  await click('帶入所選可退餘額')
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('4601')
  await click('確認登記')
  await screen.findByText(/平台實退 · T-0002 · 已記錄/)
  expect(view.entries[1]).toMatchObject({action:'return',original:'T-0001',amount:4601,
    lines:[{code:a,leg:'out',amount:4601}]})
  expect(await button('查詢票款 '+a)).toHaveTextContent('已全退')
  expect(await button('查詢票款 '+b)).toHaveTextContent('4,600')
  await click('查詢票款 '+a)
  expect(within(await screen.findByRole('dialog')).queryByRole('button',{name:'平台實退'})).toBeNull()
  expect(decide).toHaveBeenCalledTimes(2)
})

it('allows entering a single charge directly from passenger details without reselecting the name',async()=>{
  const {people:[a],view}=await ticketRoster(true)
  fireEvent.click(screen.getAllByRole('button',{name:/同名乘客/})[0])
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button',{name:'登記購票'}))
  await screen.findByLabelText('付款人')
  fill('付款人','office')
  fill('本筆金額（元）','8200')
  await click('確認登記')
  expect(await button('查詢票款 '+a)).toHaveTextContent('8,200')
  expect(view.entries[0].lines).toEqual([{code:a,leg:'both',amount:8200}])
})

it.each(['名單','機票'])('guards close from %s while a charge is outstanding or unconfirmed',async tab=>{
  const {people:[a],roster,view,decide}=setup({assigned:true})
  roster.rows[0].splice(3,2,'請辦公室協助訂票','已交辦')
  Object.assign(roster,{batchId:crypto.randomUUID(),officeCases:{[a]:{version:crypto.randomUUID(),kind:'order'}}})
  view.rows[0].booking='assigned'
  if (tab==='機票'){
    await click(tab)
    await screen.findByText('下一步')
    await click('查原訂單')
  }else fireEvent.click(await screen.findByText(a))
  const details=within(await screen.findByRole('dialog'))
  expect(details.queryByText('查證未購票')).toBeNull()
  await details.findByText(/款項未退清前/)
  expect(details.queryByText('查證未購票')).toBeNull()
  expect(decide).not.toHaveBeenCalled()
})

function publishedDesk(assigned=false) {
  const desk=setup({assigned})
  const {view,people}=desk
  view.status='published'
  view.publication=crypto.randomUUID()
  view.mail={enabled:true,rows:[
    {code:people[0],state:'ready',canRemind:true},
    {code:people[2],state:'blocked',canRemind:false},
  ],reminders:[]}
  return desk
}

it('keeps historical balances actionable without exposing delivery or publication actions',async()=>{
  const {decide}=publishedDesk(true)
  await click('費用')
  expect(await button('登記退款')).toBeVisible()
  expect(await button('登記收款')).toBeVisible()
  await openSummary()
  expect(screen.queryByText(/提醒|發布|通知/)).toBeNull()
  expect(decide).not.toHaveBeenCalled()
})

it('does not offer reminders for an older office response',async()=>{
  const {view}=publishedDesk()
  delete view.mail
  await click('費用')
  await openSummary()
  await screen.findByText('逐人明細')
  expect(screen.queryByRole('button',{name:/提醒未確認者/})).toBeNull()
})

it('does not reopen a legacy ticket form from the standalone office fee list',async()=>{
  const {legacy}=setup({assigned:true,mixed:true,unified:true})
  await click('年會費用')
  await click('費用')
  await screen.findByText('逐人明細')
  expect(screen.queryByRole('button',{name:'登記購票'})).toBeNull()
  expect(screen.queryByRole('button',{name:'補登另一筆實扣款'})).toBeNull()
  expect(legacy).not.toHaveBeenCalled()
})

it('keeps ledger access but never infers legacy ticket writes from a mismatched summary',async()=>{
  const {office}=setup({assigned:true,mixed:true})
  office.eventVersion=crypto.randomUUID()
  await click('年會費用')
  await click('費用')
  await screen.findByText('逐人明細')
  expect(screen.queryByRole('button',{name:/登記購票|平台實退|改票加價/})).toBeNull()
})

it('posts a group fee receipt once through the bound ledger with unified ticketing',async()=>{
  const {decide,people,view,legacy}=setup({assigned:true,unified:true})
  const version=view.version
  await click('費用')
  await click('登記費用')
  const menu=within(await screen.findByRole('menu'))
  expect(menu.getAllByRole('menuitem').map(item=>item.textContent)).toEqual(['設定團費','登記預收款'])
  fireEvent.click(menu.getByRole('menuitem',{name:'登記預收款'}))
  await screen.findByLabelText('團費歸屬人')
  fill('團費歸屬人',people[0])
  fireEvent.click(screen.getByRole('radio',{name:'現金'}))
  fill('本筆金額（元）','250')
  await click('確認預收')
  await screen.findByText(/預收款已登記 · 已記錄/)
  expect(decide).toHaveBeenCalledOnce()
  expect(decide.mock.calls[0][0]).toMatchObject({version,operationId:expect.any(String),
    command:{action:'deposit',code:people[0],ref:'T-0002',amount:250,method:'cash'}})
  expect(legacy).not.toHaveBeenCalled()
})

it('previews all and only eligible people across filters and sends one versioned fee command with explicit zero',async()=>{
  const {people,view,decide}=setup({assigned:true,unified:true})
  view.rows[1].fee=null
  view.rows[2].mode='pending'
  view.rows[2].fee=null
  view.blockers=[people[1]+' 請核定團費與其他費用。',people[2]+' 資格或異動待審，請先核實。',people[1]+' 非代訂航段仍有票款，請核對原訂單與退票。','整場原始資料尚待核對。']
  const version=view.version
  await click('費用')
  await filterFees('票款待核對 (1)')
  expect(within(screen.getByRole('table')).queryByRole('button',{name:'設定團費'})).toBeNull()
  expect(screen.getAllByRole('rowheader')).toHaveLength(1)
  expect(screen.getByText(/整場原始資料/)).toBeVisible()
  fill('查詢人員',people[0])
  await openSummary()
  expect(screen.getAllByRole('button',{name:'設定團費'})).toHaveLength(1)
  expect(screen.queryByRole('button',{name:'核對發布內容'})).toBeNull()
  await click('設定團費')
  const dlg=within(await screen.findByRole('dialog'))
  expect(dlg.queryByLabelText('適用對象')).toBeNull()
  expect(dlg.getByText('本次設定 1 人').parentElement).toHaveTextContent(people[1])
  expect(dlg.getByText('略過 2 人').parentElement).toHaveTextContent(people[0])
  expect(dlg.getByText('略過 2 人').parentElement).toHaveTextContent(people[2])
  expect(dlg.getByLabelText('團費')).toHaveValue('')
  expect(dlg.queryByLabelText('其他費')).toBeNull()
  fill('團費','0')
  fireEvent.click(dlg.getByRole('button',{name:'確認登記'}))
  await waitFor(()=>expect(decide).toHaveBeenCalledOnce())
  expect(decide.mock.calls[0][0]).toMatchObject({version,command:{action:'fee',code:'all',amount:0,other:0}})
})

it('restores a live name search and focuses the same row after rechecking roster and fees',async()=>{
  const {people,view,query,decide}=setup({assigned:true})
  view.rows[1].mode='pending'
  view.blockers=[people[1]+' 資格或異動待審，請先核實。']
  fireEvent.click(await screen.findByRole('button',{name:'費用'},{timeout:3000}))
  await screen.findByLabelText('查詢人員')
  fill('查詢人員','同工1')
  await filterFees('待處理 (1)')
  await click('回總覽核對')
  await waitFor(()=>expect(screen.getByRole('button',{name:'總覽'})).toHaveAttribute('aria-current','page'))
  const calls=query.mock.calls.length
  await click('費用')
  expect(await screen.findByLabelText('查詢人員')).toHaveValue('同工1')
  expect(await button(/待處理/)).toBeVisible()
  const target=await button(/合成同工1.*ABCD1234-02/)
  await waitFor(()=>expect(target).toHaveFocus(),{timeout:2500})
  expect(query.mock.calls.slice(calls).some(([q])=>q.annualSettlement&&q.eventId)).toBe(true)
  expect(decide).not.toHaveBeenCalled()
})

it.each([false,true])('positions the next unresolved person in displayed order after a receipt, descending %s',async descending=>{
  const {view,decide,people}=setup({assigned:true})
  for(const row of view.rows)row.balance=1000
  await click('費用')
  await screen.findByLabelText('查詢人員')
  if(descending){
    const header=within(screen.getByRole('columnheader',{name:/人員/})).getByRole('button')
    fireEvent.click(header)
    fireEvent.click(header)
  }
  const first=screen.getAllByRole('rowheader')[0].closest('tr')!
  expect(first).toHaveTextContent(descending?people[2]:people[0])
  fireEvent.click(within(first).getByRole('button',{name:'登記收款'}))
  const dlg=within(await screen.findByRole('dialog'))
  expect(dlg.getByLabelText('本筆金額（元）')).toHaveValue('1000')
  fireEvent.click(dlg.getByRole('radio',{name:'現金'}))
  view.rows[descending?2:0].balance=0
  fireEvent.click(dlg.getByRole('button',{name:'確認收款'}))
  const target=await button(/合成同工1.*ABCD1234-02/)
  await waitFor(()=>expect(target).toHaveFocus(),{timeout:2500})
  expect(decide).toHaveBeenCalledOnce()
  expect(decide.mock.calls[0][0].command).toMatchObject({action:'collect',code:people[descending?2:0],amount:1000})
  expect(screen.queryByRole('dialog')).toBeNull()
})

it.each([['out','代訂回程'],['back','代訂去程']] as const)('allows direct settlement with %s excluded and shows the server share',async(excluded,label)=>{
  const {view}=setup({assigned:true,unified:true})
  Object.assign(view.rows[0],{share:1333,balance:-667})
  Object.assign(view.rows[1],{excludedLegs:excluded,share:667,balance:667})
  view.entries[0].lines![1].leg=excluded==='out'?'back':'out'
  await click('費用')
  const table=within(await screen.findByRole('table',{name:'逐人明細'}))
  fireEvent.click(table.getByRole('button',{name:/合成同工1/}))
  const detail=within(await screen.findByRole('dialog'))
  expect(detail.getByText(new RegExp(label))).toBeVisible()
  expect(detail.getByText('機票均攤').nextElementSibling).toHaveTextContent('667')
  await click('關閉')
  await openSummary()
  expect(screen.queryByText(/發布|通知|提醒/)).toBeNull()
  expect(screen.getByRole('button',{name:/查看未結清/})).toBeVisible()
})

it('opens fee columns from More without adding a separate toolbar button',async()=>{
  setup({assigned:true,unified:true})
  await click('費用')
  await screen.findByText('逐人明細')
  expect(screen.queryByRole('button',{name:'欄位'})).toBeNull()
  await click('更多')
  const menu=within(await screen.findByRole('menu'))
  expect(menu.getAllByRole('menuitem').map(item=>item.textContent)).toEqual(['欄位','新增代墊人','沖銷錯帳'])
  fireEvent.click(menu.getByRole('menuitem',{name:'欄位'}))
  expect(await screen.findByRole('dialog',{name:'顯示欄位'})).toBeVisible()
})

it('opens the correct balance form from the last action column and leaves settled rows alone',async()=>{
  const {decide}=setup({assigned:true,unified:true})
  await click('費用')
  const table=within(await screen.findByRole('table',{name:'逐人明細'}))
  expect(table.getAllByRole('columnheader').at(-1)).toHaveTextContent('操作')
  const [,refund,collect,settled]=table.getAllByRole('row')
  expect(settled.lastElementChild).toHaveTextContent('—')
  expect(within(settled).queryByRole('button',{name:/登記收款|登記退款/})).toBeNull()
  for(const [row,name] of [[refund,'登記退款'],[collect,'登記收款']] as const){
    fireEvent.click(within(row.lastElementChild as HTMLElement).getByRole('button',{name}))
    const dialog=within(await screen.findByRole('dialog',{name}))
    expect(dialog.getByRole('button',{name:name==='登記收款'?'確認收款':'確認退款'})).toBeVisible()
    fireEvent.click(dialog.getByRole('button',{name:'關閉'}))
    await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  }
  expect(decide).not.toHaveBeenCalled()
})

it('keeps the event totals and server airfare shares when filtering people',async()=>{
  const {people,decide}=setup({assigned:true,unified:true})
  await click('費用')
  const table=within(await screen.findByRole('table',{name:'逐人明細'}))
  const share=table.getAllByRole('columnheader').findIndex(h=>h.textContent?.includes('機票均攤'))
  expect(share).toBeGreaterThan(0)
  const shares=()=>table.getAllByRole('row').slice(1).map(r=>r.children[share].textContent)
  expect(shares()).toEqual(['1,000','1,000','—'])
  fill('查詢人員',people[0])
  expect(shares()).toEqual(['1,000'])
  expect(table.getByText('退 1,000')).toBeVisible()
  fireEvent.click(table.getByRole('button',{name:/合成同工0/}))
  const detail=within(await screen.findByRole('dialog'))
  expect(detail.getByText('差額').nextElementSibling).toHaveTextContent('退 1,000')
  expect(detail.queryByText('歷版退款已付')).toBeNull()
  await click('關閉')
  expect(screen.queryByText('應補合計')).toBeNull()
  await openSummary()
  for(const key of ['應補合計','應退合計']){
    const stat=screen.getByText(key).nextElementSibling
    expect(stat).toBeVisible()
    expect(stat).toHaveTextContent('1,000')
  }
  await click('關閉')
  expect(screen.getByLabelText('查詢人員')).toHaveValue(people[0])
  expect(shares()).toEqual(['1,000'])
  expect(decide).not.toHaveBeenCalled()
})

it('shows a missing base fee once without repeating a review action in each row',async()=>{
  const {view}=setup({assigned:true,unified:true})
  for(const row of view.rows)row.fee=null
  view.blockers=view.rows.map(row=>row.code+' 請核定團費與其他費用。')
  await click('費用')
  await screen.findByLabelText('查詢人員')
  const grid=within(screen.getByRole('table',{name:'逐人明細'}))
  expect(grid.queryByText('待核對')).toBeNull()
  expect(grid.queryByRole('columnheader',{name:'操作'})).toBeNull()
  expect(grid.getAllByText('未設定')).toHaveLength(3)
  await openSummary()
  expect(screen.getByRole('button',{name:'設定團費'})).toBeVisible()
})

it('keeps a concise read-only summary while outstanding balances remain',async()=>{
  const {decide}=setup({assigned:true,unified:true})
  await click('費用')
  const summary=within(await openSummary())
  expect(summary.getByText('收退中')).toBeVisible()
  expect(summary.queryByRole('button',{name:'前往機票'})).toBeNull()
  expect(summary.getByText('分攤方式').closest('details')).not.toHaveAttribute('open')
  fireEvent.click(summary.getByText('分攤方式'))
  expect(summary.getByText(/來回算 2 段，單程算 1 段，自理航段不計/)).toBeVisible()
  expect(summary.getByText(/歷次登記/).closest('details')).not.toHaveAttribute('open')
  expect(screen.queryByText(/發布|通知|提醒/)).toBeNull()
  expect(screen.getByRole('button',{name:/查看未結清/})).toBeVisible()
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  expect(decide).not.toHaveBeenCalled()
})

it('returns to the ledger for review when the version changes before closure',async()=>{
  const {view,decide}=setup({assigned:true,unified:true})
  for(const row of view.rows)row.balance=0
  await click('費用')
  await openSummary()
  view.version=crypto.randomUUID()
  await click('確認結案')
  expect(await screen.findByText('名單或帳目已更新，請重新核對。')).toBeVisible()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(decide).not.toHaveBeenCalled()
})

it('loads a bound read-only preview for a reversal and refuses a stale result',async()=>{
  const {view,query,decide,office}=setup({assigned:true,unified:true})
  await click('費用')
  await screen.findByText('逐人明細')
  await click('更多')
  fireEvent.click(await screen.findByRole('menuitem',{name:'沖銷錯帳'}))
  const dlg=within(await screen.findByRole('dialog',{name:'沖銷錯帳'}))
  query.mockResolvedValueOnce({...structuredClone(view),version:crypto.randomUUID()})
  fill('原交易','T-0001')
  expect(await dlg.findByText(/無法核對沖銷結果/)).toBeVisible()
  expect(query.mock.calls.some(([q])=>q.previewVoid==='T-0001'&&q.authorityId===office.authorityId&&q.office===true&&!q.command&&!q.operationId)).toBe(true)
  expect(dlg.getByRole('button',{name:'確認沖銷'})).toBeDisabled()
  expect(decide).not.toHaveBeenCalled()
})

it('retries just the missing roster balances',async()=>{
  const {query,officeView,legacy}=setup()
  const read=query.getMockImplementation()!
  let failed=false
  query.mockImplementation(async body=>{
    if(body.annualSettlement&&body.eventId&&!failed){failed=true;throw Error('unavailable')}
    return read(body)
  })
  const alert=await screen.findByText(/無法載入費用狀態/)
  const calls=officeView.mock.calls.length
  fireEvent.click(within(alert).getByRole('button',{name:'重新載入'}))
  expect(await screen.findByText('待退款')).toBeVisible()
  expect(officeView).toHaveBeenCalledTimes(calls)
  expect(legacy).not.toHaveBeenCalled()
})

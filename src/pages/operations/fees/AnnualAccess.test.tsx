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
async function openSummary(){
  const toggle=await button(/帳務摘要/)
  if(toggle.getAttribute('aria-expanded')==='false')fireEvent.click(toggle)
}
async function enterExternalPayer(code:string) {
  await click('登記費用')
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
  expect(await within(row).findByText('待試算')).toBeVisible()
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
  expect(screen.getByRole('button',{name:'試算費用'})).toBeVisible()
  expect(screen.queryByRole('columnheader',{name:'通知狀態'})).toBeNull()
  const summary=screen.getByRole('button',{name:/帳務摘要/})
  const stats=document.getElementById(summary.getAttribute('aria-controls')!)!
  expect(stats).not.toBeVisible()
  fireEvent.click(summary)
  expect(within(stats).getByText('應補合計')).toBeVisible()
  fireEvent.click(summary)
  expect(stats).not.toBeVisible()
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
it('prevents a second challenge until Retry-After elapses without automatic writes',async()=>{
  const {challenge}=setup({assigned:true})
  challenge.mockRejectedValueOnce({status:429,retryAfter:'2'})
  await screen.findByText(/2 秒後再試/)
  expect(await button('查詢工作名單')).toBeDisabled()
  await waitFor(()=>expect(screen.getByRole('button',{name:'查詢工作名單'})).toBeEnabled(),{timeout:3300})
  expect(challenge).toHaveBeenCalledTimes(1)
  await click('查詢工作名單')
  await screen.findByRole('navigation',{name:'報名作業'})
  expect(challenge).toHaveBeenCalledTimes(2)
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
  const {query,decide}=setup({assigned:true})
  await screen.findByRole('navigation',{name:'報名作業'})
  await click('費用')
  await enterExternalPayer('P-0011')
  query.mockRejectedValueOnce({name:'OperationsApiError',status,retryAfter:1})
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
    await screen.findByText(/30 秒後再試/)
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
  const {query,decide}=setup({assigned:true})
  await screen.findByRole('navigation',{name:'報名作業'})
  await click('費用')
  await enterExternalPayer('P-0011')
  query.mockResolvedValueOnce({rows:[],annualFees:true})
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

it('keeps the reminder available after a manual contact and uses the exact receipt without posting money',async()=>{
  const {view,decide,office,people}=publishedDesk(true)
  await screen.findByRole('navigation',{name:'報名作業'},{timeout:3000})
  await click('費用')
  await openSummary()
  await click(/查看待人工通知 · 2/)
  expect(screen.queryByRole('button',{name:/合成同工0.*ABCD1234-01/,expanded:false})).toBeNull()
  await click(/合成同工1.*ABCD1234-02/)
  await click('確認人工通知')
  const confirm=within(await screen.findByRole('dialog'))
  fireEvent.click(confirm.getByRole('checkbox'))
  fireEvent.click(confirm.getByRole('button',{name:'確認人工通知'}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  const version=view.version
  const queuedAt=new Date().toISOString()
  decide.mockImplementationOnce(async({operationId})=>{
    view.mail!.reminders=[{operationId:crypto.randomUUID(),count:0,queuedAt},{operationId,count:1,queuedAt}]
    view.mail!.rows[0]={code:people[0],state:'queued',canRemind:false,lastAt:queuedAt}
    return structuredClone(view)
  })
  await click('提醒未確認者（1）')
  await screen.findByText('已排入 1 人的提醒，請重新查詢受理狀態。')
  const {eventId,eventVersion,authorityId,assignmentId}=office
  expect(decide.mock.calls[1][0]).toEqual({annualSettlement:true,office:true,eventId,eventVersion,authorityId,assignmentId,
    version,publication:view.publication,command:{action:'remind',confirmed:true},operationId:expect.any(String)})
  expect(await button('提醒未確認者（0）')).toBeDisabled()
  expect(view.rows[0].notified).toBe(false)
  expect(view.version).toBe(version)
})

it('checks a missing reminder receipt by operation ID after refreshing without sending another reminder',async()=>{
  const {view,decide}=publishedDesk()
  await click('費用')
  await openSummary()
  decide.mockImplementationOnce(async({operationId})=>{
    const incomplete=structuredClone(view)
    view.mail!.reminders.push({operationId,count:0,queuedAt:new Date().toISOString()})
    return incomplete
  })
  await click('提醒未確認者（1）')
  await screen.findByText('未能確認提醒結果，請重新查詢。')
  await click('重新查詢')
  await screen.findByText(/查到上次提醒，已排入 0 人。/)
  await openSummary()
  expect(await button('提醒未確認者（1）')).toBeDisabled()
  await click('已核對紀錄')
  expect(decide).toHaveBeenCalledTimes(1)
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
  expect(menu.queryByRole('menuitem',{name:/購票|改票|平台實退/})).toBeNull()
  fireEvent.click(menu.getByRole('menuitem',{name:'團費已收'}))
  await screen.findByLabelText('團費歸屬人')
  fill('團費歸屬人',people[0])
  fill('交易碼','T-0002')
  fill('收退方式','cash')
  fill('本筆金額（元）','250')
  await click('確認登記')
  await screen.findByText(/團費已收 · 已記錄/)
  expect(decide).toHaveBeenCalledOnce()
  expect(decide.mock.calls[0][0]).toMatchObject({version,operationId:expect.any(String),
    command:{action:'deposit',code:people[0],ref:'T-0002',amount:250,method:'cash'}})
  expect(legacy).not.toHaveBeenCalled()
})

import { FeePanel } from './FeePanel'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { registrationGrants, type Client } from '../registration-finance'
import type { WindowProps } from '../RegistrationWindows'
import type { FeeMemory } from './entry'
import { FeeEntry } from './entry'
import { AnnualFeeLink, FeeWorkspace } from './AnnualFeeGate'
import { fixture } from './fixture.test-data'
import { type Command, type View } from './ledger'

type Write={operationId:string;command:Command;version:string}
const find=(name:string|RegExp)=>screen.findByRole('button',{name})
async function click(name:string|RegExp) {fireEvent.click(await find(name))}
function set(label:string|RegExp,value:string) {
  fireEvent.change(screen.getByLabelText(label),{target:{value}})
}
function confirmExternal(code:string) {
  set('代墊人代號',code)
  fireEvent.click(screen.getByLabelText(/已核對本場報名名單/))
  fireEvent.click(screen.getByLabelText(/已核對既有外部代號/))
}
async function setup(override:Partial<View>={},roles=['collect','refund','notify','export'],memory:FeeMemory={}) {
  const {view,scope,people}=fixture()
  Object.assign(view,override)
  const scopes=vi.fn(async()=>({items:[scope]}))
  const query=vi.fn(async()=>structuredClone(view))
  const save=vi.fn(async (_id:string,body:Write)=>{
    view.operationIds.push(body.operationId)
    view.entries.push(body.command)
    view.version=crypto.randomUUID()
    const action=body.command.action
    if(action==='close') view.status='closed'
    if(action==='reopen') view.status='draft'
    if(action==='collect'||action==='refund') view.rows.find(r=>r.code===body.command.code)!.balance=0
    return structuredClone(view)
  })
  const grants=registrationGrants(['manage','finance',...roles].map(k=>'operations:registrations:'+k))
  const api={query:scopes} as unknown as WindowProps['api']
  const client={queryRegistrationFees:query,assessRegistrationFees:save,collectRegistrationFees:save,reverseRegistrationFees:save} as unknown as Client
  const mount=()=>render(<FeeWorkspace selected={{}} {...{api,client,grants,memory}} back={vi.fn()}/>)
  const {unmount}=mount()
  await click('費用')
  await screen.findByText(view.status==='stale'?'待重新核對':'逐人明細')
  return {people,scope,view,scopes,query,save,memory,mount,unmount}
}

it('reconciles only the selected passenger’s portion and the original payer without posting',async()=>{
  const {view,people:[a,b]}=fixture()
  view.entries.push({action:'return',original:'T-0001',ref:'T-0002',date:'2025-01-02',amount:200,lines:[{code:b,leg:'both',amount:200}]})
  view.operationIds.push(crypto.randomUUID())
  view.totals.returned=200
  view.totals.refunds=1
  const {save}=await setup({entries:view.entries,operationIds:view.operationIds,totals:view.totals})
  fireEvent.click(screen.getByRole('button',{name:new RegExp(b)}))
  const summary=screen.getByText(/此人票款核對/)
  expect(summary).toHaveTextContent('800')
  fireEvent.click(summary)
  const panel=within(summary.closest('details')!)
  await panel.findByText(/平台實退不代表/)
  expect(panel.getByText(/平台實退 · T-0002/)).toBeVisible()
  expect(panel.getAllByText('付款人 · '+a)).toHaveLength(2)
  expect(panel.getByText(/全程 · .*1,000/)).toBeVisible()
  expect(panel.queryByText(/2,000/)).toBeNull()
  expect(panel.queryByRole('button')).toBeNull()
  set('查詢人員','ａｂｃｄ１２３４　-02')
  expect(screen.getByText('1 / 3')).toBeVisible()
  await click('清除全部條件')
  expect(screen.getByText('3 / 3')).toBeVisible()
  expect(screen.getByLabelText('查詢人員')).toHaveFocus()
  expect(screen.queryByText(/此人票款核對/)).toBeNull()
  expect(save).not.toHaveBeenCalled()
})

it('does not expose an obsolete fee entry after changing the window API',async()=>{
  let finish!: (value:unknown)=>void
  const pending=new Promise(resolve=>{finish=resolve})
  const query=vi.fn().mockReturnValueOnce(pending)
  const latest=vi.fn().mockResolvedValue({rows:[],annualFees:false})
  const open=vi.fn()
  const link=(request:typeof query)=>(
    <FeeEntry.Provider value={open}>
      <AnnualFeeLink api={{query:request} as unknown as WindowProps['api']} legacy/>
    </FeeEntry.Provider>
  )
  const view=render(link(query))
  const signal=query.mock.calls[0][1]
  await act(async()=>{view.rerender(link(latest))})
  expect(signal.aborted).toBe(true)
  expect(latest).toHaveBeenCalledOnce()
  await act(async()=>{finish({rows:[],annualFees:true});await pending})
  expect(screen.queryByRole('button')).not.toBeInTheDocument()

  view.rerender(link(vi.fn().mockResolvedValue({rows:[],annualFees:true})))
  fireEvent.click(await screen.findByRole('button'))
  expect(open).toHaveBeenCalledWith(undefined,undefined,true)
})

it('keeps post-event access independent of any roster and hides grant-sensitive operations',async()=>{
  const {scopes,query,scope}=await setup({canExport:true},[])
  expect(scopes.mock.calls[0]).toEqual([{annualSettlement:true},expect.anything()])
  expect(query.mock.calls[0]).toEqual([scope.eventId,{eventVersion:scope.eventVersion,annualSettlement:true},expect.anything()])
  expect(screen.queryByRole('button',{name:/下載對帳|登記購票|新增代墊人|設定團費|團費已退/})).toBeNull()
  expect(screen.queryByText('核對發布內容')).toBeNull()
  expect(await screen.findByText('退 1,000')).toBeVisible()
  expect(screen.queryByText('發布站內通知')).toBeNull()
})

it('records receipts directly and closes only after every balance is zero without notify permission',async()=>{
  const {save,people}=await setup({},['collect','refund'])
  expect(screen.queryByText(/發布|通知|提醒/)).toBeNull()
  expect(screen.getByText('退 1,000')).toBeVisible()
  expect(screen.queryByRole('button',{name:'確認結案'})).toBeNull()
  for (const [i,code] of people.slice(0,2).entries()) {
    const person=new RegExp(code)
    await click(person)
    await click(i?'登記收款':'登記退款')
    expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('1000')
    set('本筆金額（元）','1001')
    fireEvent.click(screen.getByRole('radio',{name:'現金'}))
    await click(i?'確認收款':'確認退款')
    await screen.findByText('金額不可超過本次可收退的餘額。')
    set('本筆金額（元）','1000')
    await click(i?'確認收款':'確認退款')
    await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  }
  await click('確認結案')
  const closing=within(await screen.findByRole('dialog'))
  fireEvent.click(closing.getByRole('checkbox'))
  fireEvent.click(closing.getByRole('button',{name:'確認結案'}))
  await screen.findByText('已結案')
  expect(save.mock.calls.map(([,b])=>b.command.action)).toEqual(['refund','collect','close'])
  expect(screen.queryByRole('button',{name:'確認結案'})).toBeNull()
},15000)

it('records a split purchase and keeps the original issuer and private fields out of the request',async()=>{
  const {people,save}=await setup()
  await click('登記購票')
  set('付款人','office')
  set('交易碼','T-0002')
  set('訂單碼','O-1234')
  set('本筆金額（元）','555')
  set('航段','out')
  expect(screen.queryByRole('button',{name:/FFAA0003-01 .*去程/})).toBeNull()
  await click(/ABCD1234-01 .*去程/)
  await click(/ABCD1234-02 .*去程/)
  expect(screen.queryByText('平分本筆')).toBeNull()
  set('ABCD1234-01 · 去程','222')
  await click('確認登記')
  expect(await screen.findByText(/合計須等於本筆交易/)).toBeVisible()
  set('ABCD1234-02 · 去程','333')
  await click('確認登記')
  expect(await screen.findByText(/已有相關交易/)).toBeVisible()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByLabelText('已核對原始憑證，確認為另一筆扣款。'))
  await click('確認登記')
  await waitFor(()=>expect(save).toHaveBeenCalledTimes(1))
  expect(save.mock.calls[0][1].command).toEqual({action:'buy',order:'O-1234',payer:'office',ref:'T-0002',
    amount:555,date:expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),lines:[
      {code:people[0],leg:'out',amount:222},{code:people[1],leg:'out',amount:333}]})
})

it('forces reconciliation after a lost response and never auto-replays', async()=>{
  const {save,view,memory,unmount,mount}=await setup()
  save.mockImplementationOnce(async(_,body)=>{
    view.entries.push(body.command)
    view.operationIds.push(body.operationId)
    view.version=crypto.randomUUID()
    throw Error('lost')
  })
  await click('新增代墊人')
  await click('列出全部代號')
  fireEvent.click(screen.getByText('找不到付款人？核對外部代墊人'))
  confirmExternal('P-0010')
  await click('確認登記')
  await screen.findByText(/未能確認登記結果/)
  expect(memory.interrupted?.operationId).toBe(save.mock.calls[0][1].operationId)
  unmount()
  mount()
  await screen.findByText(/查到這筆操作/)
  expect(await find('登記購票')).toBeDisabled()
  await click('已核對紀錄')
  expect(await find('登記購票')).toBeEnabled()
  expect(memory.interrupted).toBeUndefined()
  expect(save).toHaveBeenCalledTimes(1)
})

it('does not retain an old statement across failed or incompatible refreshes',async()=>{
  const {query,view}=await setup()
  query.mockResolvedValueOnce({...view,operationIds:[]})
  await click('重新查詢')
  expect(await screen.findByText(/無法核對最新費用/)).toBeVisible()
  expect(screen.queryByText('逐人明細')).toBeNull()
  query.mockRejectedValueOnce(new OperationsApiError(403,'forbidden'))
  await click('重新查詢')
  expect(await screen.findByText(/目前沒有本場費用權限/)).toBeVisible()
  expect(screen.queryByText('登記購票')).toBeNull()
})

it('keeps exceptions out of preview balances and clears stale or conflicting writes',async()=>{
  const {save}=await setup({blockers:['待審未決']})
  expect(screen.getByText(/待審未決/)).toBeVisible()
  expect(screen.queryByText('核對發布內容')).toBeNull()
  expect(screen.queryByText('發布站內通知')).toBeNull()
  expect(screen.queryByText('退 1,000')).toBeNull()
  save.mockRejectedValueOnce(new OperationsApiError(409,'conflict'))
  await click('設定團費')
  set('適用對象','ABCD1234-01')
  set('團費','0')
  await click('確認登記')
  await screen.findByText(/名單或帳目已變更/)
  expect(screen.queryByText('逐人明細')).toBeNull()
  expect(save.mock.calls[0][1].command).toEqual({action:'fee',code:'ABCD1234-01',amount:0,other:0})
})

it.each([409,422])('rechecks a cash conflict (%i) without replaying a payment or asking for a code',async status=>{
  const {save,query,view,people}=await setup()
  save.mockRejectedValueOnce(status===409 ? new OperationsApiError(409,'conflict') :
    new OperationsApiError(422,'invalid_settlement','交易碼已使用，請核對原始憑證，勿重複登記。'))
  await click(new RegExp(people[1]))
  await click('登記收款')
  fireEvent.click(screen.getByRole('radio',{name:'現金'}))
  view.version=crypto.randomUUID()
  view.operationIds.push(crypto.randomUUID())
  view.entries.push({action:'collect',ref:'T-0002',code:people[1],amount:600,method:'cash',date:'2025-01-01'})
  view.rows[1].balance=400
  await click('確認收款')
  await screen.findByText(/帳目已更新，請先核對/)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(query).toHaveBeenCalledTimes(2)
  expect(save).toHaveBeenCalledTimes(1)
  await click(new RegExp(people[1]))
  await click('登記收款')
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('400')
  fireEvent.click(screen.getByRole('radio',{name:'現金'}))
  await click('確認收款')
  await waitFor(()=>expect(save).toHaveBeenCalledTimes(2))
  expect(save.mock.calls[1][1].command).toMatchObject({amount:400,ref:'T-0003'})
})

it('only exposes reopening when a published source changed', async()=>{
  await setup({status:'stale',blockers:['資料有異動']})
  expect(await find('重新開帳')).toBeVisible()
  expect(screen.queryByText('試算費用')).toBeNull()
  expect(screen.queryByRole('button',{name:'確認結案'})).toBeNull()
})

it('preserves the form after an explicit rejection so the operator can correct it',async()=>{
  const {save}=await setup()
  save.mockRejectedValueOnce(new OperationsApiError(422,'invalid_settlement','請由另一位同工核對。'))
  await click('新增代墊人')
  await click('列出全部代號')
  fireEvent.click(screen.getByText('找不到付款人？核對外部代墊人'))
  confirmExternal('P-0001')
  await click('確認登記')
  expect(await screen.findByText('請由另一位同工核對。')).toBeVisible()
  expect(screen.getByLabelText('代墊人代號')).toHaveValue('P-0001')
  expect(save).toHaveBeenCalledTimes(1)
  confirmExternal('P-0002')
  await click('確認登記')
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  expect(save).toHaveBeenCalledTimes(2)
})

it('rechecks the server immediately before an export and hides obsolete balances on revocation', async()=>{
  const {query,view}=await setup({canExport:true})
  query.mockResolvedValueOnce({...view,canExport:false})
  await click('下載對帳')
  expect(await screen.findByText(/費用已隱藏/)).toBeVisible()
  expect(screen.queryByText('逐人明細')).toBeNull()
})

it('does not close when the version changes during the final automatic check',async()=>{
  const {query,view,save}=await setup({rows:fixture().view.rows.map(row=>({...row,balance:0}))})
  query.mockResolvedValueOnce({...view,version:crypto.randomUUID()})
  await click('確認結案')
  expect(await screen.findByText(/名單或帳目已更新/)).toBeVisible()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(save).not.toHaveBeenCalled()
})

it('sorts by signed balance after preview only, without changing any posting',async()=>{
  const {save}=await setup()
  expect(screen.getByRole('button',{name:/應退補/})).toBeVisible()
  await click(/應退補/)
  expect(screen.getAllByRole('rowheader')[0]).toHaveTextContent('ABCD1234-01')
  await click(/應退補/)
  expect(screen.getAllByRole('rowheader')[0]).toHaveTextContent('ABCD1234-02')
  expect(save).not.toHaveBeenCalled()
})

it('treats a mismatched payment receipt as unconfirmed even when the version and total change',async()=>{
  const {view,save,memory}=await setup()
  save.mockImplementationOnce(async (_,body)=>({
    ...view,version:crypto.randomUUID(),operationIds:[...view.operationIds,body.operationId],
    entries:[...view.entries,{...body.command,method:'transfer'}],
  }))
  await click('登記預收款')
  set('團費歸屬人','ABCD1234-01')
  expect(screen.queryByText('進階設定')).toBeNull()
  expect(screen.queryByLabelText('交易碼')).toBeNull()
  fireEvent.click(screen.getByRole('radio',{name:'現金'}))
  set('本筆金額（元）','250')
  await click('確認預收')
  expect(await screen.findByText(/未能確認登記結果/)).toBeVisible()
  expect(memory.interrupted?.action).toBe('deposit')
})

it('keeps original tickets for approved switches to independent travel and excludes unresolved participants',async()=>{
  const {view,people}=fixture()
  view.rows[0].mode='independent'
  view.rows[1].mode='pending'
  view.rows[2].mode='cancelled'
  await setup({rows:view.rows,blockers:['資格待確認']})
  expect(await screen.findByText(/請在會前回總覽核實/)).toBeVisible()
  await click('登記購票')
  const panel=within(await screen.findByRole('dialog'))
  expect(panel.getByRole('button',{name:/ABCD1234-01 .*出票後改自訂/})).toBeEnabled()
  expect(panel.queryByRole('button',{name:new RegExp(people[1])})).toBeNull()
  expect(panel.getByRole('button',{name:/FFAA0003-01 .*已取消/})).toBeEnabled()
  expect(panel.getByText(/未退金額列入個人費用/)).toBeVisible()
})

it('routes new purchases exclusively to the ticket desk while retaining original receipt actions',async()=>{
  const {view,scope}=fixture()
  const tickets=vi.fn()
  const grants=registrationGrants(['operations:registrations:manage','operations:registrations:finance','operations:registrations:collect','operations:registrations:refund'])
  render(<FeePanel deskEvent={{...scope,ticketDeskEnabled:true} as unknown as import('../EditDeadline').AnnualEvent}
    tickets={tickets} memory={{}} capture={{current:null}} view={view} grants={grants}
    busy={false} blocked={false} check={vi.fn()} post={vi.fn()}/>)
  await click('前往機票')
  expect(tickets).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText(/^歷次登記/))
  await waitFor(()=>expect(document.querySelectorAll('.fee-history .fee-actions button')).toHaveLength(1))
  await click(/ABCD1234-01/)
  fireEvent.click(screen.getByText(/^此人歷次登記/))
  await waitFor(()=>expect(document.querySelectorAll('.fee-history .fee-actions button')).toHaveLength(2))
  expect(screen.queryByText('補登另一筆實扣款')).toBeNull()
  expect(screen.queryByRole('button',{name:/登記票款|登記購票/})).toBeNull()
  fireEvent.click(screen.getByText('代墊與票款'))
  expect(screen.queryByRole('button',{name:/改票加價|平台實退/})).toBeNull()
  await click('新增代墊人')
  await click('列出全部代號')
  expect(screen.queryByRole('button',{name:/選用/})).toBeNull()
  expect(screen.queryByLabelText('訂單碼')).toBeNull()
  expect(tickets).toHaveBeenCalledTimes(1)
})

it.each(['buy','return','change'] as const)('does not revive a legacy %s draft when the enabled desk is unavailable',action=>{
  const {view,scope}=fixture()
  const grants=registrationGrants(['operations:registrations:manage','operations:registrations:finance','operations:registrations:collect','operations:registrations:refund'])
  const memory:FeeMemory={draft:{version:view.version,source:{...scope,office:true},expires:Date.now()+60000,
    input:{action,fields:{amount:'500'}}}}
  render(<FeePanel deskEvent={{...scope,ticketDeskEnabled:true} as unknown as import('../EditDeadline').AnnualEvent}
    memory={memory} capture={{current:null}} view={view} grants={grants}
    busy={false} blocked={false} check={vi.fn()} post={vi.fn()}/>)
  expect(screen.queryByRole('button',{name:/登記購票|前往機票/})).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('keeps history filtering local and preserves passenger picks when clearing the filter',async()=>{
  const {view}=fixture()
  const extras=Array.from({length:5},(_,index)=>({...view.rows[0],code:'ABCD9999-0'+(index+1)}))
  const {save}=await setup({rows:[...view.rows,...extras]})
  fireEvent.click(screen.getByText(/^歷次登記/))
  const history=screen.getByLabelText('查詢紀錄')
  const entries=within(history.closest('details')!)
  set('查詢紀錄','missing')
  expect(entries.queryByText(/T-0001/)).toBeNull()
  fireEvent.click(entries.getByRole('button',{name:'清除搜尋'}))
  expect(history).toHaveFocus()
  expect(entries.getAllByText(/T-0001/).length).toBeGreaterThan(0)
  await click('登記購票')
  const passengers=screen.getByLabelText('找乘客')
  await click(/ABCD1234-01 .*全程/)
  set('找乘客','9999')
  expect(screen.queryByRole('button',{name:/ABCD1234-01 .*全程/,pressed:true})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'清除搜尋'}))
  expect(passengers).toHaveFocus()
  expect(screen.getByRole('button',{name:/ABCD1234-01 .*全程/,pressed:true})).toBeVisible()
  expect(save).not.toHaveBeenCalled()
})

it('offers only individual fee targets for a member-only statement',async()=>{
  const {view}=fixture()
  view.memberOnly=true
  view.rows[1].fee=null
  const grants=registrationGrants(['operations:registrations:manage','operations:registrations:finance','operations:registrations:collect'])
  render(<FeePanel memory={{}} capture={{current:null}} view={view} grants={grants}
    busy={false} blocked={false} check={vi.fn()} post={vi.fn()}/>)
  await click('設定團費')
  const select=within(await screen.findByRole('dialog')).getByLabelText('適用對象')
  expect(within(select).queryByRole('option',{name:/全部尚未核費/})).toBeNull()
  expect(within(select).getAllByRole('option').length).toBeGreaterThan(1)
})

it('retries a temporary ledger read in place without publishing any command',async()=>{
  const {mount,unmount,query,save}=await setup()
  unmount()
  query.mockRejectedValueOnce(new OperationsApiError(503))
  vi.useFakeTimers()
  try{
    mount()
    await act(async()=>vi.advanceTimersByTimeAsync(20))
    fireEvent.click(screen.getByRole('button',{name:'費用'}))
    await act(async()=>vi.advanceTimersByTimeAsync(50))
    expect(screen.queryByText(/無法核對最新費用/)).toBeNull()
    await act(async()=>vi.advanceTimersByTimeAsync(6000))
    expect(screen.getByText('逐人明細')).toBeVisible()
    expect(query).toHaveBeenCalledTimes(3)
    expect(save).not.toHaveBeenCalled()
  }finally{vi.useRealTimers()}
})

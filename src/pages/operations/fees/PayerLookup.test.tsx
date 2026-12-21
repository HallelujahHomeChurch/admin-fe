import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import { registrationGrants } from '../registration-finance'
import { AnnualWorkspace } from '../annual-context'
import type { OfficeTable } from '../office-rows'
import { OfficeLedger, type OfficeLedgerAccess } from './posting'
import { FeeForm, type Editor } from './FeeForm'
import { FeePanel } from './FeePanel'
import { useTicketPurchases } from './useTicketPurchases'
import { fixture } from './fixture.test-data'
import type { FeeMemory } from './entry'
import type { View } from './ledger'

const grants=registrationGrants(['manage','finance','collect','refund','notify'].map(k=>'operations:registrations:'+k))
const {people:[a,b,c]}=fixture()
const labels=new Map([[a,'同名測試'],[b,'同名測試'],[c,'代墊測試']])
const query='查本場人員與既有代墊人'
const external='找不到付款人？核對外部代墊人'
const panel=()=>within(screen.getByRole('dialog'))
const fill=(name:string,value:string)=>fireEvent.change(panel().getByLabelText(name),{target:{value}})
const press=(name:string)=>fireEvent.click(panel().getByRole('button',{name}))
const select=(code:string)=>press('選用 '+code)
const confirmNames=()=>fireEvent.click(panel().getByLabelText(/已核對本場報名名單/))
const confirmCodes=()=>fireEvent.click(panel().getByLabelText(/已核對既有外部代號/))

function ledger() {
  const {scope,view}=fixture()
  view.rows.push({...view.rows[2],code:'P-0007',mode:'payer',self:false})
  view.entries.push({action:'payer',code:'P-0007'})
  view.operationIds.push(crypto.randomUUID())
  return {scope,view}
}
function mountForm(editor:Editor,named=true,view:View=ledger().view) {
  const post=vi.fn(),onUsePayer=vi.fn()
  const memory:FeeMemory={location:{office:true,eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID()}}
  const capture={current:null as null|(()=>void)}
  const person=(code:string)=>named&&labels.has(code)?labels.get(code)+' · '+code:code
  render(<FeeForm {...{editor,named,view,post,memory,capture,person,onUsePayer}} busy={false} close={vi.fn()}/>)
  return {post,onUsePayer,capture,memory}
}

it('distinguishes a non-passenger payer in 費用 and opens the purchase without creating a registration or adding a passenger',()=>{
  const {view}=ledger()
  const post=vi.fn()
  render(<FeePanel view={view} names={labels} grants={grants} memory={{}} capture={{current:null}}
    check={vi.fn()} busy={false} blocked={false} reviewed={false} post={post}/>)
  fireEvent.click(screen.getByRole('button',{name:'新增代墊人'}))
  fill(query,'代墊測試')
  select('代墊測試 · '+c)
  expect(panel().getByLabelText('付款人')).toHaveValue(c)
  expect(panel().getByLabelText('本筆金額（元）')).toHaveValue('')
  expect(panel().queryByRole('button',{name:/移除/})).toBeNull()
  expect(post).not.toHaveBeenCalled()
})

function TicketDesk({table}:{table:OfficeTable}) {
  const ticket=useTicketPurchases(true,table,apply=>apply())
  return <>{ticket?.panel}{ticket?.checkbox(a)}{ticket?.checkbox(b)}</>
}
it('retains the selected passengers in 訂票 when an existing external payer is chosen',async()=>{
  const {view,scope}=ledger()
  const current={...scope,authorityId:crypto.randomUUID()}
  const billingEvent:RegistrationWindowSummary={...current,paused:false,globalAdmin:true,officeTables:true,liveCount:3,
    opensAt:new Date().toISOString(),closesAt:scope.expiresAt,endsAt:scope.expiresAt,phase:'open',trialCount:0}
  const table:OfficeTable={...scope,view:'roster',until:scope.expiresAt,headers:[],rows:[...labels]}
  const api={query:vi.fn(async(body:{eventId?:string})=>body.eventId?view:{items:[current]}),decide:vi.fn()}
  const access={api,client:{},memory:{}} as unknown as OfficeLedgerAccess
  render(<OfficeLedger.Provider value={access}>
    <AnnualWorkspace.Provider value={{billingEvent,target:null,fees:vi.fn()}}>
      <TicketDesk table={table}/>
    </AnnualWorkspace.Provider>
  </OfficeLedger.Provider>)
  for(const code of [a,b]) fireEvent.click(await screen.findByLabelText('選取乘客 '+code))
  fireEvent.click(screen.getByRole('button',{name:'新增代墊人'}))
  fill(query,'p-0007')
  expect(panel().queryByText(external)).toBeNull()
  select('P-0007')
  expect(panel().getByLabelText('付款人')).toHaveValue('P-0007')
  fill('本筆金額（元）','105')
  expect(panel().getByLabelText('同名測試 · '+a+' · 全程')).toHaveValue('53')
  expect(panel().getByLabelText('同名測試 · '+b+' · 全程')).toHaveValue('52')
  expect(api.decide).not.toHaveBeenCalled()
})

it('offers all same-name matches including an ineligible registration and never silently selects one',()=>{
  const {view}=ledger()
  view.rows[1].mode='pending'
  view.rows[0].mode='cancelled'
  const {post,onUsePayer}=mountForm({action:'payer'},true,view)
  expect(panel().queryByLabelText('代墊人代號')).toBeNull()
  fill(query,'同名測試')
  expect(panel().getByText(/資格待確認/)).toBeVisible()
  expect(panel().getByText('已取消')).toBeVisible()
  expect(panel().queryByRole('button',{name:'選用 同名測試 · '+b})).toBeNull()
  expect(onUsePayer).not.toHaveBeenCalled()
  select('同名測試 · '+a)
  expect(onUsePayer).toHaveBeenCalledWith(a)
  expect(post).not.toHaveBeenCalled()
})
it('blocks an exact pending code and an existing P-code, but allows a distinct same-name person after both checks',()=>{
  const {view}=ledger()
  view.rows[1].mode='pending'
  const {post}=mountForm({action:'payer'},true,view)
  fill(query,b)
  expect(panel().queryByText(external)).toBeNull()
  fill(query,'同名測試')
  fireEvent.click(panel().getByText(external))
  fill('代墊人代號','P-0007')
  expect(panel().getByRole('alert')).toHaveTextContent('代號已存在')
  expect(panel().getByRole('button',{name:'確認登記'})).toBeDisabled()
  fill('代墊人代號','P-0008')
  confirmNames()
  expect(panel().getByRole('button',{name:'確認登記'})).toBeDisabled()
  confirmCodes()
  fill('代墊人代號','P-0009')
  expect(panel().getByLabelText(/已核對本場報名名單/)).not.toBeChecked()
  expect(panel().getByLabelText(/已核對既有外部代號/)).not.toBeChecked()
  confirmNames()
  confirmCodes()
  press('確認登記')
  expect(post).toHaveBeenCalledTimes(1)
  expect(post).toHaveBeenCalledWith({action:'payer',code:'P-0009'})
})
it('requires the original list in code-only mode and never keeps the search text or either check in a draft',()=>{
  const {post,capture,memory}=mountForm({action:'payer'},false)
  fill(query,'同名測試')
  expect(panel().queryByText(external)).toBeNull()
  expect(panel().queryByText(/代墊測試/)).toBeNull()
  fill(query,'P-00')
  expect(panel().getByRole('button',{name:'選用 P-0007'})).toBeEnabled()
  expect(panel().queryByText(external)).toBeNull()
  press('列出全部代號')
  expect(panel().getByRole('button',{name:'選用 '+a})).toBeEnabled()
  expect(panel().getByRole('button',{name:'選用 P-0007'})).toBeEnabled()
  fireEvent.click(panel().getByText(external))
  fill('代墊人代號','P-0012')
  confirmNames()
  confirmCodes()
  act(()=>capture.current?.())
  expect(memory.draft?.input.fields).toEqual({code:'P-0012'})
  expect(JSON.stringify(memory.draft)).not.toMatch(/同名測試|checkedNames|checkedCodes/)
  fill(query,'其他')
  expect(panel().queryByRole('button',{name:'確認登記'})).toBeNull()
  expect(post).not.toHaveBeenCalled()
})
it.each(['buy','change'] as const)('reuses an existing payer in a %s without losing manual amounts, legs or the source',action=>{
  const purchase=action==='buy'
  const {post}=mountForm(purchase?{action,passengers:[a,b],order:'O-1034'}:{action,original:'T-0001',code:a})
  fill('交易碼','T-0032')
  fill('本筆金額（元）','141')
  if(purchase)fill('套用全部乘客','back')
  const leg=purchase?'回程':'全程'
  fill('同名測試 · '+a+' · '+leg,purchase?'21':'141')
  if(purchase)fill('同名測試 · '+b+' · '+leg,'120')
  if(purchase)fireEvent.click(panel().getByLabelText(/確認為另一筆扣款/))
  fireEvent.click(panel().getByText('搜尋付款人姓名或代號'))
  fill(query,'代墊測試')
  select('代墊測試 · '+c)
  expect(panel().getByLabelText('交易碼')).toHaveValue('T-0032')
  expect(panel().getByLabelText('付款人')).toHaveValue(c)
  if(purchase) {
    expect(panel().getByLabelText(/確認為另一筆扣款/)).not.toBeChecked()
    fireEvent.click(panel().getByLabelText(/確認為另一筆扣款/))
  }
  press('確認登記')
  expect(post).toHaveBeenCalledWith({action,payer:c,ref:'T-0032',amount:141,date:expect.any(String),
    ...(purchase?{order:'O-1034',lines:[{code:a,leg:'back',amount:21},{code:b,leg:'back',amount:120}]}:
      {original:'T-0001',lines:[{code:a,leg:'both',amount:141}]})})
})
it.each([false,true])('describes automatic email only when the current view advertises it (%s)',enabled=>{
  const {view}=ledger()
  mountForm({action:'publish'},false,Object.assign(view,{mail:{enabled,rows:[],reminders:[]}}))
  expect(!!panel().queryByText(/自動排程寄送 Email/)).toBe(enabled)
})

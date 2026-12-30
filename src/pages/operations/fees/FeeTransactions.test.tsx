import { TicketReceipts } from './TicketReceipts'
import { ticketHistory } from './ticketHistory'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { registrationGrants } from '../registration-finance'
import { FeeForm, type Editor } from './FeeForm'
import { FeePanel } from './FeePanel'
import { fixture } from './fixture.test-data'
import type { FeeInput } from './entry'
import type { Command, View } from './ledger'

const grants=registrationGrants(['manage','finance','collect','refund','notify'].map(k=>'operations:registrations:'+k))
const {people:[first,second,third]}=fixture()
const fill=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}})
const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole('button',{name}))
function add(view:View,entry:Command) {
  view.entries.push(entry)
  view.operationIds.push(crypto.randomUUID())
}
function drawer(editor:Editor,view=fixture().view,restored?:FeeInput,previewVoid=async()=>({[first]:8000,[second]:0,[third]:0}) as Record<string,number>|null) {
  const post=vi.fn(async (_command:Command)=>{})
  render(<FeeForm previewVoid={previewVoid} editor={editor} view={view} post={post} memory={{}} busy={false} person={code=>code}
    restored={restored} capture={{current:null}} close={vi.fn()} named={false}/>)
  return post
}
function panel(view:View,readonly=false) {
  const locate=vi.fn(),post=vi.fn()
  render(<FeePanel view={view} post={post} locate={locate} capture={{current:null}} memory={{}}
    grants={readonly?registrationGrants([]):grants} busy={false} blocked={false} check={vi.fn()}/>)
  return {locate,post}
}

it.each([['collect',second,'收'],['refund',first,'退']] as const)('prefills only the open %s balance and submits a partial amount with an automatic reference', (action,code,kind)=>{
  const post=drawer({action,code})
  expect(screen.getByText('應'+kind+'金額')).toBeVisible()
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('1000')
  expect(screen.queryByLabelText('交易碼')).toBeNull()
  expect(screen.queryByText('進階設定')).toBeNull()
  expect(screen.getByRole('dialog').querySelector('[name=ref]')).toBeNull()
  expect(screen.queryByText('帶入全部未結金額')).toBeNull()
  const submit=screen.getByRole('button',{name:'確認'+kind+'款'})
  fireEvent.click(submit)
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('radio',{name:'轉帳'}))
  fill('本筆金額（元）','350')
  fireEvent.click(submit)
  expect(post).toHaveBeenCalledOnce()
  expect(post).toHaveBeenCalledWith({action,code,amount:350,method:'transfer',ref:'T-0002',date:expect.any(String)})
})

it('restores a partial amount but ignores an obsolete reference in a cash draft',()=>{
  const editor={action:'refund',code:first} as const
  const post=drawer(editor,fixture().view,{...editor,fields:{amount:'240',ref:'T-0001'}})
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('240')
  fireEvent.click(screen.getByRole('radio',{name:'現金'}))
  click('確認退款')
  expect(post).toHaveBeenCalledOnce()
  expect(post).toHaveBeenCalledWith(expect.objectContaining({ref:'T-0002',amount:240,code:first}))
})

it.each(['withdraw','void'] as const)('distinguishes matching receipt labels without exposing internal codes for %s',async action=>{
  const {view}=fixture()
  for (const ref of ['T-0002','T-0003']) add(view,{action:'deposit',code:first,ref,amount:425,date:'2025-02-01',method:'transfer'})
  const post=drawer({action},view)
  const select=screen.getByLabelText('原交易')
  const options=within(select).getAllByRole('option',{name:/425/})
  expect(options).toHaveLength(2)
  expect(options[0].textContent).not.toEqual(options[1].textContent)
  for(const text of [first,'2025-02-01','轉帳'])expect(options[0]).toHaveTextContent(text)
  expect(select).not.toHaveTextContent(/T-\d+/)
  fill('原交易','T-0003')
  expect(select).toHaveDisplayValue('2. '+first)
  expect(screen.getByText(/2025-02-01 · 轉帳 · NT\$ 425/,{selector:'p'})).toBeVisible()
  expect(screen.queryByText('進階設定')).toBeNull()
  expect(screen.queryByLabelText('交易碼')).toBeNull()
  if(action==='withdraw'){
    fireEvent.click(screen.getByRole('radio',{name:'現金'}))
    click('確認退回')
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ref:'T-0004',original:'T-0003',amount:425}))
  }else{
    await screen.findByText('沖銷後應收')
    fill('沖銷原因','mistake')
    fireEvent.click(screen.getByRole('checkbox'))
    click('確認沖銷')
    expect(post).toHaveBeenCalledWith({action:'void',original:'T-0003',reason:'mistake'})
  }
})

it('keeps receipt codes out of history summaries and actions but available in details',async()=>{
  const {view}=fixture()
  add(view,{action:'deposit',code:first,amount:400,ref:'T-0002',date:'2025-02-02',method:'cash'})
  panel(view)
  const summary=screen.getByText(/^歷次登記/)
  fireEvent.click(summary)
  const history=within(summary.closest('details')!)
  const row=history.getByText('預收款已登記').closest('summary')!
  expect(row).not.toHaveTextContent('T-0002')
  expect(row).toHaveTextContent('現金')
  expect(history.getByText(/交易碼 · T-0002/)).not.toBeVisible()
  fireEvent.click(row)
  expect(history.getByText(/交易碼 · T-0002/)).toBeVisible()
  expect(await within(row.closest('details')!).findByRole('button',{name:'沖銷錯帳'})).toBeVisible()
  fill('查詢紀錄','T-0002')
  expect(history.queryByText('登記購票')).toBeNull()
})

it('never replaces a deliberately cleared draft with the full amount',()=>{
  const editor={action:'collect',code:second} as const
  drawer(editor,fixture().view,{...editor,fields:{}})
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('')
})

it('does not present an unverified balance as a zero or request it as a deposit',()=>{
  const {view}=fixture()
  view.blockers=['資格待確認']
  drawer({action:'deposit',code:second},view)
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('')
  expect(screen.queryByText('應收金額')).toBeNull()
})

it('updates the amount for the selected person without copying the last payment',()=>{
  drawer({action:'deposit'})
  fill('團費歸屬人',second)
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('1000')
  fill('本筆金額（元）','125')
  fill('團費歸屬人',first)
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('')
})

it('carries all selected passengers into one charge, splits in selection order and invalidates confirmation on edits',()=>{
  const post=drawer({action:'buy',passengers:[second,first],order:'O-0001'})
  expect(screen.getByLabelText('付款人')).toHaveValue('')
  expect(screen.getByLabelText('交易碼')).toHaveValue('T-0002')
  expect(screen.getByLabelText('訂單碼')).toHaveValue('O-0001')
  fill('套用全部乘客','out')
  click(second+' · 付款')
  fill('本筆金額（元）','903')
  expect(screen.getByLabelText(second+' · 去程')).toHaveValue('452')
  expect(screen.getByLabelText(first+' · 去程')).toHaveValue('451')
  const consent=screen.getByLabelText('已核對原始憑證，確認為另一筆扣款。')
  fireEvent.click(consent)
  fill(second+' · 去程','500')
  expect(consent).not.toBeChecked()
  fill('本筆金額（元）','951')
  expect(screen.getByLabelText(second+' · 去程')).toHaveValue('500')
  fireEvent.click(consent)
  fill('交易碼','T-0098')
  expect(consent).not.toBeChecked()
  click('確認登記')
  expect(post).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('已有相關交易')
  fireEvent.click(consent)
  expect(screen.queryByRole('alert')).toBeNull()
  click('確認登記')
  expect(post).toHaveBeenCalledTimes(1)
  expect(post).toHaveBeenCalledWith({action:'buy',payer:second,order:'O-0001',ref:'T-0098',amount:951,date:expect.any(String),
    lines:[{code:second,leg:'out',amount:500},{code:first,leg:'out',amount:451}]})
})

it('offers only the office leg and excludes independently arranged travelers',()=>{
  const {view}=fixture()
  view.rows[0].excludedLegs='back'
  view.rows[1].excludedLegs='both'
  drawer({action:'buy',passengers:[first]},view)
  const choice=within(screen.getByLabelText('套用全部乘客'))
  expect(choice.getByRole('option',{name:'去程'})).toBeEnabled()
  expect(choice.getByRole('option',{name:'全程'})).toBeDisabled()
  expect(choice.getByRole('option',{name:'回程'})).toBeDisabled()
  expect(screen.getByLabelText('套用全部乘客')).toHaveValue('out')
  fireEvent.click(screen.getByText('調整乘客或另加航段'))
  expect(screen.queryByRole('button',{name:new RegExp(second+' · 去程')})).toBeNull()
})

it('does not recalculate a mixed-leg or restored allocation',()=>{
  const {view}=fixture()
  drawer({action:'buy'},view,{action:'buy',fields:{amount:'200',payer:'office'},
    parts:[{code:first,leg:'back',amount:160},{code:second,leg:'back',amount:40}]})
  fill('本筆金額（元）','555')
  expect(screen.getByLabelText(first+' · 回程')).toHaveValue('160')
  fill(second+' · 調整航段','out')
  expect(screen.getByLabelText(second+' · 去程')).toHaveValue('40')
  expect(screen.getByRole('checkbox')).not.toBeChecked()
})
it('requires explicit allocation for different legs',()=>{
  drawer({action:'buy',passengers:[first,second]})
  fill(second+' · 調整航段','out')
  fill('本筆金額（元）','500')
  expect(screen.getByLabelText(second+' · 去程')).toHaveValue('')
  expect(screen.getByLabelText(first+' · 全程')).toHaveValue('')
})
it.each([[first,third],[first,first],Array<string>(101).fill(first)])('never silently drops invalid passengers %#',(...codes:string[])=>{
  const post=drawer({action:'buy',passengers:codes})
  expect(screen.getByRole('alert')).toHaveTextContent('無法完整核對')
  expect(screen.getByRole('button',{name:'確認登記'})).toBeDisabled()
  expect(post).not.toHaveBeenCalled()
})
it('brings the previous legs into another payment without copying amounts or inferring the payer',()=>{
  const {view}=fixture()
  view.entries[0].lines!.forEach(line=>{line.leg='back'})
  const segments=view.entries[0].lines
  const post=drawer({action:'buy',order:'O-0001',passengers:[first,second],segments},view)
  expect(screen.getByLabelText('航段')).toHaveValue('back')
  expect(screen.getByLabelText('套用全部乘客')).toHaveValue('back')
  expect(screen.getByLabelText(first+' · 回程')).toHaveValue('')
  expect(screen.getByLabelText(second+' · 回程')).toHaveValue('')
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('')
  expect(screen.getByLabelText('付款人')).toHaveValue('')
  expect(screen.getByLabelText('交易碼')).toHaveValue('T-0002')
  expect(segments?.[0].amount).toBe(1000)
  expect(post).not.toHaveBeenCalled()
})
it('refuses an incomplete passenger to leg mapping',()=>{
  drawer({action:'buy',passengers:[first,second],segments:[{code:first,leg:'out',amount:10}]})
  expect(screen.getByRole('alert')).toHaveTextContent('無法完整核對')
  expect(screen.getByRole('button',{name:'確認登記'})).toBeDisabled()
})
it('recognizes a fully refunded receipt and requires explicit confirmation for a separate charge',()=>{
  const {view}=fixture()
  add(view,{action:'return',original:'T-0001',ref:'T-0002',amount:2000,date:'2025-02-01',lines:view.entries[0].lines})
  const post=drawer({action:'buy',passengers:[first]},view)
  fill('付款人','office')
  fill('本筆金額（元）','250')
  click('確認登記')
  expect(screen.getByRole('alert')).toHaveTextContent('已有相關交易')
  expect(post).not.toHaveBeenCalled()
})
it('never falls back to other passengers when the focused person has no remaining refundable line',()=>{
  const {view}=fixture()
  add(view,{action:'return',original:'T-0001',ref:'T-0002',amount:1000,date:'2025-02-01',lines:[{code:first,leg:'both',amount:1000}]})
  drawer({action:'return',original:'T-0001',code:first},view)
  expect(screen.getByRole('alert')).toHaveTextContent('無法完整核對')
  expect(screen.getByRole('button',{name:'確認登記'})).toBeDisabled()
})
it('keeps used transaction codes unavailable after a reversal',()=>{
  const {view}=fixture()
  add(view,{action:'void',original:'T-0001',reason:'mistake'})
  const post=drawer({action:'buy',passengers:[first]},view)
  expect(screen.getByLabelText('交易碼')).toHaveValue('T-0002')
  expect(screen.getByLabelText('訂單碼')).toHaveValue('O-0002')
  fill('付款人','office')
  fill('交易碼','T-0001')
  fill('本筆金額（元）','100')
  click('確認登記')
  expect(post).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('交易碼已使用')
})

it('resets all charge fields when selecting a different source and never guesses a payer',()=>{
  const {view}=fixture()
  add(view,{...view.entries[0],ref:'T-0002',order:'O-0002',payer:second})
  drawer({action:'change'},view)
  fill('原交易','T-0001')
  fill('付款人',first)
  fill('交易碼','T-9999')
  fill('本筆金額（元）','500')
  click(first+' · 全程')
  fill('原交易','T-0002')
  expect(screen.getByLabelText('付款人')).toHaveValue('')
  expect(screen.getByLabelText('交易碼')).toHaveValue('T-0003')
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('')
  expect(screen.queryByLabelText(first+' · 全程')).toBeNull()
})

it('starts a return from the exact passenger and source, keeps the original payer and caps each remaining leg',async()=>{
  const {view}=fixture()
  add(view,{action:'return',ref:'T-0002',original:'T-0001',amount:400,date:'2025-02-01',lines:[{code:first,leg:'both',amount:400}]})
  const {post}=panel(view)
  click(new RegExp(first))
  const personal=screen.getByText(/此人歷次登記/)
  fireEvent.click(personal)
  fireEvent.click(within(personal.closest('details')!).getByText(/2025-01-01 · O-0001/))
  fireEvent.click(await within(personal.closest('details')!).findByRole('button',{name:'平台實退'}))
  const form=within(screen.getByRole('dialog'))
  expect(form.getByLabelText('原交易')).toBeDisabled()
  expect(form.queryByLabelText('付款人')).toBeNull()
  expect(form.queryByLabelText(second+' · 全程')).toBeNull()
  expect(form.queryByRole('button',{name:'平分本筆'})).toBeNull()
  fill('本筆金額（元）','650')
  fill(first+' · 全程','650')
  click('確認登記')
  expect(form.getByRole('alert')).toHaveTextContent('不可超過原扣款餘額')
  expect(post).not.toHaveBeenCalled()
  click('帶入所選可退餘額')
  fireEvent.click(form.getByRole('checkbox'))
  click('確認登記')
  expect(post).toHaveBeenCalledWith({action:'return',original:'T-0001',ref:'T-0003',date:expect.any(String),
    amount:600,lines:[{code:first,leg:'both',amount:600}]})
})
it('discloses all passengers and the entire charge before reversing one entry',()=>{
  drawer({action:'void',original:'T-0001',code:first})
  expect(screen.getByText(/整筆沖銷/)).toBeVisible()
  expect(screen.getByText(/2025-01-01 · NT\$ 2,000/,{selector:'p'})).toBeVisible()
  expect(screen.getByText(new RegExp(second+' · 全程'))).toBeVisible()
  expect(screen.getByLabelText('原交易')).toBeDisabled()
  expect(screen.getByRole('checkbox')).not.toBeChecked()
})

it('limits a participant withdrawal to that person’s remaining deposits',()=>{
  const {view}=fixture()
  add(view,{action:'deposit',code:first,amount:500,date:'2025-02-01',ref:'T-0002',method:'cash'})
  add(view,{action:'withdraw',code:first,amount:125,date:'2025-02-02',ref:'T-0003',method:'cash',original:'T-0002'})
  add(view,{action:'deposit',code:second,amount:300,date:'2025-02-01',ref:'T-0004',method:'cash'})
  const {post}=panel(view)
  click(new RegExp(first))
  click('退回指定預收款')
  expect(screen.getByLabelText('原交易')).toHaveValue('T-0002')
  expect(screen.getByLabelText('原交易')).toBeDisabled()
  expect(screen.getByText(/2025-02-01 · 現金 · NT\$ 500/,{selector:'p'})).toBeVisible()
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('375')
  fireEvent.click(screen.getByRole('radio',{name:'現金'}))
  click('確認退回')
  expect(post).toHaveBeenCalledWith({action:'withdraw',original:'T-0002',ref:'T-0005',date:expect.any(String),code:first,method:'cash',amount:375})
})

it('only links an exact participant code and keeps name-free finance navigation read-only without grants',async()=>{
  const {view}=fixture()
  view.blockers=[first+' 尚未核對',first+'0 尚未核對','資格未確認']
  const {locate}=panel(view,true)
  click(/回總覽核對/)
  expect(locate).toHaveBeenCalledWith(first)
  fireEvent.click(screen.getByText(/^歷次登記/))
  fireEvent.click(await screen.findByText(/2025-01-01 · O-0001/))
  expect(screen.queryByRole('button',{name:/平台實退|補登另一筆實扣款|沖銷錯帳/})).toBeNull()
})
it('filters outstanding balances on a historical ledger without implicitly posting or closing',()=>{
  const {view}=fixture()
  view.status='published'
  view.rows[0].notified=true
  const {post}=panel(view)
  expect(screen.queryByText(/通知|發布|提醒/)).toBeNull()
  click(/查看未結清/)
  expect(screen.queryByRole('button',{name:new RegExp(third)})).toBeNull()
  expect(screen.getAllByRole('rowheader')).toHaveLength(2)
  expect(screen.queryByRole('button',{name:'確認結案'})).toBeNull()
  expect(post).not.toHaveBeenCalled()
})

it('records actual change amounts per passenger without splitting the charge',()=>{
  const post=drawer({action:'change',original:'T-0001'})
  fill('付款人','office')
  fill('本筆金額（元）','700')
  click(first+' · 全程')
  click(second+' · 全程')
  expect(screen.queryByText('平分本筆')).toBeNull()
  expect(screen.getByLabelText(first+' · 全程')).toHaveValue('')
  expect(screen.getByLabelText(second+' · 全程')).toHaveValue('')
  fill(first+' · 全程','240')
  fill(second+' · 全程','460')
  click('確認登記')
  expect(post).toHaveBeenCalledWith(expect.objectContaining({action:'change',original:'T-0001',amount:700,
    lines:[{code:first,leg:'both',amount:240},{code:second,leg:'both',amount:460}]}))
})

it('keeps receipt history and void available without exposing ticket adjustments on the unified desk',async()=>{
  const {view}=fixture()
  const edit=vi.fn()
  render(<TicketReceipts allowTicketPosting={false} history={ticketHistory(view.entries)}
    view={view} person={code=>code} focus="" close={vi.fn()} edit={edit}/>)
  const panel=within(await screen.findByRole('dialog'))
  expect(panel.getByText(/O-0001/)).toBeVisible()
  expect(panel.queryByRole('button',{name:/補登另一筆實扣款|改票加價|平台實退/})).toBeNull()
  expect(panel.getByRole('button',{name:'沖銷錯帳'})).toBeEnabled()
  expect(edit).not.toHaveBeenCalled()
})

it('requires fresh confirmation after changing a reversal reason or source',async()=>{
  const {view}=fixture()
  add(view,{action:'deposit',ref:'T-0002',code:first,amount:200,date:'2025-02-02',method:'cash'})
  const post=drawer({action:'void'},view)
  const box=()=>screen.getByRole('checkbox')
  fill('原交易','T-0001')
  await screen.findByText('沖銷後應收')
  fill('沖銷原因','mistake')
  fireEvent.click(box())
  fill('沖銷原因','duplicate')
  expect(box()).not.toBeChecked()
  fireEvent.click(box())
  fill('原交易','T-0002')
  expect(box()).not.toBeChecked()
  await screen.findByText('沖銷後應收')
  expect(screen.getByLabelText('沖銷原因')).toHaveValue('')
  fill('沖銷原因','duplicate')
  fireEvent.submit(box().closest('form')!)
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(box())
  click('確認沖銷')
  expect(post).toHaveBeenCalledWith({action:'void',original:'T-0002',reason:'duplicate'})
})

it('limits withdrawal to verified credit after other refunds regardless of the original amount',()=>{
  const {view}=fixture()
  add(view,{action:'deposit',code:first,amount:3200,ref:'T-0002',date:'2025-01-01',method:'cash'})
  view.rows[0].balance=-200
  const post=drawer({action:'withdraw',code:first,original:'T-0002'},view)
  expect(screen.getByLabelText('本筆金額（元）')).toHaveValue('200')
  fireEvent.click(screen.getByRole('radio',{name:'轉帳'}))
  fill('本筆金額（元）','201')
  click('確認退回')
  expect(screen.getByRole('alert')).toHaveTextContent('不可超過')
  expect(post).not.toHaveBeenCalled()
  fill('本筆金額（元）','100')
  click('確認退回')
  expect(post).toHaveBeenCalledWith(expect.objectContaining({original:'T-0002',amount:100}))
})

it.each([0,200,null])('hides withdrawal for insufficient credit or unresolved balances %s',balance=>{
  const {view}=fixture()
  add(view,{action:'deposit',code:first,amount:300,ref:'T-0002',date:'2025-01-01',method:'cash'})
  if(balance===null)view.blockers=['待確認']
  else view.rows[0].balance=balance
  panel(view)
  click(new RegExp(first))
  expect(screen.queryByRole('button',{name:/退回指定預收款|退回此人團費|團費已退/})).toBeNull()
})

it('waits for the exact preview and never uses the prior transaction after a change',async()=>{
  const {view}=fixture()
  add(view,{action:'collect',code:second,amount:8000,ref:'T-0002',date:'2025-01-01',method:'cash'})
  let finish!:(value:Record<string,number>)=>void
  const pending=new Promise<Record<string,number>>(resolve=>{finish=resolve})
  const post=drawer({action:'void'},view,undefined,vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce({[first]:-1000,[second]:9000,[third]:0}))
  const submit=screen.getByRole('button',{name:'確認沖銷'})
  fill('原交易','T-0001')
  expect(submit).toBeDisabled()
  fill('原交易','T-0002')
  expect(screen.getByLabelText('原交易')).toHaveDisplayValue(second)
  await screen.findByText('NT$ 9,000')
  finish({[first]:-3000,[second]:6000,[third]:0})
  await pending
  expect(screen.queryByText('NT$ 6,000')).toBeNull()
  expect(screen.getByText('NT$ 9,000')).toBeVisible()
  expect(post).not.toHaveBeenCalled()
})

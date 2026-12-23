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
function drawer(editor:Editor,view=fixture().view,restored?:FeeInput) {
  const post=vi.fn(async (_command:Command)=>{})
  render(<FeeForm editor={editor} view={view} post={post} memory={{}} busy={false} person={code=>code}
    restored={restored} capture={{current:null}} close={vi.fn()} named={false}/>)
  return post
}
function panel(view:View,readonly=false) {
  const locate=vi.fn(),post=vi.fn()
  render(<FeePanel view={view} post={post} locate={locate} capture={{current:null}} memory={{}} reviewed={false}
    grants={readonly?registrationGrants([]):grants} busy={false} blocked={false} check={vi.fn()}/>)
  return {locate,post}
}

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
  fireEvent.click(within(personal.closest('details')!).getByText(/T-0001 · O-0001/))
  fireEvent.click(await screen.findByRole('button',{name:'平台實退 · T-0001'}))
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
  expect(screen.getByText(/沖銷會更正整筆交易/)).toHaveTextContent('2,000')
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
  click('退回此人團費')
  expect(screen.getByLabelText('原交易')).toHaveValue('T-0002')
  expect(screen.getByLabelText('原交易')).toBeDisabled()
  fill('收退方式','cash')
  click(/帶入可退餘額/)
  click('確認登記')
  expect(post).toHaveBeenCalledWith({action:'withdraw',original:'T-0002',ref:'T-0005',date:expect.any(String),code:first,method:'cash',amount:375})
})

it('only links an exact participant code and keeps name-free finance navigation read-only without grants',async()=>{
  const {view}=fixture()
  view.blockers=[first+' 尚未核對',first+'0 尚未核對','資格未確認']
  const {locate}=panel(view,true)
  click(/回總覽核對/)
  expect(locate).toHaveBeenCalledWith(first)
  fireEvent.click(screen.getByText(/^歷次登記/))
  fireEvent.click(await screen.findByText(/T-0001 · O-0001/))
  expect(screen.queryByRole('button',{name:/平台實退|補登另一筆實扣款|沖銷錯帳/})).toBeNull()
})
it('navigates outstanding notifications and balances without implicitly posting or closing',()=>{
  const {view}=fixture()
  view.status='published'
  view.rows[0].notified=true
  const {post}=panel(view)
  click(/查看待通知/)
  expect(screen.queryByRole('button',{name:new RegExp(first)})).toBeNull()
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

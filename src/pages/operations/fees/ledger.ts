import type { Client, registrationGrants } from '../registration-finance'
import type { WindowProps } from '../RegistrationWindows'
import { ticketHistory } from './ticketHistory'
import { registrationId } from '../registration-receipts'

export type FeeGrants = ReturnType<typeof registrationGrants>
export type Binding = {authorityId:string; assignmentId?:string}
export type Scope = Partial<Binding> & {eventId:string; eventVersion:string; title:string; expiresAt:string}
export const modes = {office:'代訂', independent:'自行購票', cancelled:'已取消', pending:'待釐清', payer:'代墊人'}
export const bookingLabels = {none:'待訂票', assigned:'訂票中', issued:'已出票'}
export const legs = {both:'全程', out:'去程', back:'回程'}
export const actions = {
  fee:'設定團費', payer:'新增代墊人', buy:'登記購票', change:'改票加價', return:'平台實退',
  deposit:'預收款已登記', withdraw:'預收款已退回', void:'沖銷錯帳', publish:'發布站內通知',
  remind:'提醒未確認者', notify:'確認人工通知', read:'本人已查看', collect:'補款已收', refund:'退款已付',
  reopen:'重新開帳', close:'確認結案',
}
export const totalsLabels = {
  people:'總人數（含代墊人）', office:'代訂成行人數', orders:'訂單數', charges:'扣款筆數（含改票）', refunds:'平台退款筆數',
  gross:'平台扣款總額', returned:'平台實退總額', fees:'應收團費', other:'其他費合計', received:'團費實收淨額',
}
export const totalKeys = Object.keys(totalsLabels) as (keyof typeof totalsLabels)[]
export type Totals = Record<keyof typeof totalsLabels, number>
export type Action = keyof typeof actions
// Completed ledger entries retain their historical wording.
export function entryLabel(action:Action) {
  if(action==='deposit')return '登記預收款'
  if(action==='withdraw')return '退回指定預收款'
  return action==='collect'?'登記收款':action==='refund'?'登記退款':actions[action]
}
// The unified desk registers the purchase. The ledger still shows historical
// adjustments and supports corrections, deposits and final balance payments.
export const cashPosting=(action:Action)=>['withdraw','collect','refund','deposit'].includes(action)
export const duplicateReference='交易碼已使用，請核對原始憑證，勿重複登記。'
export const ticketPosting=(action:Action)=>action==='buy'||action==='change'||action==='return'
export type Line = {code:string; leg:keyof typeof legs; amount:number}
export type Command = {
  action:Action; code?:string; amount?:number; other?:number; payer?:string; ref?:string
  original?:string; order?:string; date?:string; lines?:Line[]; method?:'cash'|'transfer'
  reason?:'mistake'|'duplicate'|'correction'; confirmed?:true; totals?:Totals
}
export type Row = {
  code:string; mode:keyof typeof modes; booking:keyof typeof bookingLabels; self:boolean
  excludedLegs?:keyof typeof legs
  ticketProgress?:import('../ticket-progress').TicketProgress
  fee:number|null; other:number; received:number; share:number; personal:number
  advanced:number; collected:number; refunded:number; balance:number; notified:boolean
}
export function bookingMode(row:Row) {
  if(row.mode!=='office'||!row.excludedLegs)return modes[row.mode]
  return {both:'自行安排',out:'代訂回程',back:'代訂去程'}[row.excludedLegs]
}
export type MailRow = {
  code:string; state:'ready'|'queued'|'accepted'|'failed'|'blocked'
  canRemind:boolean; lastAt?:string; nextAt?:string
}
export type Mail = {
  enabled:boolean; rows:MailRow[]
  reminders:{operationId:string;count:number;queuedAt:string}[]
}
export type VoidBalances = Record<string,number> | null
export type PreviewVoid = (ref:string,signal:AbortSignal)=>Promise<VoidBalances>
export type View = {
  voidPreview?:{ref:string;balances:VoidBalances}
  mail?:Mail
  status:'draft'|'published'|'closed'|'stale'; publication?:string; publishedAt?:string
  rows:Row[]; totals:Totals; blockers:string[]; entries:Command[]
  version:string; expiresAt:string; operationIds:string[]; canExport?:boolean; memberOnly?:boolean
}

// Legacy events are readable in the audit history only.
const historical=(action:Action)=>['read','notify','publish','remind'].includes(action)

export function mayWrite(action:Action, grants:FeeGrants) {
  if (!grants.finance || historical(action)) return false
  if (['withdraw','return','refund','void'].includes(action)) return grants.refund
  return grants.collect
}

export const active = (deadline:string) => typeof deadline==='string' && Date.parse(deadline)>Date.now()
const positive = (n:unknown) => Number.isSafeInteger(n) && Number(n)>=0
const code = (value:string) => typeof value==='string' && /^(?:[A-F0-9]{8}-(?:0[1-9]|[1-9][0-9]|100)|P-[0-9]{4,8})$/.test(value)
function validRow(row:Row) {
  return row && code(row.code) && Object.hasOwn(modes,row.mode) && Object.hasOwn(bookingLabels,row.booking) &&
    (row.excludedLegs===undefined || Object.hasOwn(legs,row.excludedLegs)) &&
    typeof row.self==='boolean' && typeof row.notified==='boolean' && (row.fee===null || positive(row.fee)) &&
    [row.other,row.received,row.share,row.personal,row.advanced,row.collected,row.refunded].every(positive) &&
    Number.isSafeInteger(row.balance)
}
function validEntry(item:Command) {
  return item && item.action!=='remind' && Object.hasOwn(actions,item.action) &&
    (item.amount===undefined || positive(item.amount)) && (item.other===undefined || positive(item.other)) &&
    (item.code===undefined || item.code==='all' || code(item.code)) &&
    (item.payer===undefined || item.payer==='office' || code(item.payer)) &&
    (item.order===undefined || /^O-\d{4,8}$/.test(item.order)) &&
    [item.ref,item.original].every(v=>v===undefined || /^T-\d{4,8}$/.test(v)) &&
    (item.date===undefined || /^\d{4}-\d{2}-\d{2}$/.test(item.date)) &&
    (item.method===undefined || item.method==='cash' || item.method==='transfer') &&
    (item.reason===undefined || ['mistake','duplicate','correction'].includes(item.reason)) &&
    (item.lines==null || Array.isArray(item.lines) && item.lines.every(l=>code(l.code) && Object.hasOwn(legs,l.leg) && positive(l.amount))) &&
    (item.totals==null || totalKeys.every(k=>positive(item.totals?.[k])))
}
function validMail(mail:Mail, rows:Row[], published:boolean) {
  const pending=new Set(rows.filter(row=>published && row.self && !row.notified).map(row=>row.code))
  const date=(value:unknown)=>typeof value==='string' && Number.isFinite(Date.parse(value))
  const seen=new Set<string>()
  return mail && typeof mail.enabled==='boolean' && Array.isArray(mail.rows) &&
    mail.rows.every(row=>row && pending.delete(row.code) &&
      ['ready','queued','accepted','failed','blocked'].includes(row.state) && typeof row.canRemind==='boolean' &&
      (!row.canRemind || mail.enabled && row.state!=='queued' && !row.nextAt) &&
      (row.lastAt===undefined || date(row.lastAt)) && (row.nextAt===undefined || date(row.nextAt))) &&
    !pending.size && Array.isArray(mail.reminders) && mail.reminders.every(r=>
      registrationId(r?.operationId) && positive(r.count) && date(r.queuedAt) && !seen.has(r.operationId) && seen.add(r.operationId))
}
function checkedView(raw:unknown, scope:Scope):View {
  const value = raw as View
  const array = <T,>(items:T[])=>items===null?[]:items
  const rows=array(value.rows), entries=array(value.entries), blockers=array(value.blockers), operationIds=array(value.operationIds)
  if (!registrationId(value.version) || !active(value.expiresAt) ||
      Date.parse(value.expiresAt)!==Date.parse(scope.expiresAt) ||
      !['draft','published','closed','stale'].includes(value.status) ||
      (value.publication!==undefined && !registrationId(value.publication)) ||
      (value.memberOnly!==undefined && typeof value.memberOnly!=='boolean') ||
      (value.publishedAt!==undefined && !Number.isFinite(Date.parse(value.publishedAt))) ||
      !Array.isArray(rows) || !rows.every(validRow) || new Set(rows.map(row=>row.code)).size!==rows.length ||
      (value.mail!==undefined && !validMail(value.mail,rows,value.status==='published')) ||
      !Array.isArray(entries) || !entries.every(validEntry) ||
      !Array.isArray(operationIds) || !operationIds.every(registrationId) ||
      new Set(operationIds).size!==entries.length || operationIds.length!==entries.length ||
      !Array.isArray(blockers) || !blockers.every(b=>typeof b==='string' && !!b.trim()) ||
      !totalKeys.every(key=>positive(value.totals?.[key]))) throw Error('Invalid annual fee statement')
  // A missing passenger or original receipt must not be mistaken for an unpaid ticket.
  ticketHistory(entries)
  return {...value,rows,entries,operationIds,blockers}
}

// The installed SDK forwards JSON and owns auth, aborts, transport and error handling.
// Its generated declarations only describe the older, single-person fee branch.
// Keep that compatibility boundary here and check the new response before rendering.
const annual = {annualSettlement:true} as const
export async function readScopes(api:WindowProps['api'], signal:AbortSignal, office=false):Promise<Scope[]> {
  const request = api.query as unknown as (body:typeof annual & {office?:true}, signal:AbortSignal)=>Promise<{items:Scope[]|null}>
  const {items} = await request(office ? {...annual,office:true} : annual, signal)
  signal.throwIfAborted()
  if (items===null) return []
  if (!Array.isArray(items) || !items.every(s=>registrationId(s?.eventId) && registrationId(s.eventVersion) &&
    typeof s.title==='string' && s.title.trim() && active(s.expiresAt) &&
    (office ? registrationId(s.authorityId) && (s.assignmentId===undefined || registrationId(s.assignmentId))
      : s.authorityId===undefined && s.assignmentId===undefined)) ||
    new Set(items.map(s=>s.eventId)).size!==items.length) throw Error('Invalid annual fee scopes')
  return items
}

function sameReceipt(entry:Command, sent:Command) {
  if (!entry) return false
  const {lines,totals,...fields}=sent
  if (Object.entries(fields).some(([key,value])=>entry[key as keyof Command]!==value)) return false
  if (totals && !totalKeys.every(key=>totals[key]===entry.totals?.[key])) return false
  return !lines || entry.lines?.length===lines.length && lines.every(({code,leg,amount},i)=>{
    const part=entry.lines![i]
    return part.code===code && part.leg===leg && part.amount===amount
  })
}

type Write = {command:Command; operationId:string; version:string}
type FeeRequest = (eventId:string, body: typeof annual & {eventVersion:string} & Partial<Write> & {previewVoid?:string}, signal:AbortSignal)=>Promise<unknown>
type OfficeRequest = (body:typeof annual & {office:true;eventId:string;eventVersion:string} & Binding & Partial<Write> & {previewVoid?:string}, signal:AbortSignal)=>Promise<unknown>

export function sameAccess(a:Pick<Scope,'eventId'|'eventVersion'|'authorityId'|'assignmentId'>, b:Scope) {
  return a.eventId===b.eventId && a.eventVersion===b.eventVersion &&
    a.authorityId===b.authorityId && a.assignmentId===b.assignmentId
}

export async function ledger(client:Client, scope:Scope, signal:AbortSignal, write?:Write, office?:WindowProps['api'], previewVoid?:string) {
  if(write&&previewVoid) throw Error('Invalid ledger request')
  const requestBody=previewVoid?{previewVoid}:write
  const action=write?.command.action
  if(action&&historical(action)) throw Error('Unsupported annual fee action')
  const request = (!action ? client.queryRegistrationFees :
    ['deposit','collect'].includes(action) ? client.collectRegistrationFees :
    ['withdraw','return','refund','void'].includes(action) ? client.reverseRegistrationFees :
      client.assessRegistrationFees) as unknown as FeeRequest
  let result:unknown
  if (office) {
    const {eventId,eventVersion,authorityId,assignmentId}=scope
    if (!registrationId(authorityId) || (assignmentId!==undefined && !registrationId(assignmentId))) throw Error()
    const send=(write ? office.decide : office.query) as unknown as OfficeRequest
    result=await send({...annual,office:true,eventId,eventVersion,authorityId,...(assignmentId?{assignmentId}:{}),...requestBody},signal)
  } else {
    if (scope.authorityId!==undefined || scope.assignmentId!==undefined) throw Error()
    result=await request(scope.eventId, {...annual,eventVersion:scope.eventVersion,...requestBody},signal)
  }
  signal.throwIfAborted()
  const view=checkedView(result,scope)
  if (write) {
    const entry=view.entries[view.operationIds.indexOf(write.operationId)]
    if (write.version===view.version || !sameReceipt(entry,write.command))
      throw Error('Unverified annual fee receipt')
  }
  return view
}

export function voidPreview(client:Client,scope:Scope,version:string,office?:WindowProps['api']):PreviewVoid {
  return async (ref,signal)=>{
    const view=await ledger(client,scope,signal,undefined,office,ref)
    const result=view.voidPreview
    if (view.status!=='draft'||view.version!==version||!result||result.ref!==ref) throw Error('Stale reversal preview')
    const balances=result.balances
    if (balances!==null && (!balances||typeof balances!=='object'||Array.isArray(balances)||
      Object.keys(balances).length!==view.rows.length||view.rows.some(row=>!Number.isSafeInteger(balances[row.code]))))
      throw Error('Invalid reversal preview')
    return balances
  }
}

import { legs, type Action, type Command, type Line, type View } from './ledger'
import { ticketHistory } from './ticketHistory'

export function nextCode(entries: Command[], prefix: 'O' | 'T') {
  const used = new Set(entries.map(e=>prefix==='O' ? e.order : e.ref))
  for (let n=1; n<=used.size+1; n++) {
    const value=prefix+'-'+String(n).padStart(4,'0')
    if (!used.has(value)) return value
  }
  return ''
}

export const overlaps=(a:Line,b:Line)=>a.code===b.code && (a.leg===b.leg || a.leg==='both' || b.leg==='both')

// A round-trip entitlement also permits two separately purchased directions.
export const allowsLeg=(allowed:Line['leg'],leg:Line['leg'])=>allowed==='both'||allowed===leg

export function validSelection(lines:Line[], eligible:Line[], buy:boolean) {
  return lines.length<=100 && lines.every((line,index)=>
    Object.hasOwn(legs,line.leg) && eligible.some(p=>p.code===line.code && (buy ? allowsLeg(p.leg,line.leg) : p.leg===line.leg)) &&
    !lines.slice(0,index).some(p=>overlaps(p,line)))
}

export function splitLines(lines:Line[],amount:number) {
  return lines.map((line,i)=>({...line,amount:Math.floor(amount/lines.length)+(i<amount%lines.length?1:0)}))
}

// Full refunds still count as prior purchases. Only an explicit void reverses a posting.
// A different payer can pay a second instalment on the same order or passenger leg.
export type Receipts=ReturnType<typeof ticketHistory>['receipts']

export function readReceipts(view:View) {
  try { return ticketHistory(view.entries).receipts }
  catch { return undefined }
}

export function checkAgainst(receipts: Receipts, action:Action, order:string, original:string, lines:Line[]) {
  const linkedOrder=original ? receipts.find(e=>e.ref===original)?.order : undefined
  return receipts.filter(e=>e.action===action && !e.voided &&
    (action==='buy' || e.original===original || e.order===linkedOrder) &&
    (action==='buy' && !!order && e.order===order ||
      e.lines.some(previous=>lines.some(line=>overlaps(previous,line)))))
}

export function transactionHistory(view:View, receipts:Receipts) {
  const entries=new Map(view.entries.filter(e=>e.ref).map(e=>[e.ref!,e]))
  const tickets=new Map(receipts.map(e=>[e.ref,e]))
  const voided=new Set(view.entries.filter(e=>e.action==='void').map(e=>e.original))
  return view.entries.map((item,i)=>{
    const target=item.action==='void' && item.original ? entries.get(item.original) : item
    const ticket=target?.ref ? tickets.get(target.ref) : undefined
    const order=ticket?.order??target?.order, payer=ticket?.payer??target?.payer
    const related=[item.ref,item.original,target?.original,order,payer,target?.code,...(target?.lines??[]).map(l=>l.code)]
    return {item,target,id:view.operationIds[i],related,voided:!!item.ref && voided.has(item.ref),order,payer}
  }).reverse()
}

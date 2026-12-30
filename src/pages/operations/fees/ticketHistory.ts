import type { Command, Line, Row } from './ledger'

type TicketEntry = {
  action:'buy'|'change'|'return'
  ref:string; original?:string; order:string; amount:number; payer:string; date:string
  lines:Line[]; voided:boolean
}
export type TicketTotal = { amount:number; paid:Map<string,number>; entries:TicketEntry[] }

export function bookable(row:Row) {
  if(row.excludedLegs==='both')return false
  return row.mode==='office' && row.booking!=='none' || row.mode==='cancelled' ||
    row.mode==='independent' && row.booking==='issued'
}

// Booking status, the office's group allocation and the amount paid for this
// passenger are three different facts. Resolve each return against its own
// charge, including a change paid by another payer. Keep even voided receipts.
export function ticketHistory(commands:Command[]) {
  const voided=new Set(commands.filter(c=>c.action==='void').map(c=>c.original))
  const receipts=new Map<string,TicketEntry>()
  const totals=new Map<string,TicketTotal>()
  const remaining=new Map<string,number>()
  const invalid=()=>new Error('無法核對票款明細，請查原帳。')
  for (const c of commands) {
    const {action,ref,original,amount,date,lines}=c
    if (action!=='buy' && action!=='change' && action!=='return') continue
    const parent=original?receipts.get(original):undefined
    const payer=action==='return'?parent?.payer:c.payer
    const order=action==='buy'?c.order:parent?.order
    if (!ref || receipts.has(ref) || !payer || !order || !date || !amount || !lines?.length ||
        lines.length>100 || lines.some(l=>l.amount<=0) ||
        lines.reduce((sum,l)=>sum+l.amount,0)!==amount ||
        action==='change' && parent?.action!=='buy' || parent?.action==='return' ||
        parent?.voided && !voided.has(ref)) throw invalid()
    const entry:TicketEntry={action,ref,original,order,payer,amount,date,lines,voided:voided.has(ref)}
    receipts.set(ref,entry)
    const seen=new Set<string>()
    for (const line of lines) {
      const key=line.code+'/'+line.leg
      if (seen.has(key) || parent && !remaining.has(parent.ref+key)) throw invalid()
      seen.add(key)
      if (action!=='return') remaining.set(ref+key,line.amount)
      else if (!entry.voided) {
        const rest=remaining.get(original+key)!-line.amount
        if (rest<0) throw invalid()
        remaining.set(original+key,rest)
      }
      const total:TicketTotal=totals.get(line.code)??{amount:0,paid:new Map(),entries:[]}
      if (!entry.voided) {
        const delta=action==='return'?-line.amount:line.amount
        total.amount+=delta
        total.paid.set(payer,(total.paid.get(payer)??0)+delta)
      }
      if (total.entries.at(-1)!==entry) total.entries.push(entry)
      totals.set(line.code,total)
    }
  }
  return {receipts:[...receipts.values()].reverse(),totals}
}

import { useState } from 'react'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { actions, legs } from './ledger'
import { money } from './statement'
import type { TicketTotal } from './ticketHistory'

export function PassengerTicketHistory({code,total,person}:{code:string;total:TicketTotal;person:(code:string)=>string}) {
  const tr=useStaffCopy()
  const [open,setOpen]=useState(false)
  return <details className="fee-passenger-history" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{tr('此人票款核對')} · {tr('票款淨額')} {money(total.amount)}</summary>
    {open&&<>
      <p>{tr('僅列此人的航段金額。平台實退不代表已退款給會員，票款淨額也不是應退補金額。')}</p>
      {total.entries.map(entry=><div key={entry.ref}>
        <strong>{entry.date} · {tr(actions[entry.action])} · {entry.ref}{entry.voided?' · '+tr('已沖銷'):''}</strong>
        <p>{tr('訂單編號')} {entry.order}{entry.original&&` · ${tr('原交易')} ${entry.original}`}</p>
        <p>{tr('付款人')} · {entry.payer==='office'?tr('辦公室'):person(entry.payer)}</p>
        {entry.lines.filter(line=>line.code===code).map(line=><p key={line.leg}>{tr(legs[line.leg])} · {entry.action==='return'?'−':''}{money(line.amount)}</p>)}
      </div>)}
    </>}
  </details>
}

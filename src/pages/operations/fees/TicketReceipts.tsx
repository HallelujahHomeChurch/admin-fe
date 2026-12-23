import { OperationsSearch } from '../OperationsSearch'
import { useMemo, useState } from 'react'
import { Button, Drawer } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { ticketPosting, actions, legs, type View } from './ledger'
import type { Editor } from './FeeForm'
import { money, originals } from './statement'
import { bookable, type ticketHistory } from './ticketHistory'

type Props={
  history:ReturnType<typeof ticketHistory>; view:View; person:(code:string)=>string
  allowTicketPosting:boolean; focus:string; close:()=>void; edit?:(request:Editor)=>void
}

export function TicketReceipts({history,view,focus,close,person,edit,allowTicketPosting}:Props) {
  const tr=useStaffCopy()
  const [search,find]=useState(focus)
  const key=search.trim().toLowerCase()
  const focused=focus && search===focus ? focus : undefined
  const matches=focused ? history.totals.get(focused)?.entries.slice().reverse()??[] : history.receipts.filter(r=>!key||[r.ref,r.original,r.order,person(r.payer),...r.lines.map(l=>person(l.code))]
    .some(value=>value?.toLowerCase().includes(key)))
  const available=useMemo(()=>{
    const refs=(action:'change'|'return'|'void')=>new Set(originals(view.entries,action)
      .filter(c=>action==='void' || !focused || c.lines?.some(l=>l.code===focused)).map(c=>c.ref))
    return {change:refs('change'),return:refs('return'),void:refs('void'),
      buy:new Set(view.rows.filter(bookable).map(r=>r.code))}
  },[view,focused])
  return <Drawer isOpen fullScreenOnMobile placement="right" title={tr('歷次票款')} closeLabel={tr('關閉')}
    onOpenChange={open=>{if(!open)close()}}>
    <div className="ticket-receipts sentry-block" data-sentry-block="">
      {focused&&<strong>{tr('乘客')} · {person(focused)}</strong>}
      <OperationsSearch label={tr('查詢票款')} placeholder={tr('姓名、代號、訂單碼或交易碼')} value={search} onChange={find}/>
      {key&&<Button variant="ghost" onPress={()=>find('')}>{tr('查看全部票款')}</Button>}
      {!matches.length&&<p role="status">{tr('查無符合的票款。')}</p>}
      {matches.map(r=>{
        const passengers=[...new Set(r.lines.map(l=>l.code))]
        return <section key={r.ref}>
          <strong>{tr(actions[r.action])} · {money(r.amount)} {tr('元')}{r.voided&&' · '+tr('已沖銷')}</strong>
          <small>{r.date} · {r.order} · {r.ref}</small>
          {r.original&&<small>{tr('原交易')} · {r.original}</small>}
          <p>{tr(r.action==='return'?'原付款人':'付款人')} · {person(r.payer)}</p>
          {r.lines.map(l=><div key={l.code+l.leg}>{person(l.code)} · {tr(legs[l.leg])} · {money(l.amount)}</div>)}
          {edit&&!r.voided&&<div className="ticket-tools">
            {allowTicketPosting&&r.action==='buy'&&passengers.every(code=>available.buy.has(code))&&
              <Button variant="secondary" size="sm" onPress={()=>edit({action:'buy',order:r.order,passengers,segments:r.lines})}>{tr('補登另一筆實扣款')}</Button>}
            {(['change','return','void'] as const).map(action=>(allowTicketPosting||!ticketPosting(action))&&available[action].has(r.ref)&&
              <Button variant={action==='void'?'ghost':'secondary'} size="sm" key={action} onPress={()=>edit({action,original:r.ref,code:action==='void'?undefined:focused})}>{tr(actions[action])}</Button>)}
          </div>}
        </section>
      })}
    </div>
  </Drawer>
}

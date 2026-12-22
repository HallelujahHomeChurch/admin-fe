import { useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'
import { legs } from './fees/ledger'
import type { Passenger } from './ticket-tools'
import type { Purchase } from './TicketPurchase'

export function TicketReport({rows,purchases,download,back}:{
  rows:Passenger[];purchases:Purchase[];download:(worksheet?:boolean)=>void;back:()=>void
}){
  const tr=useStaffCopy()
  const [ready,prepare]=useState(false)
  const [worksheet,confirmWorksheet]=useState(false)
  const people=new Map(rows.map(r=>[r.code,r.name]))
  const lines=purchases.flatMap(p=>p.lines.map(l=>({p,l})))
  const total=lines.reduce((sum,{l})=>sum+l.amount,0)
  const money=(n:number)=>n.toLocaleString('zh-TW')
  const headers=['乘客','購票日期','航段','訂單編號','航空公司訂位代號（PNR）','電子機票編號','金額']
  return <section className="ticket-report">
    <div className="ticket-report-head">
      <div><h3>{tr('全場票務對帳')}</h3>
        <small>{tr('{0} 筆交易 · {1} 人',purchases.length,new Set(lines.map(({l})=>l.code)).size)}</small>
      </div>
      <strong>{tr('合計')} NT$ {money(total)}</strong>
    </div>
    {lines.length?<table aria-label={tr('全場票務對帳')}>
      <thead><tr>{headers.map(h=><th data-sort-excluded="detail" scope="col" key={h}>{tr(h)}</th>)}</tr></thead>
      <tbody>{lines.map(({p,l},i)=><tr key={p.ref+'-'+i}>
        <th data-sort-excluded="detail" scope="row"><details><summary>{people.get(l.code)||l.code}</summary>
          <small>{l.code}<br/>{p.ref} · {p.order}<br/>{tr('付款人')} {p.payer==='office'?tr('辦公室'):people.get(p.payer)||p.payer}</small>
        </details></th>
        {[p.purchaseDate||p.date,tr(legs[l.leg]),p.platformOrder,l.bookingCode||p.bookingCode,l.ticketNumber,money(l.amount)].map((value,j)=>
          <td key={headers[j+1]} data-label={tr(headers[j+1])}>{value||'—'}</td>)}
      </tr>)}</tbody>
    </table>:<p>{tr('尚無購票紀錄')}</p>}
    {worksheet&&<p role="status">{tr('工作表含全場 {0} 位票務乘客及最新票務備註，包含未購票者，不套用篩選。',rows.length)}</p>}
    <div className="ticket-footer">
      {rows.length>0&&(worksheet?<Button onPress={()=>download(true)}>{tr('確認下載機票工作表')}</Button>:
        <Button variant="secondary" onPress={()=>{prepare(false);confirmWorksheet(true)}}>{tr('匯出機票工作表')}</Button>)}
      <Button variant="secondary" onPress={back}>{tr('返回清單')}</Button>
      {lines.length>0&&(ready?<Button onPress={()=>download()}>{tr('確認下載本次結果')}</Button>:
        <Button onPress={()=>{confirmWorksheet(false);prepare(true)}}>{tr('匯出 Excel')}</Button>)}
    </div>
  </section>
}

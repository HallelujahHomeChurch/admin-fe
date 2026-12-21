import { today } from './fees/statement'
import { overlaps, splitLines } from './fees/transactions'
import { useState } from 'react'
import { legs, type Line } from './fees/ledger'
import { useStaffCopy } from '../../preferences/staff-copy'

export type Purchase={
  ref:string;order:string;payer:string;date:string;amount:number;purchaseDate?:string
  platformOrder?:string;bookingCode?:string;revision?:string;confirmDuplicate?:boolean;reviewedRevisions?:string[]
  lines:(Line&{bookingCode?:string;ticketNumber?:string})[]
}

export function TicketPurchase({codes,existing,save,nextOrder,nextRef,names,history=[],manager=false}:{manager?:boolean;history?:Purchase[];codes:string[];nextOrder?:string;nextRef?:string;names:Map<string,string>;existing?:Purchase;save:(p:Purchase)=>void}){
  const tr=useStaffCopy()
  const [payer,setPayer]=useState('office')
  const [date,change]=useState(existing?.date??today())
  const [purchaseDate,setPurchase]=useState(existing?.purchaseDate)
  const [total,setTotal]=useState(existing?.amount??0)
  const [amounts,adjust]=useState<string[]>()
  const divided=splitLines(codes.map(code=>({code,amount:0,leg:'both'})),total)
  const [segments,choose]=useState<Line[]>(divided)
  const matches=existing?[]:history.filter(p=>p.lines.some(old=>segments.some(l=>overlaps(old,l))))
  const [error,fail]=useState(false)
  const parts=existing?.lines??codes.map(code=>({code} as Partial<Purchase['lines'][number]>))
  return <form className="ticket-purchase" autoComplete="off" onSubmit={e=>{
    e.preventDefault()
    const data=new FormData(e.currentTarget)
    const field=(key:string)=>String(data.get(key)??'').trim()
    const lines=parts.map(({code},i)=>({code:code!,leg:field('leg'+i) as Line['leg'],amount:Number(field('amount'+i)),
      bookingCode:field('booking'+i),ticketNumber:field('ticket'+i)}))
    const amount=Number(field('amount'))
    if(lines.reduce((s,l)=>s+l.amount,0)!==amount){fail(true);return}
    save({amount,lines,date,purchaseDate:purchaseDate??date,ref:field('ref'),order:field('order'),payer:existing?.payer??(manager||payer==='external'?field('payer'):payer),
      platformOrder:field('platformOrder'),bookingCode:field('bookingCode'),revision:existing?.revision,confirmDuplicate:data.has('confirmDuplicate'),
      reviewedRevisions:matches.length?matches.map(p=>p.revision!):undefined})
  }}>
    <p>{tr('僅記錄已發生的交易，不會向平台下單。請先核對舊單，已有交易請更新票號，勿重複記帳。')}</p>
    <div className="annual-query">
      <label>{tr('交易編號')}<input required readOnly={!!existing} name="ref" pattern="T-[0-9]{4,8}" placeholder="T-0001" defaultValue={existing?.ref??nextRef}/></label>
      <label>{tr('內部訂單')}<input required readOnly={!!existing} name="order" pattern="O-[0-9]{4,8}" placeholder="O-0001" defaultValue={existing?.order??nextOrder}/></label>
      {manager||existing?<>
      <label>{tr('付款人代號')}<input required readOnly={!!existing} name="payer" list="payer-options" defaultValue={existing?.payer??'office'}/></label>
      {manager&&<datalist id="payer-options"><option value="office">{tr('辦公室')}</option>
        {Array.from(names,([code,name])=><option key={code} value={code}>{name}</option>)}
      </datalist>}
      </>:<>
        <label>{tr('付款人')}<select value={payer} onChange={e=>setPayer(e.target.value)}>
          <option value="office">{tr('辦公室')}</option>
          {codes.map(code=><option key={code} value={code}>{names.get(code)} · {code}</option>)}
          <option value="external">{tr('既有代墊人')}</option>
        </select></label>
        {payer==='external'&&<label>{tr('代墊人代號')}<input name="payer" required pattern="P-[0-9]{4,8}" placeholder="P-0001"/></label>}
      </>}
      {manager&&<small>{tr('office 為辦公室。代墊請選報名編號或輸入既有代墊人代號。')}</small>}
      <label>{tr('實扣總額')}<input required readOnly={!!existing} name="amount" type="number" min="1" defaultValue={existing?.amount} onChange={e=>setTotal(Number(e.target.value))}/></label>
      <label>{tr('交易日')}<input required readOnly={!!existing} type="date" max={today()} value={date} onChange={e=>change(e.target.value)}/></label>
      <label>{tr('購票日')}<input required type="date" max={today()} value={purchaseDate??date} onChange={e=>setPurchase(e.target.value)}/></label>
      <label>{tr('平台訂單編號')}<input name="platformOrder" defaultValue={existing?.platformOrder}/></label>
      <label>{tr('共用訂位代號')}<input name="bookingCode" defaultValue={existing?.bookingCode}/></label>
    </div>
    {!existing&&<button className="annual-action" type="button" onClick={()=>adjust(undefined)}>{tr('平分本筆')}</button>}
    {parts.map((part,i)=><div className="annual-query" key={i}>
      <strong>{names.get(part.code!)} · {part.code}</strong>
      <label>{tr('航段')}<select name={'leg'+i} defaultValue={part.leg} onChange={e=>choose(segments.map((l,index)=>index===i?{...l,leg:e.target.value as Line['leg']}:l))}>
        {Object.entries(legs).filter(([leg])=>!existing||leg===part.leg).map(([leg,name])=><option key={leg} value={leg}>{tr(name)}</option>)}
      </select></label>
      <label>{tr('分攤金額')}<input type="number" name={'amount'+i} required min="1" readOnly={!!existing} value={part.amount??amounts?.[i]??(total?divided[i].amount:'')} onChange={e=>{
        const values=amounts?.slice()??divided.map(l=>String(l.amount))
        values[i]=e.target.value;adjust(values)
      }}/></label>
      <label>{tr('個別訂位代號')}<input name={'booking'+i} defaultValue={part.bookingCode}/></label>
      <label>{tr('電子機票票號')}<input name={'ticket'+i} defaultValue={part.ticketNumber}/></label>
    </div>)}
    {error&&<p role="alert">{tr('分攤金額合計須等於實扣總額。')}</p>}
    {matches.length>0&&<div key={segments.map(l=>l.leg).join('-')}>
      {matches.map(p=><p key={p.ref}>{tr('航段重疊')} · {p.ref} · {p.order} · {p.date} · {p.payer} · {p.amount}
        {p.lines.map((l,i)=><span key={i}><br/>{l.code} · {tr(legs[l.leg])} · {l.amount}</span>)}</p>)}
      <label><input type="checkbox" required name="confirmDuplicate"/>{tr('同一航段另有扣款，已核實為不同交易')}</label></div>}
    <button className="annual-action" type="submit">{tr(existing?'儲存變更':'確認登記實扣')}</button>
  </form>
}

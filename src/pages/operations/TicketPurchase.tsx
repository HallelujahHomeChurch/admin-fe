import type { DraftFields } from './ticket-draft'
import { Button } from '@hallelujahhomechurch/ui'
import { today } from './fees/statement'
import { overlaps, splitLines } from './fees/transactions'
import { useEffect, useRef, useState, type Ref } from 'react'
import { legs, type Line } from './fees/ledger'
import { useStaffCopy } from '../../preferences/staff-copy'

export type Purchase={
  ref:string;order:string;payer:string;date:string;amount:number;purchaseDate?:string
  platformOrder?:string;bookingCode?:string;revision?:string;confirmDuplicate?:boolean;reviewedRevisions?:string[]
  lines:(Line&{bookingCode?:string;ticketNumber?:string})[]
}

function draftValues(data:FormData){
  const values:Record<string,string>={}
  data.forEach((v,k)=>{if(typeof v==='string'&&k!=='confirmDuplicate')values[k]=v})
  return values
}

export function TicketPurchase({restore,stash,headingRef,cancel,codes,existing,save,nextOrder,nextRef,names,history=[],manager=false}:{restore?:DraftFields;stash?:(draft:DraftFields)=>void;headingRef?:Ref<HTMLHeadingElement>;cancel?:()=>void;manager?:boolean;history?:Purchase[];codes:string[];nextOrder?:string;nextRef?:string;names:Map<string,string>;existing?:Purchase;save:(p:Purchase,snapshot:DraftFields)=>void}){
  const tr=useStaffCopy()
  const form=useRef<HTMLFormElement>(null)
  const values=restore?.values
  const [payer,setPayer]=useState(restore?.payer??'office')
  const [date,change]=useState(restore?.date??existing?.date??today())
  const [purchaseDate,setPurchase]=useState(restore?.purchaseDate??existing?.purchaseDate)
  const [ownDate,separateDate]=useState(restore?.ownDate??false)
  const [total,setTotal]=useState(existing?.amount??Number(values?.amount||0))
  const [amounts,adjust]=useState<string[]|undefined>(restore?.amounts)
  const divided=splitLines(codes.map(code=>({code,amount:0,leg:'both'})),total)
  const [segments,choose]=useState<Line[]>(()=>divided.map((l,i)=>({...l,leg:(values?.['leg'+i] as Line['leg'])||l.leg})))
  const matches=existing?[]:history.filter(p=>p.lines.some(old=>segments.some(l=>overlaps(old,l))))
  const [error,fail]=useState(false)
  const parts=existing?.lines??codes.map(code=>({code} as Partial<Purchase['lines'][number]>))
  useEffect(()=>{
    function pause(){
      const el=form.current
      if(!document.hidden||!el||!stash||el.closest('fieldset:disabled'))return
      stash({values:draftValues(new FormData(el)),date,purchaseDate,ownDate,payer,amounts})
    }
    document.addEventListener('visibilitychange',pause,true)
    return ()=>document.removeEventListener('visibilitychange',pause,true)
  },[stash,date,purchaseDate,ownDate,payer,amounts])
  return <form ref={form} className="ticket-purchase"  autoComplete="off" onInvalid={e=>{
    const extra=(e.target as HTMLElement).closest('details')
    if(extra)extra.open=true
  }} onSubmit={e=>{
    e.preventDefault()
    const data=new FormData(e.currentTarget)
    const field=(key:string)=>String(data.get(key)??'').trim()
    const lines=parts.map(({code},i)=>({code:code!,leg:field('leg'+i) as Line['leg'],amount:Number(field('amount'+i)),
      bookingCode:field('booking'+i),ticketNumber:field('ticket'+i)}))
    const amount=Number(field('amount'))
    if(lines.reduce((s,l)=>s+l.amount,0)!==amount){fail(true);return}
    save({amount,lines,date,purchaseDate:purchaseDate??date,ref:field('ref'),order:field('order'),payer:existing?.payer??(manager||payer==='external'?field('payer'):payer),
      platformOrder:field('platformOrder'),bookingCode:field('bookingCode'),revision:existing?.revision,confirmDuplicate:data.has('confirmDuplicate'),
      reviewedRevisions:matches.length?matches.map(p=>p.revision!):undefined},
      {values:draftValues(data),date,purchaseDate,ownDate,payer,amounts})
  }}>
    <div className="ticket-heading">
      <h3 ref={headingRef} tabIndex={-1}>{tr(existing?'編輯紀錄':'登記購票')} · {parts.length===1?names.get(parts[0].code!):tr('已選 {0} 人',parts.length)}</h3>
    </div>
    <div className="annual-query">
      <label>{tr('實扣總額')}<input required readOnly={!!existing} name="amount" type="number" min="1" defaultValue={existing?.amount??values?.amount} onChange={e=>setTotal(Number(e.target.value))}/></label>
      <label>{tr('購票日')}<input required type="date" max={today()} value={purchaseDate??date} onChange={e=>{setPurchase(e.target.value);if(!existing&&!ownDate)change(e.target.value)}}/></label>
      <label>{tr('平台訂單編號')}<input name="platformOrder" defaultValue={values?.platformOrder??existing?.platformOrder}/></label>
      <label>{tr(parts.length===1?'訂位代號':'共用訂位代號')}<input name="bookingCode" defaultValue={values?.bookingCode??existing?.bookingCode}/></label>
      {manager||existing?<>
      <label>{tr('付款人代號')}<input required readOnly={!!existing} name="payer" list="payer-options" defaultValue={existing?.payer??values?.payer??'office'}/></label>
      {manager&&<datalist id="payer-options"><option value="office">{tr('辦公室')}</option>
        {Array.from(names,([code,name])=><option key={code} value={code}>{name}</option>)}
      </datalist>}
      </>:<>
        <label>{tr('付款人')}<select value={payer} onChange={e=>setPayer(e.target.value)}>
          <option value="office">{tr('辦公室')}</option>
          {codes.map(code=><option key={code} value={code}>{names.get(code)} · {code}</option>)}
          <option value="external">{tr('既有代墊人')}</option>
        </select></label>
        {payer==='external'&&<label>{tr('代墊人代號')}<input name="payer" defaultValue={values?.payer} required pattern="P-[0-9]{4,8}" placeholder="P-0001"/></label>}
      </>}
      {manager&&<small>{tr('office 為辦公室。代墊請選報名編號或輸入既有代墊人代號。')}</small>}
    </div>
    <details className="ticket-extra" open={!existing&&(!nextRef||!nextOrder)}>
      <summary>{tr('更多設定')} · {tr('交易日')} {date}</summary>
      <div className="annual-query">
      <label>{tr('交易日')}<input required readOnly={!!existing} type="date" max={today()} value={date} onChange={e=>{separateDate(true);change(e.target.value)}}/></label>
      <label>{tr('交易編號')}<input required readOnly={!!existing} name="ref" pattern="T-[0-9]{4,8}" placeholder="T-0001" defaultValue={existing?.ref??values?.ref??nextRef}/></label>
      <label>{tr('內部訂單')}<input required readOnly={!!existing} name="order" pattern="O-[0-9]{4,8}" placeholder="O-0001" defaultValue={existing?.order??values?.order??nextOrder}/></label>
      </div>
    </details>
    <div className="ticket-passengers">
      <strong>{tr('乘客與票號')}</strong>
      {!existing&&parts.length>1&&<Button variant="secondary" onPress={()=>adjust(undefined)}>{tr('平分本筆')}</Button>}
    </div>
    {parts.map((part,i)=><div className="annual-query" key={i}>
      <strong>{names.get(part.code!)} · {part.code}</strong>
      <label>{tr('航段')}<select name={'leg'+i} defaultValue={values?.['leg'+i]??part.leg} onChange={e=>choose(segments.map((l,index)=>index===i?{...l,leg:e.target.value as Line['leg']}:l))}>
        {Object.entries(legs).filter(([leg])=>!existing||leg===part.leg).map(([leg,name])=><option key={leg} value={leg}>{tr(name)}</option>)}
      </select></label>
      {parts.length===1?<input type="hidden" name={'amount'+i} value={total}/>:
      <label>{tr('分攤金額')}<input type="number" name={'amount'+i} required min="1" readOnly={!!existing} value={part.amount??amounts?.[i]??(total?divided[i].amount:'')} onChange={e=>{
        const values=amounts?.slice()??divided.map(l=>String(l.amount))
        values[i]=e.target.value;adjust(values)
      }}/></label>
      }
      {(parts.length>1||!!part.bookingCode)&&<label>{tr('個別訂位代號')}<input name={'booking'+i} defaultValue={values?.['booking'+i]??part.bookingCode}/></label>
      }
      <label>{tr('電子機票票號')}<input name={'ticket'+i} defaultValue={values?.['ticket'+i]??part.ticketNumber}/></label>
    </div>)}
    {error&&<p role="alert">{tr('分攤金額合計須等於實扣總額。')}</p>}
    {matches.length>0&&<div key={segments.map(l=>l.leg).join('-')}>
      {matches.map(p=><p key={p.ref}>{tr('航段重疊')} · {p.ref} · {p.order} · {p.date} · {p.payer} · {p.amount}
        {p.lines.map((l,i)=><span key={i}><br/>{l.code} · {tr(legs[l.leg])} · {l.amount}</span>)}</p>)}
      <label><input type="checkbox" required name="confirmDuplicate"/>{tr('同一航段另有扣款，已核實為不同交易')}</label></div>}
    <div className="ticket-footer">
      {cancel&&<Button variant="secondary" type="button" onPress={cancel}>{tr('返回核對')}</Button>}
      <Button type="submit">{tr(existing?'儲存變更':'登記並完成訂票')}</Button>
    </div>
  </form>
}

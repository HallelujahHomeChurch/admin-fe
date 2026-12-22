import { draftValues, platformName, type DraftFields } from './ticket-draft'
import { TicketPayment } from './TicketPayment'
import { Button, Checkbox, DatePicker, Field, Input, Select } from '@hallelujahhomechurch/ui'
import { today } from './fees/statement'
import { overlaps, splitLines } from './fees/transactions'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { legs, type Line } from './fees/ledger'
import { useStaffCopy } from '../../preferences/staff-copy'

const platforms=['Trip.com','航空公司官網／App','易遊網 ezTravel','易飛網 ezfly','雄獅旅遊','Expedia','Agoda','其他旅行社']
const uppercase=(e:React.ChangeEvent<HTMLInputElement>)=>{
  const el=e.currentTarget
  const cursor=el.selectionStart
  el.value=el.value.toUpperCase()
  el.setSelectionRange(cursor,cursor)
}

export type Purchase={
  ref:string;order:string;payer:string;date:string;amount:number;purchaseDate?:string
  platform?:string;platformOrder?:string;bookingCode?:string;revision?:string;confirmDuplicate?:boolean;reviewedRevisions?:string[]
  lines:(Line&{bookingCode?:string;ticketNumber?:string})[]
}

export function TicketPurchase({dirty,defaultLegs,pending,capture,payerPanel,mixed,restore,stash,headingRef,cancel,codes,existing,save,nextOrder,nextRef,names,history=[],manager=false}:{dirty?:{current:boolean};defaultLegs?:Record<string,'out'|'back'|undefined>;pending?:boolean;capture?:Ref<()=>void>;payerPanel?:(use:(code:string)=>void)=>React.ReactNode;mixed?:boolean;restore?:DraftFields;stash?:(draft:DraftFields)=>void;headingRef?:Ref<HTMLHeadingElement>;cancel?:()=>void;manager?:boolean;history?:Purchase[];codes:string[];nextOrder?:string;nextRef?:string;names:Map<string,string>;existing?:Purchase;save:(p:Purchase,snapshot:DraftFields)=>void}){
  const tr=useStaffCopy()
  const form=useRef<HTMLFormElement>(null)
  const values=restore?.values
  const single=codes.length===1
  const [mode,setMode]=useState(restore?.payer??(single?codes[0]:'passenger'))
  const [picked,pick]=useState(values?.payer??'')
  const payer=existing?.payer??(mode==='external'||mode==='passenger'?picked:mode)
  const initialPlatform=values?.platform??existing?.platform??''
  const [platform,setPlatform]=useState(!initialPlatform?'none':platforms.includes(initialPlatform)?initialPlatform:'custom')
  const dateLabels=(calendar:string)=>({calendar:tr(calendar),previous:tr('上個月'),next:tr('下個月')})
  const [date,change]=useState(restore?.date??existing?.date??today())
  const [purchaseDate,setPurchase]=useState(restore?.purchaseDate??existing?.purchaseDate)
  const [ownDate,separateDate]=useState(restore?.ownDate??false)
  const [total,setTotal]=useState(existing?.amount??Number(values?.amount||0))
  const [split,setSplit]=useState(restore?.split??[])
  type Part=Partial<Purchase['lines'][number]>&{code:string}
  const parts:Part[]=existing?.lines??codes.flatMap<Part>(code=>split.includes(code)?[{code,leg:'out'},{code,leg:'back'}]:[{code}])
  const keys=parts.map(p=>p.code+'-'+(p.leg??'new'))
  const [amounts,adjust]=useState<Record<string,string>>(()=>restore?Object.fromEntries(keys.flatMap(k=>values?.['amount'+k]!==undefined?[[k,values['amount'+k]]]:[])):{})
  // Keep unsent ticket numbers available when a passenger switches between
  // one and two lines. Only the visible lines enter the receipt or draft.
  const [tickets,setTickets]=useState<Record<string,string>>(values??{})
  function toggleSplit(code:string,checked:boolean){
    if(!form.current)return
    const data=new FormData(form.current)
    const next={...tickets}
    const chosen=selection[code+'-new']??values?.['leg'+code+'-new']??defaultLegs?.[code]
    const primary=chosen==='back'?'-back':'-out'
    const secondary=chosen==='back'?'-out':'-back'
    for(const key of ['booking','ticket']){
      const from=key+code+(checked?'-new':primary)
      const to=key+code+(checked?primary:'-new')
      if(data.has(from)){
        next[from]=String(data.get(from))
        next[to]=next[from]
      }
      if(!checked)next[key+code+secondary]=String(data.get(key+code+secondary)??'')
    }
    setTickets(next)
    setSplit(checked?[...split,code]:split.filter(c=>c!==code))
  }
  const [selection,choose]=useState<Record<string,Line['leg']>>({})
  const segments=parts.map((p,i)=>({code:p.code,amount:0,leg:p.leg??selection[keys[i]]??(values?.['leg'+keys[i]] as Line['leg'])??defaultLegs?.[p.code]??'both'}))
  // Divide by passenger first, even if only one person needs separate tickets.
  const divided=existing?segments:splitLines(codes.map(code=>({code,leg:'both',amount:0})),total)
    .flatMap(person=>splitLines(segments.filter(s=>s.code===person.code),person.amount))
  const matches=existing?[]:history.filter(p=>p.lines.some(old=>segments.some(l=>overlaps(old,l))))
  const [error,fail]=useState('')
  const alert=useRef<HTMLParagraphElement>(null)
  useEffect(()=>{if(error)alert.current?.focus()},[error])
  function changed(){if(dirty)dirty.current=true;fail('')}
  const difference=parts.length<2?0:total-parts.reduce((sum,p,i)=>sum+Number(p.amount??amounts[keys[i]]??divided[i].amount),0)
  const paidBy=payer==='office'?tr('辦公室'):names.get(payer)||payer||tr('請選擇付款人')
  function snapshot(data:FormData){
    const valid=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)
    data.set('payer',payer)
    segments.forEach((line,i)=>data.set('leg'+keys[i],line.leg))
    if(platform!=='custom')data.set('platform',platform==='none'?'':platform)
    return {values:draftValues(data,keys),date:valid(date)?date:'',purchaseDate:purchaseDate&&valid(purchaseDate)?purchaseDate:undefined,ownDate,payer:mode,split}
  }
  function captureUnsent(){
    const el=form.current
    if(!el||!stash||el.closest('fieldset:disabled'))return
    stash(snapshot(new FormData(el)))
  }
  useImperativeHandle(capture,()=>captureUnsent)
  useEffect(()=>{
    function pause(){if(document.hidden)captureUnsent()}
    document.addEventListener('visibilitychange',pause,true)
    return ()=>document.removeEventListener('visibilitychange',pause,true)
  })
  return <div className="ticket-entry" onChangeCapture={changed}>
    <div className="ticket-heading">
      <h3 ref={headingRef} tabIndex={-1}>{tr(existing?'編輯紀錄':'登記購票')} · {single?names.get(codes[0]):tr('已選 {0} 人',codes.length)}</h3>
    </div>
    <TicketPayment {...{codes,names,manager,payerPanel,mode,payer}} pick={id=>{changed();pick(id)}} locked={existing?.payer}
      select={next=>{changed();setMode(next);pick('')}}/>
  <form ref={form} className="ticket-purchase" autoComplete="off" onChange={()=>fail('')} onInvalid={e=>{
    const extra=(e.target as HTMLElement).closest('details')
    if(extra)extra.open=true
  }} onSubmit={e=>{
    e.preventDefault()
    if(pending)return
    const data=new FormData(e.currentTarget)
    const field=(key:string)=>String(data.get(key)??'').trim()
    const amount=Number(field('amount'))
    const lines=parts.map(({code},i)=>({code,leg:segments[i].leg,amount:parts.length===1?amount:Number(field('amount'+keys[i])),
      bookingCode:field('booking'+keys[i]),ticketNumber:field('ticket'+keys[i])}))
    if(!existing&&mode==='passenger'&&!codes.includes(payer)){fail('請選擇實際付款人。');return}
    if(!existing&&mode==='external'&&!/^P-[0-9]{4,8}$/.test(payer)&&!(manager&&names.has(payer)&&!codes.includes(payer))){
      fail('請選擇其他報名者或輸入有效的代墊人代號。');return
    }
    if(!date||!(purchaseDate??date)||date>today()||(purchaseDate??date)>today()){
      fail('購票日與交易日皆須填寫，且不能晚於今天。');return
    }
    const channel=platform==='custom'?field('platform'):platform==='none'?'':platform
    if(channel&&!platformName.test(channel)){fail('購票平台名稱須以文字或數字開頭，最多 48 字，請檢查特殊符號。');return}
    if(lines.reduce((s,l)=>s+l.amount,0)!==amount){fail('分攤金額合計須等於實扣總額。');return}
    save({amount,lines,date,purchaseDate:purchaseDate??date,ref:field('ref'),order:field('order'),payer,platform:channel||undefined,
      platformOrder:field('platformOrder'),bookingCode:field('bookingCode'),revision:existing?.revision,confirmDuplicate:data.has('confirmDuplicate'),
      reviewedRevisions:matches.length?matches.map(p=>p.revision!):undefined},
      snapshot(data))
  }}>
    <div className="annual-query purchase-facts">
      <label>{tr('實扣總額')}<Input placeholder="NT$"  required readOnly={!!existing} name="amount" type="number" min="1" defaultValue={existing?.amount??values?.amount} onChange={e=>setTotal(Number(e.target.value))}/></label>
      <DatePicker label={tr('購票日')} isRequired labels={dateLabels('選擇購票日')} value={purchaseDate??date}
        onChange={v=>{changed();setPurchase(v??'');if(!existing&&!ownDate)change(v??'')}}/>
      <label>{tr('航空公司訂位代號（PNR）')}<Input name="bookingCode" onChange={uppercase} defaultValue={(values?.bookingCode??existing?.bookingCode)?.toUpperCase()}/></label>
    </div>
    <div className="ticket-passengers">
      <strong>{tr('乘客與票號')}</strong>
      {!existing&&parts.length>1&&<Button type="button" variant="secondary" onPress={()=>{changed();adjust({})}}>{tr('平分本筆')}</Button>}
    </div>
    {parts.map((part,i)=><div className="annual-query purchase-line" data-single={parts.length===1} key={keys[i]}>
      {(parts.length>1||part.leg)&&<strong>{parts.length>1&&<>{names.get(part.code)} <small>{part.code}</small> </>}{part.leg&&tr(legs[part.leg])}</strong>}
      {!part.leg&&<Select label={tr('航段')} selectedKey={segments[i].leg} onSelectionChange={key=>{changed();choose({...selection,[keys[i]]:key as Line['leg']})}}
        items={Object.entries(legs).map(([id,name])=>({id,label:tr(id==='both'?'去回程':name)}))}/>}
      {!existing&&part.leg!=='back'&&<label><Checkbox disabled={!part.leg&&parts.length>=100} checked={split.includes(part.code)}
        onChange={e=>toggleSplit(part.code,e.target.checked)}/>{tr('去回程資料不同')}</label>}
      {parts.length>1&&<label>{tr('分攤金額')}<Input type="number" name={'amount'+keys[i]} required min="1" readOnly={!!existing} value={part.amount??amounts[keys[i]]??(total?divided[i].amount:'')} onChange={e=>{
        adjust({...amounts,[keys[i]]:e.target.value})
      }}/></label>}
      {(parts.length>1||!!part.bookingCode)&&<label>{tr('個別訂位代號（PNR）')}<Input name={'booking'+keys[i]} onChange={uppercase} defaultValue={(tickets['booking'+keys[i]]??part.bookingCode)?.toUpperCase()}/></label>}
      <label>{tr('電子機票編號')}<Input name={'ticket'+keys[i]} placeholder="123-4567890123" defaultValue={tickets['ticket'+keys[i]]??part.ticketNumber}/></label>
    </div>)}
    <div className="purchase-options">
    <details className="ticket-extra">
      <summary>{tr('更多資訊')}</summary>
      <div className="annual-query">
        <Select label={tr('購票平台')} selectedKey={platform} onSelectionChange={id=>{changed();setPlatform(id)}}
          items={[{id:'none',label:tr('未填寫')},...platforms.map(id=>({id,label:tr(id)})),{id:'custom',label:tr('其他自行輸入')}]}/>
        {platform==='custom'&&<Field label={tr('購票平台名稱')} name="platform" maxLength={48} defaultValue={platforms.includes(initialPlatform)?'':initialPlatform}/>}
        <Field label={tr('訂單編號')} name="platformOrder" defaultValue={values?.platformOrder??existing?.platformOrder}/>
      </div>
    </details>
    <details className="ticket-extra" open={!existing&&(!nextRef||!nextOrder)}>
      <summary>{tr('進階帳務設定')} · {tr('交易日')} {date}</summary>
      <div className="annual-query">
        <DatePicker label={tr('交易日')} isRequired isDisabled={!!existing} labels={dateLabels('選擇交易日')} value={date}
          onChange={v=>{changed();separateDate(true);change(v??'')}}/>
        <Field label={tr('交易編號')} isRequired isReadOnly={!!existing} name="ref" pattern="T-[0-9]{4,8}" placeholder="T-0001" defaultValue={existing?.ref??values?.ref??nextRef}/>
        <Field label={tr('內部訂單')} isRequired isReadOnly={!!existing} name="order" pattern="O-[0-9]{4,8}" placeholder="O-0001" defaultValue={existing?.order??values?.order??nextOrder}/>
      </div>
    </details>
    </div>
    {mixed&&<label><Checkbox required/>{tr('已核對跨班整單、付款人及每人航段，確認實際已扣款且尚未入帳')}</label>}
    {matches.length>0&&<div key={segments.map(l=>l.leg).join('-')}>
      {matches.map(p=><p key={p.ref}>{tr('航段重疊')} · {p.ref} · {p.order} · {p.date} · {p.payer} · {p.amount}
        {p.lines.map((l,i)=><span key={i}><br/>{l.code} · {tr(legs[l.leg])} · {l.amount}</span>)}</p>)}
      <label><Checkbox required name="confirmDuplicate"/>{tr('同一航段另有扣款，已核實為不同交易')}</label></div>}
    <div className="ticket-footer">
      {error&&<p className="purchase-error" ref={alert} tabIndex={-1} role="alert">{tr(error)}</p>}
      {!existing&&<small>
        {parts.length>1&&<strong className="purchase-check">{paidBy} · {tr('已選 {0} 人',codes.length)} · NT$ {total.toLocaleString('en-US')}
          {!!difference&&<> · {tr('分攤差額')} {difference.toLocaleString('en-US')}</>}</strong>}{tr('儲存後票款會自動入帳，並鎖定乘客資料與航班。')}</small>}
      {cancel&&<Button variant="secondary" type="button" onPress={cancel}>{tr('取消')}</Button>}
      <Button type="submit" isDisabled={pending}>{tr(existing?'儲存變更':'儲存購票紀錄')}</Button>
    </div>
  </form>
  </div>
}

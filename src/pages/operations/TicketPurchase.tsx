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
  platform?:string;platformOrder?:string;bookingCode?:string;revision?:string
  lines:(Line&{bookingCode?:string;ticketNumber?:string})[]
}

export function TicketPurchase({receiptKey,dirty,defaultLegs,pending,capture,payerPanel,mixed,restore,stash,headingRef,cancel,codes,existing,save,nextOrder,nextRef,names,history=[],manager=false}:{receiptKey?:string;dirty?:{current:boolean};defaultLegs?:Record<string,'out'|'back'|undefined>;pending?:boolean;capture?:Ref<()=>void>;payerPanel?:(use:(code:string)=>void)=>React.ReactNode;mixed?:boolean;restore?:DraftFields;stash?:(draft:DraftFields)=>void;headingRef?:Ref<HTMLHeadingElement>;cancel?:()=>void;manager?:boolean;history?:Purchase[];codes:string[];nextOrder?:string;nextRef?:string;names:Map<string,string>;existing?:Purchase;save:(p:Purchase,snapshot:DraftFields)=>void}){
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
  const [purchaseDate,setPurchase]=useState(restore?.purchaseDate??existing?.purchaseDate??existing?.date??today())
  const date=existing?.date??purchaseDate
  const ref=existing?.ref??nextRef
  const order=existing?.order??nextOrder
  const [total,setTotal]=useState(existing?.amount??Number(values?.amount||0))
  const [split,setSplit]=useState(restore?.split??[])
  type Part=Partial<Purchase['lines'][number]>&{code:string}
  const parts:Part[]=existing?.lines??codes.flatMap<Part>(code=>split.includes(code)?[{code,leg:'out'},{code,leg:'back'}]:[{code}])
  const keys=parts.map(p=>p.code+'-'+(p.leg??'new'))
  // Keep unsent ticket numbers available when a passenger switches between
  // one and two lines. Only the visible lines enter the receipt or draft.
  const [tickets,setTickets]=useState<Record<string,string>>(values??{})
  const [combinedFrom,setCombinedFrom]=useState<Record<string,string>>({})
  function toggleSplit(code:string,checked:boolean,target?:string){
    if(!form.current)return
    const data=new FormData(form.current)
    const next={...tickets}
    const chosen=(target==='both'?undefined:target)??selection[code+'-new']??values?.['leg'+code+'-new']??defaultLegs?.[code]
    const fromBack=chosen==='back'||(chosen==='both'&&combinedFrom[code]==='back')
    if(!checked)setCombinedFrom({...combinedFrom,[code]:fromBack?'back':'out'})
    const primary=fromBack?'-back':'-out'
    const secondary=fromBack?'-out':'-back'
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
  // Once separate legs exist, keep edits with the displayed leg even
  // when switching directly between outbound and return without splitting.
  function switchLeg(code:string,target:string){
    const previous=combinedFrom[code]
    if(!previous||previous===target||target==='both'||!form.current)return
    const data=new FormData(form.current)
    const next={...tickets}
    for(const field of ['booking','ticket']){
      const prefix=field+code+'-'
      next[prefix+previous]=String(data.get(prefix+'new')??'')
      next[prefix+'new']=tickets[prefix+target]??''
    }
    setCombinedFrom({...combinedFrom,[code]:target})
    setTickets(next)
  }
  const [selection,choose]=useState<Record<string,Line['leg']>>({})
  const segments=parts.map((p,i)=>({code:p.code,amount:0,leg:p.leg??selection[keys[i]]??(values?.['leg'+keys[i]] as Line['leg'])??defaultLegs?.[p.code]??'both'}))
  // Use a stable passenger order for rounding, independently of checkbox order.
  // Edits keep the original amounts, including any unequal historical fares.
  function allocations(amount:number){
    if(existing)return existing.lines
    const shares=splitLines([...codes].sort().map(code=>({code,leg:'both',amount:0})),amount)
    const amounts=new Map(shares.map(person=>[person.code,person.amount]))
    return codes.flatMap(code=>splitLines(segments.filter(s=>s.code===code),amounts.get(code)!))
  }
  const matches=existing?[]:history.filter(p=>p.lines.some(old=>segments.some(l=>overlaps(old,l))))
  const [error,fail]=useState('')
  const alert=useRef<HTMLParagraphElement>(null)
  useEffect(()=>{if(error)alert.current?.focus()},[error])
  function changed(){if(dirty)dirty.current=true;fail('')}
  const name=names.get(payer)
  const duplicate=name&&[...names].some(([code,label])=>code!==payer&&label===name)
  const paidBy=payer==='office'?tr('辦公室'):duplicate?name+' · '+payer:name||payer||tr('請選擇付款人')
  function snapshot(data:FormData){
    const valid=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)
    data.set('payer',payer)
    segments.forEach((line,i)=>data.set('leg'+keys[i],line.leg))
    if(platform!=='custom')data.set('platform',platform==='none'?'':platform)
    return {values:draftValues(data,keys),purchaseDate:valid(purchaseDate)?purchaseDate:'',payer:mode,split}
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
    <h4 className="annual-block-title">{tr('付款資訊')}</h4>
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
    if(matches.length)return
    const lines=allocations(amount).map(({code,leg,amount},i)=>({code,leg,amount,
      bookingCode:field('booking'+keys[i]),ticketNumber:field('ticket'+keys[i])}))
    if(!existing&&mode==='passenger'&&!codes.includes(payer)){fail('請選擇付款人。');return}
    if(!existing&&mode==='external'&&!/^P-[0-9]{4,8}$/.test(payer)&&!(manager&&names.has(payer)&&!codes.includes(payer))){
      fail('請選擇其他報名者或輸入有效的代墊人代號。');return
    }
    if(!ref||!order){fail('無法取得帳務編號，請重新查詢。');return}
    if(!purchaseDate||purchaseDate>today()){
      fail('請填寫購票日期，且不能晚於今天。');return
    }
    const channel=platform==='custom'?field('platform'):platform==='none'?'':platform
    if(channel&&!platformName.test(channel)){fail('購票平台名稱須以文字或數字開頭，最多 48 字，請檢查特殊符號。');return}
    if(lines.some(l=>l.amount<1)||lines.reduce((s,l)=>s+l.amount,0)!==amount){fail('金額過低，請核對人數和航段。');return}
    save({amount,lines,date,purchaseDate,ref,order,payer,platform:channel||undefined,
      platformOrder:field('platformOrder'),bookingCode:field('bookingCode'),revision:existing?.revision},
      snapshot(data))
  }}>
    <div className="annual-query purchase-facts">
      <label>{tr('金額')}<Input placeholder={single?'NT$':tr('{0} 人合計（NT$）',codes.length)} required readOnly={!!existing} name="amount" type="number" min="1" defaultValue={existing?.amount??values?.amount} onChange={e=>setTotal(Number(e.target.value))}/></label>
      <DatePicker label={tr('購票日期')} isRequired labels={dateLabels('選擇購票日')} value={purchaseDate}
        onChange={v=>{changed();setPurchase(v??'')}}/>
      <label>{tr(parts.length>1?'共用訂位代號（PNR）':'航空公司訂位代號（PNR）')}<Input name="bookingCode" onChange={uppercase} defaultValue={(values?.bookingCode??existing?.bookingCode)?.toUpperCase()}/></label>
    </div>
    <h4 className="annual-block-title">{tr('乘客與航段')} · {codes.length}</h4>
    <div className="ticket-passengers">
      <strong>{tr('乘客與票號')}</strong>
    </div>
    {parts.map((part,i)=><div className="annual-query purchase-line" data-single={parts.length===1} key={keys[i]}>
      {(parts.length>1||part.leg)&&<strong>{parts.length>1&&<>{names.get(part.code)} <small>{part.code}</small> </>}{part.leg&&tr(legs[part.leg])}</strong>}
      {!existing&&part.leg!=='back'&&<Select label={tr('航段')} selectedKey={part.leg?'split':segments[i].leg}
        onSelectionChange={key=>{
          changed()
          if(key==='split'){toggleSplit(part.code,true);return}
          if(part.leg)toggleSplit(part.code,false,key)
          else switchLeg(part.code,key)
          choose({...selection,[part.code+'-new']:key as Line['leg']})
        }}
        items={[...Object.entries(legs).map(([id,name])=>({id,label:tr(id==='both'?'去回程':name)})),
          ...(part.leg||parts.length<100?[{id:'split',label:tr('去回程分開填寫')}]:[])]}/>}
      {(parts.length>1||!!part.bookingCode||!!tickets['booking'+keys[i]])&&<label>{tr('個別訂位代號（PNR）')}<Input key={combinedFrom[part.code]} placeholder={tr('不同才填')} name={'booking'+keys[i]} onChange={uppercase} defaultValue={(tickets['booking'+keys[i]]??part.bookingCode)?.toUpperCase()}/></label>}
      <label className="ticket-number">{tr('電子機票編號')}<Input key={combinedFrom[part.code]} name={'ticket'+keys[i]} placeholder="123-4567890123" defaultValue={tickets['ticket'+keys[i]]??part.ticketNumber}/></label>
    </div>)}
    <div className="purchase-options">
    <details className="ticket-extra">
      <summary>{tr('購票平台與訂單編號')}</summary>
      <div className="annual-query">
        <Select label={tr('購票平台')} selectedKey={platform} onSelectionChange={id=>{changed();setPlatform(id)}}
          items={[{id:'none',label:tr('未填寫')},...platforms.map(id=>({id,label:tr(id)})),{id:'custom',label:tr('其他（自行輸入）')}]}/>
        {platform==='custom'&&<Field label={tr('購票平台名稱')} name="platform" maxLength={48} defaultValue={platforms.includes(initialPlatform)?'':initialPlatform}/>}
        <Field label={tr('訂單編號')} name="platformOrder" defaultValue={values?.platformOrder??existing?.platformOrder}/>
      </div>
    </details>
    </div>
    {mixed&&<label key={receiptKey}><Checkbox required/>{tr('已核對付款人及每人航班，確認為同一筆付款且尚未登記')}</label>}
    <div className="ticket-footer">
      {matches.length>0&&<p className="purchase-error" role="alert">{tr('此航段已登記購票。')}</p>}
      {error&&!matches.length&&<p className="purchase-error" ref={alert} tabIndex={-1} role="alert">{tr(error)}</p>}
      {!existing&&parts.length>1&&<small><strong className="purchase-check">{paidBy} · {tr('{0} 人合計',codes.length)} NT$ {total.toLocaleString('en-US')}</strong></small>}
      {cancel&&<Button variant="secondary" type="button" onPress={cancel}>{tr('取消')}</Button>}
      <Button type="submit" isDisabled={pending||matches.length>0}>{tr(existing?'儲存變更':'儲存購票紀錄')}</Button>
    </div>
  </form>
  </div>
}

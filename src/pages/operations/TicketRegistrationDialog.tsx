import {AlertDialog,Button,Checkbox,Field,Input,Modal,Select} from '@hallelujahhomechurch/ui'
import {TicketPicker,TicketPlatform} from './TicketSelectors'
import {X} from 'lucide-react'
import {useEffect,useRef,useState} from 'react'
import {useStaffCopy} from '../../preferences/staff-copy'
import {methods,type Registration,type Save,type TicketForm,type RecordedLeg} from './annual-registration'
import {flightLabel,type GroupFlight} from './ticket-flight'
import type {Leg} from './itinerary'
import {today} from './fees/statement'
import {useSettingsRequest} from './settings-busy'
import {registrationFailureStatus} from './registration-receipts'

const directions=['out','back'] as const
const labels={out:'去程',back:'回程'}
const zones=Intl.supportedValuesOf('timeZone')
function blank(direction:Leg['direction']):Leg{
  return {direction,flight:'',date:'',time:'',route:'',zone:'Asia/Taipei'}
}
function inputLeg(l:RecordedLeg):Leg{
  const {direction,flight,date,time,route,zone,platform,purchaseDate,bookingCode,ticketNumber}=l
  return {direction,flight,date,time,route,zone,platform,purchaseDate,bookingCode,ticketNumber}
}
function initialForm(person:Registration,direction?:Leg['direction']):TicketForm{
  if(!direction&&person.draft?.legs?.length)return person.draft
  if(person.canEdit&&(!person.canAddLeg||direction&&person[direction])){
    const first=person.legs.find(l=>l.direction===direction)??person.legs[0]
    return {legs:(person.sharedPurchase?person.legs:[first]).map(inputLeg),amount:first.amount,order:first.order,payer:first.payer,oneWay:!person.canAddLeg&&person.legs.length===1}
  }
  return {legs:directions.filter(d=>!person[d]).map(blank)}
}

type Props={person:Registration;groups:GroupFlight[];title:string;english:string;save:Save;close:()=>void;reload:()=>Promise<void>;payers?:Map<string,string>}
export function TicketRegistrationDialog({person,groups,title,english,save,close,reload,payers}:Props){
  const tr=useStaffCopy()
  const [form,display]=useState(()=>initialForm(person))
  const [busy,lock]=useState(false)
  const [confirm,ask]=useState<{message:string;detail?:string;run:()=>void}>()
  const [status,setStatus]=useState<'saved'|'dirty'|'error'|'failed'|'conflict'>('saved')
  const disabled=busy||status==='conflict'
  const current=useRef(person)
  const pending=useRef<TicketForm|undefined>(undefined)
  const flight=useRef<Promise<void>|undefined>(undefined)
  const retry=useRef<{id:string;form:TicketForm}|undefined>(undefined)
  const finishId=useRef<string|undefined>(undefined)
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  const editing=person.canEdit||!!person.canAddLeg
  const fixedDirections=editing&&person.legs.length>0
  const single=form.legs.length===1
  const partial=single&&!form.oneWay&&!person.legs.length
  useSettingsRequest(busy||status==='dirty'||status==='error'||status==='conflict')
  useEffect(()=>{
    function warn(e:BeforeUnloadEvent){if(pending.current||flight.current||retry.current)e.preventDefault()}
    window.addEventListener('beforeunload',warn)
    return ()=>{clearTimeout(timer.current);window.removeEventListener('beforeunload',warn)}
  },[])
  async function flush(){
    clearTimeout(timer.current)
    if(flight.current)return flight.current
    const write=async()=>{
      while(retry.current||pending.current){
        const op=retry.current??{form:pending.current!,id:crypto.randomUUID()}
        retry.current=op
        if(pending.current===op.form)pending.current=undefined
        current.current=await save('draft',current.current,op.form,op.id)
        retry.current=undefined
      }
      setStatus('saved')
    }
    flight.current=write().catch(e=>{
      const code=registrationFailureStatus(e)
      if(code===400||code===422){
        pending.current??=retry.current?.form
        retry.current=undefined
      }
      setStatus(code===409?'conflict':'error')
      throw e
    }).finally(()=>{flight.current=undefined})
    return flight.current
  }
  function change(next:TicketForm){
    finishId.current=undefined
    display(next);pending.current=next;setStatus('dirty')
    clearTimeout(timer.current)
    timer.current=setTimeout(()=>void flush().catch(()=>{}),1200)
  }
  function leg(direction:Leg['direction'],patch:Partial<Leg>){
    change({...form,legs:form.legs.map(l=>l.direction===direction?{...l,...patch}:l)})
  }
  function shared(patch:Partial<Leg>){
    change({...form,legs:form.legs.map(l=>({...l,...patch}))})
  }
  async function leave(action:'close'|'finish'|'abandon'){
    if(busy)return
    if(status==='conflict'){
      ask({message:'捨棄本機尚未儲存的內容並重新載入名單？',run:()=>{close();void reload()}})
      return
    }
    lock(true)
    try{
      await flush()
      if(action!=='close'){
        finishId.current??=crypto.randomUUID()
        try{await save(action,current.current,action==='finish'?{...form,confirmCost:costChanged||undefined}:undefined,finishId.current)}
        catch{setStatus('failed');return}
      }
      close()
    }catch{/* A failed draft stays editable. */}finally{lock(false)}
  }
  const first=form.legs[0]
  const prior=person.legs.find(l=>l.direction===first.direction)
  const other=person.legs.find(l=>l.direction!==first.direction)
  const newAdvance=!!person.canAddLeg&&!prior&&!!form.payer
  const costChanged=newAdvance||!!prior&&(prior.amount!==form.amount||prior.payer!==form.payer)
  const payerOptions=[{id:'self',label:tr('自行付款（不入帳）')},{id:'office',label:tr('辦公室')},
    ...Array.from(payers??[]).filter(([code])=>code!=='office').map(([id,name])=>({id,label:`${name} · ${id}`}))]
  function submit(){
    if(!costChanged)return void leave('finish')
    const describe=(value:Pick<TicketForm,'payer'|'amount'>)=>`NT$ ${value.amount?.toLocaleString()??'—'} · ${payerOptions.find(o=>o.id===(value.payer||'self'))?.label??value.payer}`
    ask({message:newAdvance?'確認新增此人的代墊款？':'確認更正此人的票款與付款人？',
      detail:`${title} · ${person.code}：${prior?describe(prior)+' → ':''}${describe(form)}`,run:()=>void leave('finish')})
  }
  return <Modal isOpen onOpenChange={open=>{if(!open)void leave('close')}}>
    <Modal.Backdrop className="modal-backdrop"><Modal.Container className="registration-modal sentry-block">
      <Modal.Dialog><Modal.Header><Modal.Heading>{tr(editing?'編輯機票':'登記機票')}</Modal.Heading>
        <Button variant="ghost" isDisabled={busy} aria-label={tr('關閉')} onPress={()=>void leave('close')}><X size={18}/></Button>
      </Modal.Header>
      <Modal.Body>
        <form id="annual-registration" autoComplete="off" onSubmit={e=>{e.preventDefault();submit()}}>
          <fieldset disabled={busy||status==='conflict'}>
            <strong>{title} · {person.code}</strong>
            <p>{tr(methods[person.mode])} · {english||'—'}</p>
            {fixedDirections&&!person.sharedPurchase&&(person.legs.length===2||person.canAddLeg)&&<Select label={tr('編輯航段')} selectedKey={first.direction} isDisabled={disabled}
              items={directions.map(id=>({id,label:tr(labels[id])}))} onSelectionChange={id=>{
                if(id!==first.direction)ask({message:'切換航段會捨棄目前的編輯，確定切換？',run:()=>change(initialForm(person,id as Leg['direction']))})
              }}/>}
            <div className="journey-fields">
              {directions.map(d=>{
                const l=form.legs.find(v=>v.direction===d)
                if(!editing&&person[d])return <p key={d}>{tr(labels[d])} · {person.legs.find(v=>v.direction===d)?.flight}</p>
                if(fixedDirections&&!l)return null
                return <section key={d}>
                  <h3><label><Checkbox checked={!!l} disabled={fixedDirections||!!l&&single}
                    onChange={()=>change({...form,oneWay:false,legs:l?form.legs.filter(v=>v!==l):[...form.legs,{...blank(d),purchaseDate:first.purchaseDate,platform:first.platform}]})}/> {tr(labels[d])}</label></h3>
                  {l&&<>
                    {!!groups.length&&<TicketPicker label={tr(labels[d])+' · '+tr('套用既有航班')} disabled={disabled}
                      items={groups.map(g=>({id:g.id,label:flightLabel(g)}))} choose={id=>{
                      const f=groups.find(g=>g.id===id)?.flight
                      if(f)leg(d,{date:f[d+'Date'],time:f[d+'Time'],zone:f[d+'Zone'],route:f[d+'Route'],flight:f[d+'Flight']})
                    }}/>}
                    {([['flight','航班號碼'],['route','航線'],['date','當地日期'],['time','起飛時間'],['zone','時區'],['bookingCode','訂位代號（PNR）'],['ticketNumber','電子機票號碼']] as const).map(([k,label])=>
                      k==='zone'?<TicketPicker key={k} label={tr(label)} disabled={disabled} value={l.zone}
                        items={[...new Set([l.zone,'Asia/Taipei','Asia/Kuala_Lumpur',...zones])].filter(Boolean).map(id=>({id,label:id}))} choose={zone=>leg(d,{zone})}/>:
                      k==='date'||k==='time'?<label key={k}>{tr(label)}<Input type={k} required value={l[k]} onChange={e=>leg(d,{[k]:e.target.value})}/></label>:
                      <Field key={k} label={tr(label)} maxLength={k==='route'||k==='flight'?80:64}
                        isRequired={k!=='bookingCode'&&k!=='ticketNumber'} value={l[k]??''} onChange={v=>leg(d,{[k]:v})}/>)}
                  </>}
                </section>
              })}
            </div>
            {single&&!person.legs.length&&<label><Checkbox checked={!!form.oneWay} onChange={e=>change({...form,oneWay:e.target.checked})}/> {tr('只需要單程')}</label>}
            <h3>{tr('購票資訊')}</h3>
            {single&&other&&<p>{tr('來回合計（NT$）')} {((form.amount??0)+(other.amount??0)).toLocaleString()} · {tr(labels[other.direction])} {other.amount?.toLocaleString()??'—'} · {payerOptions.find(o=>o.id===other.payer)?.label??other.payer??'—'}</p>}
            <div className="journey-fields">
              <label>{tr('購票日期')}<Input type="date" max={today()} required={!!form.payer&&(!editing||costChanged)} value={first.purchaseDate??''} onChange={e=>shared({purchaseDate:e.target.value||undefined})}/></label>
              <label>{tr('票款（NT$）')}<Input type="number" min={1} max={999999999} required={!!form.payer} value={form.amount??''} onChange={e=>change({...form,amount:Number(e.target.value)||undefined})}/></label>
              {person.mode==='office'&&(person.paymentRestricted?<p>{tr('可登記行程，入帳請由其他同工處理。')}</p>:
                <TicketPicker label={tr('付款人')} disabled={disabled} value={form.payer||'self'} items={payerOptions}
                  choose={id=>change({...form,payer:id==='self'?undefined:id})}/>)}
              <TicketPlatform key={first.direction} disabled={disabled} value={first.platform} change={platform=>shared({platform})}/>
              <Field label={tr('訂單編號')} maxLength={64} value={form.order??''} onChange={order=>change({...form,order})}/>
            </div>
          </fieldset>
        </form>
      </Modal.Body>
      <Modal.Footer>
        <div role="status">{status==='conflict'?tr('資料已更新，本機修改尚未儲存。'):status==='error'?<Button variant="ghost" onPress={()=>void flush().catch(()=>{})}>{tr('草稿未儲存，重試')}</Button>:
          tr(status==='failed'?'未能完成，請檢查航段、日期與付款資料。':status==='dirty'?'儲存中…':'草稿已儲存')}</div>
        {status==='conflict'?<Button onPress={()=>void leave('close')}>{tr('重新載入名單')}</Button>:<>
          {person.canAbandon&&<Button variant="ghost" isDisabled={busy} onPress={()=>ask({message:'放棄此份草稿？',run:()=>void leave('abandon')})}>{tr('放棄草稿')}</Button>}
          <Button type="submit" form="annual-registration" isDisabled={busy}>{tr(editing?'儲存變更':partial?'登記此航段':'完成登記')}</Button>
        </>}
      </Modal.Footer>
      {confirm&&<AlertDialog isOpen title={tr('確認操作')} description={[tr(confirm.message),confirm.detail].filter(Boolean).join(' ')} confirmLabel={tr('確定')} cancelLabel={tr('取消')}
        onOpenChange={open=>{if(!open)ask(undefined)}} onConfirm={()=>{ask(undefined);confirm.run()}}/>}
      </Modal.Dialog>
    </Modal.Container></Modal.Backdrop>
  </Modal>
}

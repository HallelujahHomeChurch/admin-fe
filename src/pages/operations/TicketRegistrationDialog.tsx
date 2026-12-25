import {Button,Input,Modal} from '@hallelujahhomechurch/ui'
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
function blank(direction:Leg['direction']):Leg{
  return {direction,flight:'',date:'',time:'',route:'',zone:'Asia/Taipei'}
}
function inputLeg(l:RecordedLeg):Leg{
  const {direction,flight,date,time,route,zone,platform,purchaseDate,bookingCode,ticketNumber}=l
  return {direction,flight,date,time,route,zone,platform,purchaseDate,bookingCode,ticketNumber}
}
function initialForm(person:Registration,direction?:Leg['direction']):TicketForm{
  if(!direction&&person.draft?.legs?.length)return person.draft
  if(person.canEdit){
    const first=person.legs.find(l=>l.direction===direction)??person.legs[0]
    return {legs:(person.sharedPurchase?person.legs:[first]).map(inputLeg),amount:first.amount,order:first.order,payer:first.payer,oneWay:person.legs.length===1}
  }
  return {legs:directions.filter(d=>!person[d]).map(blank)}
}

type Props={person:Registration;groups:GroupFlight[];title:string;english:string;save:Save;close:()=>void;reload:()=>Promise<void>;payers?:Map<string,string>}
export function TicketRegistrationDialog({person,groups,title,english,save,close,reload,payers}:Props){
  const tr=useStaffCopy()
  const [form,display]=useState(()=>initialForm(person))
  const [busy,lock]=useState(false)
  const [status,setStatus]=useState<'saved'|'dirty'|'error'|'failed'|'conflict'>('saved')
  const current=useRef(person)
  const pending=useRef<TicketForm|undefined>(undefined)
  const flight=useRef<Promise<void>|undefined>(undefined)
  const retry=useRef<{id:string;form:TicketForm}|undefined>(undefined)
  const finishId=useRef<string|undefined>(undefined)
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  const editing=person.canEdit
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
      if(window.confirm(tr('捨棄本機尚未儲存的內容並重新載入名單？'))){
        close()
        await reload()
      }
      return
    }
    lock(true)
    try{
      await flush()
      if(action!=='close'){
        finishId.current??=crypto.randomUUID()
        try{await save(action,current.current,action==='finish'?form:undefined,finishId.current)}
        catch{setStatus('failed');return}
      }
      close()
    }catch{/* A failed draft stays editable. */}finally{lock(false)}
  }
  const first=form.legs[0]
  const paid=editing&&!!form.payer
  return <Modal isOpen onOpenChange={open=>{if(!open)void leave('close')}}>
    <Modal.Backdrop className="modal-backdrop"><Modal.Container className="registration-modal sentry-block">
      <Modal.Dialog><Modal.Header><Modal.Heading>{tr(editing?'編輯機票':'登記機票')}</Modal.Heading>
        <Button variant="ghost" isDisabled={busy} aria-label={tr('關閉')} onPress={()=>void leave('close')}><X size={18}/></Button>
      </Modal.Header>
      <Modal.Body>
        <form id="annual-registration" autoComplete="off" onSubmit={e=>{e.preventDefault();void leave('finish')}}>
          <fieldset disabled={busy||status==='conflict'}>
            <strong>{title} · {person.code}</strong>
            <p>{tr(methods[person.mode])} · {english||'—'}</p>
            {editing&&!person.sharedPurchase&&person.legs.length===2&&<label>{tr('編輯航段')}
              <select value={first.direction} onChange={e=>{
                if(window.confirm(tr('切換航段會捨棄目前的編輯，確定切換？')))change(initialForm(person,e.target.value as Leg['direction']))
              }}>{directions.map(d=><option key={d} value={d}>{tr(labels[d])}</option>)}</select>
            </label>}
            <div className="journey-fields">
              {directions.map(d=>{
                const l=form.legs.find(v=>v.direction===d)
                if(!editing&&person[d])return <p key={d}>{tr(labels[d])} · {person.legs.find(v=>v.direction===d)?.flight}</p>
                if(editing&&!l)return null
                return <section key={d}>
                  <h3><label><input type="checkbox" checked={!!l} disabled={editing||!!l&&single}
                    onChange={()=>change({...form,oneWay:false,legs:l?form.legs.filter(v=>v!==l):[...form.legs,{...blank(d),purchaseDate:first.purchaseDate,platform:first.platform}]})}/> {tr(labels[d])}</label></h3>
                  {l&&<>
                    {!!groups.length&&<select aria-label={tr(labels[d]+'航班')} value="" onChange={e=>{
                      const f=groups.find(g=>g.id===e.target.value)?.flight
                      if(f)leg(d,{date:f[d+'Date'],time:f[d+'Time'],zone:f[d+'Zone'],route:f[d+'Route'],flight:f[d+'Flight']})
                    }}><option value="">{tr('套用既有航班')}</option>{groups.map(g=><option key={g.id} value={g.id}>{flightLabel(g)}</option>)}</select>}
                    {([['flight','航班號碼'],['route','航線'],['date','當地日期'],['time','起飛時間'],['zone','時區'],['bookingCode','訂位代號（PNR）'],['ticketNumber','電子機票號碼']] as const).map(([k,label])=>
                      <label key={k}>{tr(label)}<Input readOnly={paid&&(k==='bookingCode'||k==='ticketNumber')} type={k==='date'||k==='time'?k:'text'} maxLength={k==='route'||k==='flight'?80:64}
                        required={k!=='bookingCode'&&k!=='ticketNumber'} value={l[k]??''} onChange={e=>leg(d,{[k]:e.target.value})}/></label>)}
                  </>}
                </section>
              })}
            </div>
            {!editing&&single&&!person.legs.length&&<label><input type="checkbox" checked={!!form.oneWay} onChange={e=>change({...form,oneWay:e.target.checked})}/> {tr('只需要單程')}</label>}
            <h3>{tr('購票資訊')}</h3>
            <div className="journey-fields">
              <label>{tr('購票日期')}<Input type="date" max={today()} required={!!form.payer} readOnly={paid} value={first.purchaseDate??''} onChange={e=>shared({purchaseDate:e.target.value||undefined})}/></label>
              <label>{tr('票款（NT$）')}<Input type="number" min={1} max={999999999} required={!!form.payer} readOnly={editing} value={form.amount??''} onChange={e=>change({...form,amount:Number(e.target.value)||undefined})}/></label>
              {person.mode==='office'&&<label>{tr('付款人')}<select disabled={editing} value={form.payer??''} onChange={e=>change({...form,payer:e.target.value})}>
                <option value="">{tr('自行付款（不入帳）')}</option><option value="office">{tr('辦公室')}</option>
                {form.payer&&form.payer!=='office'&&!payers?.has(form.payer)&&<option value={form.payer}>{form.payer}</option>}
                {Array.from(payers??[]).map(([code,name])=><option key={code} value={code}>{name} · {code}</option>)}
              </select></label>}
              <label>{tr('購票平台')}<Input readOnly={paid} maxLength={48} value={first.platform??''} onChange={e=>shared({platform:e.target.value})}/></label>
              <label>{tr('訂單編號')}<Input readOnly={paid} maxLength={64} value={form.order??''} onChange={e=>change({...form,order:e.target.value})}/></label>
            </div>
          </fieldset>
        </form>
      </Modal.Body>
      <Modal.Footer>
        <div role="status">{status==='conflict'?tr('資料已更新，本機修改尚未儲存。'):status==='error'?<Button variant="ghost" onPress={()=>void flush().catch(()=>{})}>{tr('草稿未儲存，重試')}</Button>:
          tr(status==='failed'?'未能完成，請檢查航段、日期與付款資料。':status==='dirty'?'儲存中…':'草稿已儲存')}</div>
        {status==='conflict'?<Button onPress={()=>void leave('close')}>{tr('重新載入名單')}</Button>:<>
          {person.canAbandon&&<Button variant="ghost" isDisabled={busy} onPress={()=>{if(window.confirm(tr('放棄此份草稿？')))void leave('abandon')}}>{tr('放棄草稿')}</Button>}
          <Button type="submit" form="annual-registration" isDisabled={busy}>{tr(editing?'儲存變更':partial?'登記此航段':'完成登記')}</Button>
        </>}
      </Modal.Footer></Modal.Dialog>
    </Modal.Container></Modal.Backdrop>
  </Modal>
}

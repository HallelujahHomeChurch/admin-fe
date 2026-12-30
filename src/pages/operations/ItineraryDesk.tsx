import {AnnualTableToolbar} from './AnnualTable'
import {annualPage} from './annual-table-size'
import {AnnualPagination} from './AnnualPagination'
import {useEffect,useEffectEvent,useLayoutEffect,useRef,useState} from 'react'
import {Button,Checkbox} from '@hallelujahhomechurch/ui'
import {useAuth} from '../../auth/auth-context'
import {useStaffCopy} from '../../preferences/staff-copy'
import {AnnualGrid,Sheet} from './AnnualGrid'
import {AnnualSearch} from './AnnualSearch'
import {ItineraryForm} from './ItineraryForm'
import {arrangement,exportTrips,keyOf,legText,mergeTrips,travelers,travelModes,type Change,type Target,type Traveler,type TripData} from './itinerary'
import {registrationId} from './registration-receipts'
import type {WindowProps} from './RegistrationWindows'
import type {AnnualEvent} from './annual-deadlines'
import type {OfficeTable} from './office-rows'
import type {GuestIdentity} from './itinerary'
import {useDeskAccess} from './useOfficeAccess'
import {useVisibleOffice} from './office-session'
import {useSettingsRequest} from './settings-busy'
import {useOfficeCooldown} from './useOfficeCooldown'

export type ItineraryAccess={api:WindowProps['api'];event:AnnualEvent}
type Props=ItineraryAccess&{table:OfficeTable;guests:GuestIdentity[];filter:string;target?:Target;loading?:boolean}
type Command={action:'list'|'detail'|'save'|'void'|'export';people?:Target[];direction?:'out'|'back'}
const ref=(p:Target)=>({entryId:p.entryId,subjectId:p.subjectId})
const canEditJourney=(p:Traveler)=>p.editable&&(p.group===undefined||p.progress==='purchased')
export function ItineraryDesk({api,event,table,guests,filter,target,loading}:Props){
  const tr=useStaffCopy()
  const {api:account}=useAuth()
  const visible=useVisibleOffice()
  const {waiting,stop}=useOfficeCooldown()
  const active=useRef<AbortController|null>(null)
  const [data,setData]=useState<TripData>()
  const [detail,inspect]=useState<TripData>()
  const [edit,startEdit]=useState<Traveler[]>()
  const [selected,select]=useState<string[]>([])
  const [query,search]=useState('')
  const [page,go]=useState(1)
  const [notice,tell]=useState('')
  const [busy,working]=useState(false)
  const [open,show]=useState(!target&&!loading)
  useLayoutEffect(()=>{if(!loading&&!target)show(true)},[loading,target])
  useSettingsRequest(busy)
  function clear(){
    active.current?.abort();active.current=null;working(false)
    select([]);setData(undefined);inspect(undefined);startEdit(undefined);search('')
  }
  useDeskAccess(api,open?event:undefined,()=>{clear();tell('行程已關閉，請重新查詢。')})
  const {authorityId,eventId,eventVersion,assignmentId}=event
  async function run(command:Command){
    if(active.current||!visible())return
    if(waiting('ticketDesk')||waiting('summary')){tell('請稍後重新查詢。');return}
    const controller=new AbortController()
    active.current=controller
    working(true);tell('')
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])
    const write=command.action==='save'||command.action==='void'
    try{
      const issuer=account&&'registrationOffice' in account&&account.registrationOffice
      if(!issuer||!authorityId||event.paused||!api.officeView)throw Error()
      const binding={eventId,eventVersion,authorityId,assignmentId}
      const proofId=await issuer.challenge({...binding,action:'roster'},signal)
      signal.throwIfAborted()
      if(!registrationId(proofId)||!visible()||write&&until<=Date.now())throw Error()
      const body={...binding,proofId,view:'tickets' as const,itinerary:{...command,selectedOnly:write||undefined,operationId:crypto.randomUUID()}}
      const result=await api.officeView(body,signal)
      signal.throwIfAborted()
      if(!visible())throw Error()
      const single=command.action==='detail'?command.people![0]:undefined
      const next=travelers(result,table,event.canViewOverseas===true?guests:[],single)
      if(command.action==='export'){exportTrips(next);return}
      if(single){inspect(next);return}
      startEdit(undefined);inspect(undefined);select([])
      if(target)show(false)
      else setData(write&&data?mergeTrips(data,next,command.people!):next)
      if(write)tell('已儲存')
    }catch(error){
      if(controller.signal.aborted)return
      stop('ticketDesk',error)
      clear()
      tell(write?'請重新查詢，確認行程是否已儲存。':'無法核對行程，請重新載入名單。')
    }finally{
      if(active.current===controller){active.current=null;working(false)}
    }
  }
  const read=(p:Target)=>run({action:'detail',people:[ref(p)]})
  const reload=()=>target?read(target):run({action:'list'})
  const launch=useEffectEvent(()=>void reload())
  useLayoutEffect(()=>{
    if(open)launch()
    return ()=>{active.current?.abort();active.current=null}
  },[open])
  const until=Math.min(...[data,detail].flatMap(v=>v?[Date.parse(v.until)]:[]))
  useEffect(()=>{
    if(!Number.isFinite(until))return
    const timer=setTimeout(()=>{clear();tell('行程已關閉，請重新查詢。')},Math.max(0,until-Date.now()))
    return ()=>clearTimeout(timer)
  },[until])
  const person=detail?.rows[0]
  function close(){
    if(edit&&!window.confirm(tr('捨棄尚未儲存的機票資料？')))return
    startEdit(undefined);inspect(undefined)
    if(target)show(false)
  }
  function remove(p:Traveler,direction:'out'|'back'){
    if(window.confirm(tr('確認撤銷{0}紀錄？',tr(direction==='out'?'去程':'回程')))){
      const people=[{...ref(p),revision:p.revision}]
      void run({action:'void',people,direction})
    }
  }
  const searchLabel=tr(event.canViewOverseas===true?'搜尋姓名、編號或海外團體':'搜尋姓名或編號')
  const rows=data?.rows??[]
  const picks=rows.filter(p=>selected.includes(keyOf(p))&&p.group===undefined&&p.editable)
  const common=picks.every(p=>!p.out)||picks.every(p=>!p.back)
  const results=rows.filter(p=>(filter==='all'||p.mode===filter)&&
    [p.name,p.code,p.group].some(v=>v?.toLowerCase().includes(query.toLowerCase().trim())))
  const {pages,current,rows:pageRows}=annualPage(results,page)
  const feedback=notice&&<p role="status">{tr(notice)}</p>
  return <>
    {!(edit||person)&&feedback}
    {target?<Button variant="secondary" isDisabled={busy} onPress={()=>{if(open)void reload();else show(true)}}>{tr('查看機票行程')}</Button>:<>
      <AnnualTableToolbar actions={<>
        <Button variant="secondary" isDisabled={busy||!open} onPress={()=>void reload()}>{tr('重新載入')}</Button>
        {event.canExportTickets&&data&&!data.partial&&rows.length>0&&<Button variant="secondary" isDisabled={busy} onPress={()=>{
          if(window.confirm(tr('下載全部行程、訂位代號及電子票號？不套用篩選。')))void run({action:'export'})
        }}>{tr('匯出全員行程')}</Button>}
      </>}>
        <AnnualSearch label={searchLabel} placeholder={searchLabel}
          value={query} onValueChange={v=>{search(v);go(1)}}/>
      </AnnualTableToolbar>
      {(busy||!open)&&<p role="status">{tr('處理中')}</p>}
      {data?.partial&&<p role="alert">{tr('部分行程無法核對，暫停匯出。')}</p>}
      {data&&<>
        {picks.length>0&&<div className="annual-shortcuts">
          <Button isDisabled={busy||!common} onPress={()=>picks.length===1?void read(picks[0]):startEdit(picks)}>{tr('批次登記（{0} 人）',picks.length)}</Button>
          {!common&&<span>{tr('請選取有相同未登記航段的乘客。')}</span>}
          <Button variant="ghost" onPress={()=>select([])}>{tr('清除選取')}</Button>
        </div>}
        <AnnualGrid label={tr('機票行程')} footer={<AnnualPagination page={current} totalPages={pages} countLabel={tr('{0} 人',results.length)} onPageChange={go}/>} headers={['姓名','購票方式','去程','回程','操作'].map(s=>tr(s))}>
          {pageRows.map(p=>{
            const id=keyOf(p)
            return <tr key={id}>
              <td>{p.group===undefined&&p.editable&&(!p.out||!p.back)&&<Checkbox aria-label={tr('選取 {0}',p.name+' '+p.code)} checked={selected.includes(id)}
                disabled={busy||(!selected.includes(id)&&selected.length>=50)}
                onChange={e=>select(e.target.checked?[...selected,id]:selected.filter(k=>k!==id))}/>}
                {p.name}<small>{p.code} {p.group}</small></td>
              <td>{tr(travelModes[p.mode])}</td>
              {(['out','back'] as const).map(k=><td key={k} data-label={tr(k==='out'?'去程':'回程')}>{tr(p[k]?'已登記':p.mode==='review'?'待核對':'未登記')}</td>)}
              <td><Button variant="secondary" isDisabled={busy} onPress={()=>void read(p)}>{tr(p.group===undefined&&p.editable&&!p.out&&!p.back?'登記機票':'查看')}</Button></td>
            </tr>
          })}
        </AnnualGrid>
      </>}
    </>}
    {(edit||person)&&<Sheet title={person?.name??tr('批次登記機票')} code={person?.code} close={close} busy={busy}>
      {feedback}
      {edit?<ItineraryForm key={edit.map(keyOf).join('/')} people={edit} groups={detail?.flightGroups??data?.flightGroups??[]} busy={busy}
        cancel={close} save={(people:Change[])=>void run({action:'save',people})}/>:person&&<>
        <p>{tr(arrangement(person) ?? travelModes[person.mode])}</p>
        {(['out','back'] as const).map(direction=>{
          const legs=person.legs?.filter(l=>l.direction===direction)??[]
          return <section key={direction}><h4>{tr(direction==='out'?'去程':'回程')}</h4>
            {!legs.length&&<p>{tr(person[direction]?'航班未記載':person.mode==='review'?'待核對':'未登記')}</p>}
            {legs.map((l,i)=><div key={i}>
              <p>{(person.mode==='review'||arrangement(person))&&tr(l.selfArranged?'自行安排':l.office?'辦公室代訂':'行程登記')+' · '}{legText(l,tr('航班未記載'))}</p>
              <dl><dt>PNR</dt><dd>{l.bookingCode||'—'}</dd><dt>{tr('電子機票編號')}</dt><dd>{l.ticketNumber||'—'}</dd>
                <dt>{tr('購票平台')}</dt><dd>{l.platform||'—'}</dd><dt>{tr('購票日期')}</dt><dd>{l.purchaseDate||'—'}</dd></dl>
            </div>)}
            {canEditJourney(person)&&legs.length>0&&<Button variant="ghost" isDisabled={busy} onPress={()=>remove(person,direction)}>{tr('撤銷{0}',tr(direction==='out'?'去程':'回程'))}</Button>}
          </section>
        })}
        {canEditJourney(person)&&<Button isDisabled={busy} onPress={()=>startEdit([person])}>{tr(person.group!==undefined||person.out||person.back?'編輯機票':'登記機票')}</Button>}
      </>}
    </Sheet>}
  </>
}

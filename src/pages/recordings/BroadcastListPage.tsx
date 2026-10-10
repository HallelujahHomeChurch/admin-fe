import {Button,DataTableFrame,Input,Label,TextField,StatusBadge,SortableColumnHeader} from '@hallelujahhomechurch/ui'
import {type BroadcastView,type BroadcastCreateInput} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useRef,useState} from 'react'
import {Link,useNavigate} from 'react-router-dom'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {useUnsavedChanges} from '../../lib/use-unsaved-changes'
import {nextSort,sortTableRows,type SortDirection} from '../../lib/table-sort'
import {useLocale} from '../../preferences/locale-context'
import {broadcastLabels,broadcastPhases} from './broadcast-labels'
export function BroadcastListPage(){
 const {cmsApi,profile}=useAuth(),{locale}=useLocale(),t=broadcastLabels[locale],phases=broadcastPhases[locale],navigate=useNavigate()
 const canWrite=hasPermission(profile,'cms:recordings:write'),canPublish=canWrite&&hasPermission(profile,'cms:recordings:publish')
 const [items,setItems]=useState<BroadcastView[]>([]),[cursor,setCursor]=useState<string|null>(null),[queryCursor,setQueryCursor]=useState<string>(),[reload,setReload]=useState(0),[error,setError]=useState(false),[busy,setBusy]=useState(false),[creating,setCreating]=useState(false)
 const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[schedule,setSchedule]=useState(''),[policy,setPolicy]=useState({autoStart:false,autoEnd:true,autoPublish:canPublish})
 const [sort,setSort]=useState<{key:'title'|'schedule'|'phase';direction:SortDirection}|null>(null)
 const sorted=sort?sortTableRows(items,item=>({title:item.title,schedule:item.scheduledAt??'',phase:item.phase})[sort.key],sort.direction,locale):items
 const header=(key:'title'|'schedule'|'phase',label:string)=><SortableColumnHeader direction={sort?.key===key?sort.direction:undefined} onSort={()=>setSort(current=>nextSort(current,key,'asc'))}>{label}</SortableColumnHeader>
 const intent=useRef<BroadcastCreateInput|null>(null),pending=useRef(false),abort=useRef<AbortController|null>(null),unsaved=useUnsavedChanges(creating&&(Boolean(title||description||schedule)||busy))
 useEffect(()=>()=>abort.current?.abort(),[])
 useEffect(()=>{const controller=new AbortController();setError(false);void cmsApi.listBroadcasts({cursor:queryCursor,limit:20,filter:'all',signal:controller.signal}).then(value=>{if(controller.signal.aborted)return;setItems(current=>queryCursor?[...current,...value.items.filter(v=>!current.some(c=>c.recordingId===v.recordingId))]:value.items);setCursor(value.nextCursor)}).catch(()=>{if(!controller.signal.aborted)setError(true)});return()=>controller.abort()},[cmsApi,queryCursor,reload])
 const create=async()=>{if(pending.current||!title.trim())return;pending.current=true;setBusy(true);setError(false);const controller=new AbortController();abort.current=controller
  const input=intent.current??{operationKey:crypto.randomUUID(),title:title.trim(),description,scheduledAt:schedule?new Date(schedule).toISOString():null,policy};intent.current=input
  try{const result=await cmsApi.createBroadcast(input,controller.signal);if(!controller.signal.aborted)unsaved.allowNavigation(()=>navigate(`/content/broadcasts/${result.broadcast.recordingId}`))}catch{if(!controller.signal.aborted)setError(true)}finally{pending.current=false;if(!controller.signal.aborted)setBusy(false)}
 }
 return <section className="page-stack cms-list-page">{unsaved.dialog}<h1>{t.list}</h1><div className="toolbar-actions"><Link to="/content/recordings">{t.recording}</Link>{canWrite?<Button onPress={()=>setCreating(true)}>{t.create}</Button>:null}</div>
  {error?<p className="error-notice" role="alert">{t.error}<Button variant="outline" onPress={()=>setReload(v=>v+1)}>{t.reload}</Button></p>:null}
  {creating?<section className="modal-form-grid"><TextField value={title} isDisabled={busy} onChange={v=>{setTitle(v);intent.current=null}}><Label>{t.name}</Label><Input maxLength={180}/></TextField><label className="operations-field"><span>{t.description}</span><textarea rows={5} value={description} disabled={busy} maxLength={5000} onChange={event=>{setDescription(event.target.value);intent.current=null}}/></label><TextField value={schedule} isDisabled={busy} onChange={v=>{setSchedule(v);intent.current=null}}><Label>{t.schedule}</Label><Input type="datetime-local"/></TextField><fieldset disabled={busy} className="recording-live-cover-modes">{(['autoStart','autoEnd','autoPublish'] as const).map(key=><label key={key}><input type="checkbox" disabled={!canPublish&&key!=='autoEnd'} checked={policy[key]} onChange={event=>{setPolicy({...policy,[key]:event.target.checked});intent.current=null}}/>{t[key]}</label>)}</fieldset>{policy.autoStart?<p>{t.autoWarning}</p>:null}<Button isDisabled={busy||!title.trim()||[...title.trim()].length>180||[...description].length>5000} isPending={busy} onPress={()=>void create()}>{t.create}</Button></section>:null}
  <DataTableFrame><table className="data-table"><thead><tr>{header('title',t.name)}{header('schedule',t.schedule)}{header('phase',locale==='en'?'Status':'狀態')}</tr></thead><tbody>{sorted.map(item=><tr key={item.recordingId}><td data-column-kind="primary"><Link to={`/content/broadcasts/${item.recordingId}`}>{item.title}</Link></td><td>{item.scheduledAt?new Date(item.scheduledAt).toLocaleString(locale,{timeZone:'Asia/Taipei'}):'—'}</td><td><StatusBadge tone={item.phase==='live'||item.phase==='end_pending'?'success':'neutral'}>{phases[item.phase]}</StatusBadge></td></tr>)}</tbody></table></DataTableFrame>{!items.length?<p>{t.empty}</p>:null}{cursor?<Button variant="secondary" onPress={()=>setQueryCursor(cursor)}>{t.more}</Button>:null}
 </section>
}

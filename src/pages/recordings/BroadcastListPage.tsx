import {Button,DataTableFrame,StatusBadge,SortableColumnHeader} from '@hallelujahhomechurch/ui'
import {type BroadcastView} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useState} from 'react'
import {Link,useNavigate} from 'react-router-dom'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {nextSort,sortTableRows,type SortDirection} from '../../lib/table-sort'
import {useLocale} from '../../preferences/locale-context'
import {RecordingNavigation} from './RecordingNavigation'
import {VideoCreateMenu} from './VideoCreateMenu'
import {RecordingSettings} from './RecordingSettings'
import {useUnsavedChanges} from '../../lib/use-unsaved-changes'
import {broadcastLabels} from './broadcast-labels'
import {Video} from 'lucide-react'
import './studio-schedule.css'
export function BroadcastListPage(){
 const {cmsApi,profile}=useAuth(),{locale}=useLocale(),t=broadcastLabels[locale],navigate=useNavigate()
 const canWrite=hasPermission(profile,'cms:recordings:write')
 const [items,setItems]=useState<BroadcastView[]>([]),[cursor,setCursor]=useState<string|null>(null),[queryCursor,setQueryCursor]=useState<string>(),[reload,setReload]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState(false),[dirty,setDirty]=useState(false)
 const unsaved=useUnsavedChanges(dirty)
 const [sort,setSort]=useState<{key:'title'|'schedule'|'phase';direction:SortDirection}|null>(null)
 const sorted=sort?sortTableRows(items,item=>({title:item.title,schedule:replayDate(item).value??'',phase:item.phase})[sort.key],sort.direction,locale):items
 const header=(key:'title'|'schedule'|'phase',label:string)=><SortableColumnHeader direction={sort?.key===key?sort.direction:undefined} onSort={()=>setSort(current=>nextSort(current,key,'asc'))}>{label}</SortableColumnHeader>
 useEffect(()=>{const c=new AbortController();setLoading(true);void (async()=>{let next=queryCursor;const seen=new Set<string>();for(;;){const page=await cmsApi.listBroadcasts({cursor:next,limit:20,filter:'all',signal:c.signal});const items=page.items.filter(item=>['processing','archived'].includes(item.phase));if(c.signal.aborted||items.length||!page.nextCursor)return {...page,items};if(seen.has(page.nextCursor))throw new Error('Repeated broadcast cursor');seen.add(page.nextCursor);next=page.nextCursor}})().then(v=>{if(c.signal.aborted)return;const replays=v.items;setItems(current=>queryCursor?[...current,...replays.filter(item=>!current.some(old=>old.recordingId===item.recordingId))]:replays);setCursor(v.nextCursor);setError(false)}).catch(()=>{if(!c.signal.aborted)setError(true)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[cmsApi,queryCursor,reload])
 return <section className="page-stack cms-list-page recording-list-page">{unsaved.dialog}<h1 className="sr-only">{t.list}</h1><RecordingNavigation actions={<>{canWrite?<RecordingSettings onSaved={()=>setReload(v=>v+1)} onDirtyChange={setDirty} confirmDiscard={unsaved.confirmDiscard}/>:null}<VideoCreateMenu/></>}>
 {error?<p className="error-notice" role="alert">{t.error}<Button variant="outline" onPress={()=>setReload(v=>v+1)}>{t.reload}</Button></p>:null}
  <DataTableFrame className="cms-list-frame"><table className="data-table" aria-busy={loading}><thead><tr>{header('title',t.name)}{header('schedule',locale==='en'?'Date':'日期')}{header('phase',locale==='en'?'Status':'狀態')}{canWrite?<th data-sort-excluded="action">{t.actions}</th>:null}</tr></thead><tbody>{sorted.map(item=><tr key={item.recordingId}><td data-column-kind="primary"><Link className="studio-replay-content" to={`/content/broadcasts/${item.recordingId}`}><ReplayThumbnail item={item}/><span>{item.title}</span></Link></td><td><div className="studio-replay-date">{replayDate(item).value?<><time dateTime={replayDate(item).value!}>{new Date(replayDate(item).value!).toLocaleString(locale,{timeZone:'Asia/Taipei'})}</time><small>{replayDate(item).actual?(locale==='en'?'End requested':'結束要求時間'):t.schedule}</small></>:<span>{locale==='en'?'Date unavailable':'日期未提供'}</span>}</div></td><td><StatusBadge tone={item.phase==='archived'?'success':'neutral'}>{item.phase==='archived'?(locale==='en'?'Replay':'回放'):(locale==='en'?'Processing':'處理中')}</StatusBadge></td>{canWrite?<td><Button size="sm" variant="tertiary" onPress={()=>navigate(`/content/studio/scheduled?reuse=${item.recordingId}`)}>{t.reuse}</Button></td>:null}</tr>)}{!items.length&&!error&&!cursor?<tr><td colSpan={canWrite?4:3} className="empty-table-cell"><span role="status">{loading?t.loading:t.empty}</span></td></tr>:null}</tbody></table>{cursor?<div className="recording-list-footer"><Button variant="secondary" isDisabled={loading} isPending={loading} onPress={()=>setQueryCursor(cursor)}>{t.more}</Button></div>:null}</DataTableFrame>
 </RecordingNavigation></section>
}

function replayDate(item:BroadcastView){
 const ended=item.pendingCommand?.kind==='end'&&item.pendingCommand.status==='acknowledged'?item.pendingCommand.requestedAt:null
 return {value:ended??item.scheduledAt,actual:Boolean(ended)}
}
function ReplayThumbnail({item}:{item:BroadcastView}){
 const {cmsApi}=useAuth(),[url,setUrl]=useState('')
 useEffect(()=>{setUrl('');if(item.cover?.coverState!=='ready')return;const controller=new AbortController();let objectUrl='';void cmsApi.getBroadcastCoverContent(item.recordingId,undefined,controller.signal).then(blob=>{if(controller.signal.aborted)return;objectUrl=URL.createObjectURL(blob);setUrl(objectUrl)}).catch(()=>{});return()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)}},[cmsApi,item.recordingId,item.cover?.revision,item.cover?.coverState])
 return <span className="studio-replay-thumbnail" aria-hidden="true">{url?<img src={url} alt=""/>:<Video size={24}/>}</span>
}

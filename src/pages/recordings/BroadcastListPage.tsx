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
import {broadcastLabels,broadcastPhases} from './broadcast-labels'
export function BroadcastListPage(){
 const {cmsApi,profile}=useAuth(),{locale}=useLocale(),t=broadcastLabels[locale],phases=broadcastPhases[locale],navigate=useNavigate()
 const canWrite=hasPermission(profile,'cms:recordings:write')
 const [items,setItems]=useState<BroadcastView[]>([]),[cursor,setCursor]=useState<string|null>(null),[queryCursor,setQueryCursor]=useState<string>(),[reload,setReload]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState(false),[dirty,setDirty]=useState(false)
 const unsaved=useUnsavedChanges(dirty)
 const [sort,setSort]=useState<{key:'title'|'schedule'|'phase';direction:SortDirection}|null>(null)
 const sorted=sort?sortTableRows(items,item=>({title:item.title,schedule:item.scheduledAt??'',phase:item.phase})[sort.key],sort.direction,locale):items
 const header=(key:'title'|'schedule'|'phase',label:string)=><SortableColumnHeader direction={sort?.key===key?sort.direction:undefined} onSort={()=>setSort(current=>nextSort(current,key,'asc'))}>{label}</SortableColumnHeader>
 useEffect(()=>{const c=new AbortController();setLoading(true);void (async()=>{let next=queryCursor;const seen=new Set<string>();for(;;){const page=await cmsApi.listBroadcasts({cursor:next,limit:20,filter:'all',signal:c.signal});const items=page.items.filter(item=>['processing','archived'].includes(item.phase));if(c.signal.aborted||items.length||!page.nextCursor)return {...page,items};if(seen.has(page.nextCursor))throw new Error('Repeated broadcast cursor');seen.add(page.nextCursor);next=page.nextCursor}})().then(v=>{if(c.signal.aborted)return;const replays=v.items;setItems(current=>queryCursor?[...current,...replays.filter(item=>!current.some(old=>old.recordingId===item.recordingId))]:replays);setCursor(v.nextCursor);setError(false)}).catch(()=>{if(!c.signal.aborted)setError(true)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[cmsApi,queryCursor,reload])
 return <section className="page-stack cms-list-page recording-list-page">{unsaved.dialog}<h1 className="sr-only">{t.list}</h1><RecordingNavigation actions={<>{canWrite?<RecordingSettings onSaved={()=>setReload(v=>v+1)} onDirtyChange={setDirty} confirmDiscard={unsaved.confirmDiscard}/>:null}<VideoCreateMenu/></>}>
 {error?<p className="error-notice" role="alert">{t.error}<Button variant="outline" onPress={()=>setReload(v=>v+1)}>{t.reload}</Button></p>:null}
  <DataTableFrame className="cms-list-frame"><table className="data-table" aria-busy={loading}><thead><tr>{header('title',t.name)}{header('schedule',t.schedule)}{header('phase',locale==='en'?'Status':'狀態')}{canWrite?<th data-sort-excluded="action">{t.actions}</th>:null}</tr></thead><tbody>{sorted.map(item=><tr key={item.recordingId}><td data-column-kind="primary"><Link to={`/content/broadcasts/${item.recordingId}`}>{item.title}</Link></td><td>{item.scheduledAt?new Date(item.scheduledAt).toLocaleString(locale,{timeZone:'Asia/Taipei'}):'—'}</td><td><StatusBadge tone={item.phase==='live'||item.phase==='end_pending'?'success':'neutral'}>{phases[item.phase]}</StatusBadge></td>{canWrite?<td><Button size="sm" variant="tertiary" onPress={()=>navigate(`/content/studio/scheduled?reuse=${item.recordingId}`)}>{t.reuse}</Button></td>:null}</tr>)}{!items.length&&!error&&!cursor?<tr><td colSpan={canWrite?4:3} className="empty-table-cell"><span role="status">{loading?t.loading:t.empty}</span></td></tr>:null}</tbody></table>{cursor?<div className="recording-list-footer"><Button variant="secondary" isDisabled={loading} isPending={loading} onPress={()=>setQueryCursor(cursor)}>{t.more}</Button></div>:null}</DataTableFrame>
 </RecordingNavigation></section>
}

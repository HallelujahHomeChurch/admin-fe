import {Button} from '@hallelujahhomechurch/ui'
import {HhcWebApiError,type StudioSource,type StudioBroadcast,type StudioSourceAssignment,type BroadcastSourceTargetInput} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useRef,useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {Link} from 'react-router-dom'
import {useLocale} from '../../preferences/locale-context'
import {studioLabels} from './studio-labels'
export function StudioEventSource({studio,disabled,onChanged,onDirtyChange}:{studio:StudioBroadcast;disabled:boolean;onChanged:()=>Promise<void>;onDirtyChange:(v:boolean)=>void}){
 const {cmsApi}=useAuth(),{locale}=useLocale(),t=studioLabels[locale]
 const [loading,setLoading]=useState(true),[readError,setReadError]=useState(false),[sources,setSources]=useState<StudioSource[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0)
 const intent=useRef<{kind:'assign';input:StudioSourceAssignment}|{kind:'prepare';id:string;input:BroadcastSourceTargetInput}|null>(null),pending=useRef(false),request=useRef<AbortController|null>(null)
 useEffect(()=>()=>request.current?.abort(),[])
 useEffect(()=>{onDirtyChange(busy||Boolean(intent.current));return()=>onDirtyChange(false)},[busy,error,onDirtyChange])
 useEffect(()=>{const c=new AbortController();setLoading(true);void cmsApi.listStudioSources(c.signal).then(v=>{if(!c.signal.aborted){setSources(v);setReadError(false)}}).catch(()=>{if(!c.signal.aborted)setReadError(true)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[cmsApi,reload,t.error,studio.broadcast.revision])
 const selected=sources.find(s=>s.id===studio.sourceId)
 const submit=async(id?:string)=>{
  if(pending.current||disabled)return
  if(!intent.current){const source=sources.find(s=>s.id===(id??studio.sourceId));if(!source)return;intent.current=id?{kind:'assign',input:{operationKey:crypto.randomUUID(),expectedRevision:studio.broadcast.revision,sourceId:id,expectedSourceRevision:source.revision}}:{kind:'prepare',id:source.id,input:{operationKey:crypto.randomUUID(),expectedRevision:studio.broadcast.revision,recordingId:studio.broadcast.recordingId,expectedSourceRevision:source.revision}}}
  const value=intent.current,c=new AbortController();request.current=c;pending.current=true;setBusy(true);setError('')
  try{if(value.kind==='assign')await cmsApi.assignStudioSource(studio.broadcast.recordingId,value.input,c.signal);else await cmsApi.prepareStudioSource(value.id,value.input,c.signal);if(c.signal.aborted)return;intent.current=null;await onChanged();setReload(v=>v+1)}catch(e){if(!c.signal.aborted){const terminal=e instanceof HhcWebApiError&&[400,401,403,404,409,412].includes(e.status);if(terminal)intent.current=null;setError(terminal?t.conflict:t.error)}}finally{pending.current=false;if(!c.signal.aborted)setBusy(false)}
 }
 return <section className="bulletin-editor-section"><h2>{t.key}</h2><div className="studio-source-selector"><label>{t.selectKey} <select value={studio.sourceId??''} disabled={disabled||busy||Boolean(intent.current)||studio.mode!=='scheduled'||Boolean(studio.broadcast.binding)} onChange={e=>void submit(e.target.value)}><option value="">{t.selectKey}</option>{sources.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label><span>{loading?t.loading:readError||!selected?t.unavailable:selected.inputBusy?t.occupied:selected.targetRecordingId?t.prepared:t.unassigned}</span>{!loading&&!readError&&selected?.targetRecordingId?<Link to={`/content/broadcasts/${selected.targetRecordingId}`}>{t.target}: {selected.targetRecordingId.slice(0,8)}</Link>:null}</div>
 {studio.mode==='scheduled'&&!studio.broadcast.binding&&selected?.targetRecordingId!==studio.broadcast.recordingId?<Button isDisabled={disabled||busy||loading||readError||Boolean(intent.current)||!selected?.configured||sources.some(s=>s.inputBusy)} onPress={()=>void submit()}>{t.prepare}</Button>:null}
 {error||readError||intent.current?<div role="alert" className="error-notice">{error||t.error}<Button isDisabled={disabled||busy} onPress={()=>intent.current?void submit():setReload(v=>v+1)}>{t.retry}</Button></div>:null}</section>
}

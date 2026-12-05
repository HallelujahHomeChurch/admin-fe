import {Button,Menu} from '@hallelujahhomechurch/ui'
import {HhcWebApiError,type StudioSource,type StudioBroadcast,type StudioSourceAssignment,type BroadcastSourceTargetInput} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useRef,useState,type ReactNode} from 'react'
import {useAuth} from '../../auth/auth-context'
import {StudioSourceSettings} from './StudioSourceSettings'
import {StudioKeyActions} from './StudioKeyActions'
import {ChevronDown} from 'lucide-react'
import {useLocale} from '../../preferences/locale-context'
import {studioLabels} from './studio-labels'
export function StudioEventSource({studio,disabled,onChanged,onDirtyChange,onSelectDirect,onInputBusy,children}:{children:(content:{controls:ReactNode;sourceNotices:ReactNode;settings:ReactNode})=>ReactNode;onInputBusy?:(busy:boolean)=>void;onSelectDirect?:(id:string)=>void;studio:StudioBroadcast;disabled:boolean;onChanged:()=>Promise<void>;onDirtyChange:(v:boolean)=>void}){
 const {cmsApi}=useAuth(),{locale}=useLocale(),t=studioLabels[locale],hasBinding=Boolean(studio.broadcast.binding)
 const [loading,setLoading]=useState(true),[readError,setReadError]=useState(false),[sources,setSources]=useState<StudioSource[]>([]),[childBusy,setChildBusy]=useState(false),[previewKeyBusy,setKeyBusy]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0)
 const [settingsCopyBusy,setSettingsCopyBusy]=useState(false)
 const keyBusy=previewKeyBusy||settingsCopyBusy
 const intent=useRef<{kind:'assign';input:StudioSourceAssignment}|{kind:'prepare';id:string;input:BroadcastSourceTargetInput}|null>(null),pending=useRef(false),request=useRef<AbortController|null>(null)
 useEffect(()=>()=>request.current?.abort(),[])
 useEffect(()=>{onDirtyChange(busy||childBusy||keyBusy||Boolean(intent.current));return()=>onDirtyChange(false)},[busy,childBusy,keyBusy,error,onDirtyChange])
 useEffect(()=>{const c=new AbortController();let timer=0;setLoading(true);void cmsApi.listStudioSources(c.signal).then(v=>{if(!c.signal.aborted){setSources(v);setReadError(false);const occupied=v.some(s=>s.inputBusy);onInputBusy?.(occupied);if(occupied&&!hasBinding)timer=window.setTimeout(()=>setReload(n=>n+1),5000)}}).catch(()=>{if(!c.signal.aborted)setReadError(true)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>{c.abort();window.clearTimeout(timer)}},[cmsApi,reload,t.error,studio.broadcast.recordingId,studio.sourceId,studio.broadcast.revision,hasBinding,onInputBusy])
 const selected=sources.find(s=>s.id===studio.sourceId)
 const submit=async(id?:string)=>{
  if(pending.current||disabled||childBusy||keyBusy)return
  if(!intent.current){const source=sources.find(s=>s.id===(id??studio.sourceId));if(!source)return;intent.current=id?{kind:'assign',input:{operationKey:crypto.randomUUID(),expectedRevision:studio.broadcast.revision,sourceId:id,expectedSourceRevision:source.revision}}:{kind:'prepare',id:source.id,input:{operationKey:crypto.randomUUID(),expectedRevision:studio.broadcast.revision,recordingId:studio.broadcast.recordingId,expectedSourceRevision:source.revision}}}
  const value=intent.current,c=new AbortController();request.current=c;pending.current=true;setBusy(true);setError('')
  try{if(value.kind==='assign')await cmsApi.assignStudioSource(studio.broadcast.recordingId,value.input,c.signal);else await cmsApi.prepareStudioSource(value.id,value.input,c.signal);if(c.signal.aborted)return;intent.current=null;await onChanged();setReload(v=>v+1)}catch(e){if(!c.signal.aborted){const terminal=e instanceof HhcWebApiError&&[400,401,403,404,409,412].includes(e.status);if(terminal)intent.current=null;setError(terminal?t.conflict:t.error)}}finally{pending.current=false;if(!c.signal.aborted)setBusy(false)}
 }
 const sourceName=selected?.name??(loading?t.loading:'—')
 const sourceNotices=<>
 {loading||readError||!selected?<span role="status" className={loading&&!readError?'sr-only':undefined}>{loading?t.loading:t.unavailable}</span>:null}
 {studio.mode==='scheduled'&&!studio.broadcast.binding&&selected?.targetRecordingId!==studio.broadcast.recordingId?<Button isDisabled={disabled||busy||childBusy||keyBusy||loading||readError||Boolean(intent.current)||!selected?.configured||sources.some(s=>s.inputBusy)} onPress={()=>void submit()}>{t.prepare}</Button>:null}
 {error||readError||intent.current?<div role="alert" className="error-notice">{error||t.error}<Button isDisabled={busy||(disabled&&intent.current!==null)} onPress={()=>intent.current?void submit():setReload(v=>v+1)}>{t.retry}</Button></div>:null}</>
 return <StudioSourceSettings onBusyChange={setChildBusy} onChanged={()=>setReload(v=>v+1)} trigger={open=>{
  const picker=<Menu label={t.selectKey} trigger={<Button variant="secondary" aria-label={`${t.key}: ${sourceName}`} isDisabled={busy||childBusy||keyBusy||Boolean(intent.current)}><span className="studio-key-name"><span className="studio-key-prefix">{t.key}: </span>{sourceName}</span><ChevronDown size={16} aria-hidden="true"/></Button>} items={[{id:'create',label:t.newKey,isDisabled:disabled},{id:'manage',label:t.manageKeys},...sources.map(s=>({id:s.id,label:s.name,isDisabled:disabled||studio.mode==='legacy'||Boolean(studio.broadcast.binding)||s.id===studio.sourceId}))]} onAction={id=>id==='create'?open(true):id==='manage'?open():studio.mode==='direct'?onSelectDirect?.(String(id)):void submit(String(id))}/>
  const actionsDisabled=disabled||busy||childBusy||Boolean(intent.current)
  const controls=<section className="studio-key-control" aria-label={t.key}>{picker}
   {selected&&<StudioKeyActions key={selected.id} source={selected} disabled={actionsDisabled||settingsCopyBusy} onChanged={()=>setReload(v=>v+1)} onBusyChange={setKeyBusy}/>}
  </section>
  const settings=<section className="studio-settings-source">
   <h2>{t.key}</h2><div className="studio-settings-key">{picker}<span aria-hidden="true">••••••••</span>
    {selected&&<StudioKeyActions key={selected.id} copyOnly source={selected} disabled={actionsDisabled||previewKeyBusy} onBusyChange={setSettingsCopyBusy}/>}
   </div>
  </section>
  return children({controls,sourceNotices,settings})
 }}/>
}

import {AlertDialog,Button,Input,Label,Modal,TextField} from '@hallelujahhomechurch/ui'
import {HhcWebApiError,type StudioSource,type StudioSourceInput,type BroadcastView} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useRef,useState,type ReactNode} from 'react'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {Link} from 'react-router-dom'
import {useLocale} from '../../preferences/locale-context'
import {studioLabels} from './studio-labels'

import {Pencil,RotateCw,Trash2} from 'lucide-react'
import {broadcastPhases} from './broadcast-labels'
import './studio-keys.css'

import {newKey} from './studio-key'

export function StudioSourceSettings({onBusyChange,onChanged,trigger}:{trigger?:(open:(create?:boolean)=>void)=>ReactNode;onBusyChange?:(busy:boolean)=>void;onChanged?:()=>void}){
 const {cmsApi,profile}=useAuth(),{locale}=useLocale(),t=studioLabels[locale]
 const canWrite=hasPermission(profile,'cms:recordings:write')
 const [creating,setCreating]=useState(false),[completed,setCompleted]=useState(false)
 const [editing,setEditing]=useState(''),[editName,setEditName]=useState(''),[open,setOpen]=useState(false),[sources,setSources]=useState<StudioSource[]>([]),[name,setName]=useState(''),[secret,setSecret]=useState(''),[copied,setCopied]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[loading,setLoading]=useState(false),[reload,setReload]=useState(0)
 const intent=useRef<{kind:'create'|'key'|'delete'|'rename';id:string;input:StudioSourceInput}|null>(null),pending=useRef(false),request=useRef<AbortController|null>(null)
 useEffect(()=>{onBusyChange?.(busy||Boolean(intent.current));return()=>onBusyChange?.(false)},[busy,error,onBusyChange])
 useEffect(()=>()=>request.current?.abort(),[])
 useEffect(()=>{if(!open||creating)return;const c=new AbortController();setLoading(true);void cmsApi.listStudioSources(c.signal).then(v=>{if(!c.signal.aborted){setSources(v);setError('')}}).catch(()=>{if(!c.signal.aborted)setError(t.error)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[cmsApi,open,creating,reload,t.error])
 const mutate=async(kind:'create'|'key'|'delete'|'rename',source?:StudioSource)=>{
  if(pending.current||!canWrite)return
  const value=intent.current??{kind,id:source?.id??'',input:{operationKey:crypto.randomUUID(),expectedRevision:source?.revision??0,...(kind==='create'?{name:name.trim()}:kind==='rename'?{name:editName.trim()}:{}),...(['create','key'].includes(kind)?{streamKey:newKey()}:{})}}
  intent.current=value;pending.current=true;setBusy(true);setError('');setSecret('');setCopied(false)
  const c=new AbortController();request.current=c
  try{
   if(value.kind==='create')await cmsApi.createStudioSource(value.input,c.signal)
   else if(value.kind==='key')await cmsApi.setStudioSourceKey(value.id,value.input,c.signal)
   else if(value.kind==='rename')await cmsApi.renameStudioSource(value.id,value.input,c.signal)
   else await cmsApi.deleteStudioSource(value.id,value.input,c.signal)
   if(c.signal.aborted)return
   setSecret(value.input.streamKey??'');setCompleted(value.kind==='create');setName('');setEditing('');intent.current=null;setReload(v=>v+1);onChanged?.()
  }catch(e){if(!c.signal.aborted){const conflict=e instanceof HhcWebApiError&&[400,401,403,404,409,412].includes(e.status);if(conflict)intent.current=null;setError(conflict?t.conflict:t.error)}}
  finally{pending.current=false;if(!c.signal.aborted)setBusy(false)}
 }
 const close=()=>{if(busy||intent.current)return;setOpen(false);setCompleted(false);setEditing('');setSecret('');setCopied(false);setName('');setError('')}
 return <>{trigger?trigger((create=false)=>{setCreating(create);setOpen(true)}):<Button variant="secondary" onPress={()=>{setCreating(false);setOpen(true)}}>{t.keys}</Button>}<Modal isOpen={open} onOpenChange={v=>{if(!v)close()}}><Modal.Backdrop><Modal.Container placement="center" className="modal-container studio-keys-container"><Modal.Dialog className="modal-dialog studio-keys-dialog"><Modal.Header><Modal.Heading>{creating?t.newKey:t.keys}</Modal.Heading></Modal.Header><Modal.Body>
  {loading&&!creating?<p role="status">{t.loading}</p>:null}
  {!creating?<ul className="studio-key-list">{sources.map(s=><li key={s.id}><div>{editing===s.id?<TextField value={editName} onChange={setEditName} isDisabled={busy||Boolean(intent.current)}><Label>{t.name}</Label><Input maxLength={100}/></TextField>:<strong>{s.name}</strong>}<span className="studio-key-suffix">…{s.suffix??'—'}</span><StudioKeyTarget source={s} blocked={busy||Boolean(intent.current)} onNavigate={close} reload={reload}/></div>{canWrite?<div className="studio-key-row-actions">{editing===s.id?<><Button size="sm" isDisabled={busy||Boolean(intent.current)||!editName.trim()} onPress={()=>void mutate('rename',s)}>{t.save}</Button><Button size="sm" variant="tertiary" isDisabled={busy||Boolean(intent.current)} onPress={()=>setEditing('')}>{t.cancel}</Button></>:<Button className="studio-icon-button" variant="tertiary" aria-label={t.rename} isDisabled={busy||Boolean(intent.current)} onPress={()=>{setEditing(s.id);setEditName(s.name)}}><Pencil size={18}><title>{t.rename}</title></Pencil></Button>}<AlertDialog title={t.rotate} description={t.rotateConfirm} confirmLabel={t.rotate} cancelLabel={t.cancel} trigger={<Button className="studio-icon-button" variant="tertiary" aria-label={t.rotate} isDisabled={busy||!s.canRotate||Boolean(intent.current)}><RotateCw size={18}><title>{t.rotate}</title></RotateCw></Button>} onConfirm={()=>mutate('key',s)}/><AlertDialog title={t.remove} description={t.removeConfirm} confirmLabel={t.remove} cancelLabel={t.cancel} trigger={<Button className="studio-icon-button" variant="tertiary" aria-label={t.remove} isDisabled={busy||s.inputBusy||Boolean(intent.current)}><Trash2 size={18}><title>{t.remove}</title></Trash2></Button>} onConfirm={()=>mutate('delete',s)}/></div>:null}</li>)}</ul>:null}
  {!creating&&!loading&&!error&&!sources.length?<p>{t.empty}</p>:null}
  {canWrite&&!creating?<Button isDisabled={busy||Boolean(intent.current)} onPress={()=>{setError('');setSecret('');setCopied(false);setCreating(true)}}>{t.newKey}</Button>:null}
  {canWrite&&creating&&!completed?<div className="studio-key-create"><TextField value={name} onChange={setName} isDisabled={busy||Boolean(intent.current)}><Label>{t.name}</Label><Input maxLength={100}/></TextField></div>:null}
  {completed?<p role="status">{locale==='en'?'Stream key created':locale==='zh-Hans'?'串流密钥已创建':'串流金鑰已建立'}</p>:null}
  {secret?<div className="studio-key-secret"><p className="form-hint">{t.once}</p><Button variant="secondary" onPress={()=>void navigator.clipboard.writeText(secret).then(()=>setCopied(true)).catch(()=>setError(t.error))}>{copied?t.copied:t.copy}</Button></div>:null}
  {error?<div role="alert" className="error-notice">{error}{intent.current?<Button isDisabled={busy} onPress={()=>void mutate(intent.current!.kind)}>{t.retry}</Button>:<Button onPress={()=>setReload(v=>v+1)}>{t.retry}</Button>}</div>:null}
 </Modal.Body><Modal.Footer><Button variant="tertiary" isDisabled={busy||Boolean(intent.current)} onPress={close}>{creating&&!completed?t.cancel:t.close}</Button>{canWrite&&creating&&!completed?<Button isDisabled={busy||Boolean(intent.current)||!name.trim()} onPress={()=>void mutate('create')}>{t.create}</Button>:null}</Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal></>
}

function StudioKeyTarget({source,blocked,onNavigate,reload}:{source:StudioSource;blocked:boolean;onNavigate:()=>void;reload:number}){
 const {cmsApi}=useAuth(),{locale}=useLocale(),t=studioLabels[locale]
 const [target,setTarget]=useState<BroadcastView|null>(null),[failed,setFailed]=useState(false)
 useEffect(()=>{
  setTarget(null);setFailed(false)
  if(!source.targetRecordingId)return
  const c=new AbortController()
  void cmsApi.getBroadcast(source.targetRecordingId,c.signal).then(value=>{if(!c.signal.aborted)setTarget(value)}).catch(()=>{if(!c.signal.aborted)setFailed(true)})
  return()=>c.abort()
 },[cmsApi,source.targetRecordingId,reload])
 return <div className="studio-key-target">
  <span>{source.inputBusy?t.occupied:!source.targetRecordingId?t.unassigned:failed?t.unavailable:target?broadcastPhases[locale][target.phase]:t.loading}</span>
  {source.targetRecordingId?<Link to={`/content/broadcasts/${source.targetRecordingId}`} aria-disabled={blocked} onClick={event=>{if(blocked)event.preventDefault();else onNavigate()}}>{t.target}{target?`: ${target.title}`:''}</Link>:null}
 </div>
}

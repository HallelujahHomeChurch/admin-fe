import {AlertDialog,Button,Input,Label,Modal,TextField} from '@hallelujahhomechurch/ui'
import {HhcWebApiError,type StudioSource,type StudioSourceInput} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useRef,useState,type ReactNode} from 'react'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {Link} from 'react-router-dom'
import {useLocale} from '../../preferences/locale-context'
import {studioLabels} from './studio-labels'

import {newKey} from './studio-key'

export function StudioSourceSettings({onBusyChange,onChanged,trigger}:{trigger?:(open:(create?:boolean)=>void)=>ReactNode;onBusyChange?:(busy:boolean)=>void;onChanged?:()=>void}){
 const {cmsApi,profile}=useAuth(),{locale}=useLocale(),t=studioLabels[locale]
 const canWrite=hasPermission(profile,'cms:recordings:write')
 const [creating,setCreating]=useState(false)
 const [editing,setEditing]=useState(''),[editName,setEditName]=useState(''),[open,setOpen]=useState(false),[sources,setSources]=useState<StudioSource[]>([]),[name,setName]=useState(''),[secret,setSecret]=useState(''),[copied,setCopied]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[loading,setLoading]=useState(false),[reload,setReload]=useState(0)
 const intent=useRef<{kind:'create'|'key'|'delete'|'rename';id:string;input:StudioSourceInput}|null>(null),pending=useRef(false),request=useRef<AbortController|null>(null)
 useEffect(()=>{onBusyChange?.(busy||Boolean(intent.current));return()=>onBusyChange?.(false)},[busy,error,onBusyChange])
 useEffect(()=>()=>request.current?.abort(),[])
 useEffect(()=>{if(!open)return;const c=new AbortController();setLoading(true);void cmsApi.listStudioSources(c.signal).then(v=>{if(!c.signal.aborted){setSources(v);setError('')}}).catch(()=>{if(!c.signal.aborted)setError(t.error)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[cmsApi,open,reload,t.error])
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
   setSecret(value.input.streamKey??'');setName('');setEditing('');intent.current=null;setReload(v=>v+1);onChanged?.()
  }catch(e){if(!c.signal.aborted){const conflict=e instanceof HhcWebApiError&&[400,401,403,404,409,412].includes(e.status);if(conflict)intent.current=null;setError(conflict?t.conflict:t.error)}}
  finally{pending.current=false;if(!c.signal.aborted)setBusy(false)}
 }
 const close=()=>{if(busy||intent.current)return;setOpen(false);setSecret('');setCopied(false);setName('');setError('')}
 return <>{trigger?trigger((create=false)=>{setCreating(create);setOpen(true)}):<Button variant="secondary" onPress={()=>setOpen(true)}>{t.keys}</Button>}<Modal isOpen={open} onOpenChange={v=>{if(!v)close()}}><Modal.Backdrop><Modal.Container placement="center" className="modal-container studio-keys-container"><Modal.Dialog className="modal-dialog studio-keys-dialog"><Modal.Header><Modal.Heading>{creating?t.newKey:t.keys}</Modal.Heading></Modal.Header><Modal.Body>
  {loading?<p role="status">{t.loading}</p>:null}
  {!creating?<ul className="studio-key-list">{sources.map(s=><li key={s.id}><div>{editing===s.id?<TextField value={editName} onChange={setEditName} isDisabled={busy||Boolean(intent.current)}><Label>{t.name}</Label><Input maxLength={100}/></TextField>:<strong>{s.name}</strong>}<span>…{s.suffix??'—'} · {s.inputBusy?t.occupied:s.targetRecordingId?t.prepared:t.unassigned}</span>{s.targetRecordingId?<Link to={`/content/broadcasts/${s.targetRecordingId}`} onClick={event=>{if(busy||intent.current)event.preventDefault();else close()}} aria-disabled={busy||Boolean(intent.current)}>{t.target}: {s.targetRecordingId.slice(0,8)}</Link>:null}</div>{canWrite?<div className="toolbar-actions">{editing===s.id?<><Button size="sm" isDisabled={busy||Boolean(intent.current)||!editName.trim()} onPress={()=>void mutate('rename',s)}>{t.save}</Button><Button size="sm" variant="tertiary" isDisabled={busy||Boolean(intent.current)} onPress={()=>setEditing('')}>{t.cancel}</Button></>:<Button size="sm" variant="tertiary" isDisabled={busy||Boolean(intent.current)} onPress={()=>{setEditing(s.id);setEditName(s.name)}}>{t.rename}</Button>}<AlertDialog title={t.rotate} description={t.rotateConfirm} confirmLabel={t.rotate} cancelLabel={t.cancel} trigger={<Button size="sm" variant="tertiary" isDisabled={busy||!s.canRotate||Boolean(intent.current)}>{t.rotate}</Button>} onConfirm={()=>mutate('key',s)}/><AlertDialog title={t.remove} description={t.removeConfirm} confirmLabel={t.remove} cancelLabel={t.cancel} trigger={<Button size="sm" variant="tertiary" isDisabled={busy||s.inputBusy||Boolean(intent.current)}>{t.remove}</Button>} onConfirm={()=>mutate('delete',s)}/></div>:null}</li>)}</ul>:null}
  {!loading&&!sources.length?<p>{t.empty}</p>:null}
  {canWrite&&!creating?<Button isDisabled={busy||Boolean(intent.current)} onPress={()=>setCreating(true)}>{t.newKey}</Button>:null}
  {canWrite&&creating?<div className="studio-key-create"><TextField value={name} onChange={setName} isDisabled={busy||Boolean(intent.current)}><Label>{t.name}</Label><Input maxLength={100}/></TextField><Button isDisabled={busy||Boolean(intent.current)||!name.trim()} onPress={()=>void mutate('create')}>{t.newKey}</Button></div>:null}
  {secret?<div className="studio-key-secret"><TextField value={secret} isReadOnly><Label>{t.key}</Label><Input type="password" autoComplete="off" className="sentry-mask" onFocus={e=>e.target.select()}/></TextField><Button variant="secondary" onPress={()=>void navigator.clipboard.writeText(secret).then(()=>setCopied(true)).catch(()=>setError(t.error))}>{copied?t.copied:t.copy}</Button><p className="form-hint">{t.once}</p></div>:null}
  {error?<div role="alert" className="error-notice">{error}{intent.current?<Button isDisabled={busy} onPress={()=>void mutate(intent.current!.kind)}>{t.retry}</Button>:<Button onPress={()=>setReload(v=>v+1)}>{t.retry}</Button>}</div>:null}
 </Modal.Body><Modal.Footer><Button variant="tertiary" isDisabled={busy||Boolean(intent.current)} onPress={close}>{creating?t.cancel:t.close}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal></>
}

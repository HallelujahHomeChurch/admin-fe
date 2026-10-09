import {Button, Input, Label, Modal, TextField} from '@hallelujahhomechurch/ui'
import {useEffect, useId, useRef, useState} from 'react'
import {LiveCoverSettingsEditor} from './LiveCoverSettingsEditor'
import {hasPermission} from '../../lib/access-control'
import {useAuth} from '../../auth/auth-context'
import {CmsApiError, type RecordingRetentionPolicy, type RecordingRetentionPreview} from '../../lib/cms-api'
import {useLocale} from '../../preferences/locale-context'

const labels={
 'zh-Hant':{title:'設定',section:'保留期限',days:'保留天數',preview:'預覽影響',confirm:'確認並套用',back:'修改天數',rule:'已刪除的影片無法恢復。',impact:'支錄影將到期並排程刪除',warning:'容量為估計值，處理中的影片以來源容量計算。刪除無法復原。此預覽有效 5 分鐘；確認時系統會重新檢查設定版本。',error:'操作未完成，請重試。',conflict:'設定或預覽已過期，請重新預覽。'},
 'zh-Hans':{title:'设置',section:'保留期限',days:'保留天数',preview:'预览影响',confirm:'确认并应用',back:'修改天数',rule:'已删除的视频无法恢复。',impact:'段录像将到期并安排删除',warning:'容量为估计值，处理中的视频以来源容量计算。删除无法恢复。此预览有效 5 分钟；确认时系统会重新检查设置版本。',error:'操作未完成，请重试。',conflict:'设置或预览已过期，请重新预览。'},
 en:{title:'Settings',section:'Retention',days:'Retention days',preview:'Preview impact',confirm:'Confirm and apply',back:'Change days',rule:'Deleted videos cannot be restored.',impact:'recordings will expire and be scheduled for deletion',warning:'Size is estimated; processing videos use source size. Deletion is irreversible. This preview is valid for 5 minutes; the setting revision is checked again on confirmation.',error:'The action did not finish. Please retry.',conflict:'The setting or preview has expired. Preview again.'},
}

export function RecordingSettings({onSaved,onDirtyChange,confirmDiscard}:{onSaved:()=>void;onDirtyChange?:(dirty:boolean)=>void;confirmDiscard?:(action:()=>void,dirty?:boolean)=>void}) {
 const {cmsApi,profile}=useAuth()
 const canPublish=hasPermission(profile??null,'cms:recordings:publish')&&hasPermission(profile??null,'cms:recordings:write')
 const hintId=useId()
 const [coverDirty,setCoverDirty]=useState(false)
 const {locale,messages}=useLocale()
 const t=labels[locale]
 const [open,setOpen]=useState(false)
 const [policy,setPolicy]=useState<RecordingRetentionPolicy|null>(null)
 const [days,setDays]=useState('30')
 const [preview,setPreview]=useState<RecordingRetentionPreview|null>(null)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const loadError=useRef(t.error)
 useEffect(()=>{loadError.current=t.error},[t.error])
 const key=useRef('')
 useEffect(()=>{
  if(!open)return
  const controller=new AbortController()
  setPolicy(null);setPreview(null);setError('')
  cmsApi.getRecordingRetentionPolicy(controller.signal).then(value=>{
   if(!controller.signal.aborted){setPolicy(value);setDays(String(value.retentionDays))}
  }).catch(()=>{if(!controller.signal.aborted)setError(loadError.current)})
  return()=>controller.abort()
 },[open,cmsApi])
 const dirty=open&&((policy!==null&&days!==String(policy.retentionDays))||coverDirty)
 useEffect(()=>{onDirtyChange?.(dirty)},[dirty,onDirtyChange])
 function close(){const action=()=>setOpen(false);if(confirmDiscard)confirmDiscard(action,dirty);else action()}
 const valid=Number.isInteger(Number(days))&&Number(days)>=1&&Number(days)<=365
 const submit=async()=>{
  if(busy||!valid||!policy)return
  setBusy(true);setError('')
  try{
   if(!preview){
    const value=await cmsApi.previewRecordingRetentionPolicy(Number(days))
    key.current=crypto.randomUUID();setPreview(value)
   }else{
    const saved=await cmsApi.updateRecordingRetentionPolicy({retentionDays:preview.retentionDays,expectedRevision:preview.revision,previewId:preview.previewId},key.current)
    setPolicy(saved);setDays(String(saved.retentionDays));setPreview(null);onSaved()
   }
  }catch(e){
   if(e instanceof CmsApiError&&e.status===409){setPreview(null);setError(t.conflict)}
   else setError(t.error)
  }finally{setBusy(false)}
 }
 return <>
  <Button variant="secondary" onPress={()=>setOpen(true)}>{t.title}</Button>
  <Modal isOpen={open} onOpenChange={value=>{if(!busy){if(value)setOpen(true);else close()}}}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
   <Modal.Header><Modal.Heading>{t.title}</Modal.Heading></Modal.Header>
   <Modal.Body className="modal-form-grid">
    <section className="recording-retention-settings"><h3>{t.section}</h3>
    <TextField isDisabled={!policy||busy||!!preview}><Label>{t.days}</Label><Input aria-describedby={hintId} type="number" min={1} max={365} step={1} value={days} onChange={e=>setDays(e.target.value)}/></TextField>
    <p id={hintId} className="form-hint">{t.rule}</p>
    {preview?<div role="status"><p>{preview.affectedCount.toLocaleString(locale)} {t.impact} ({(preview.affectedBytes/1e9).toLocaleString(locale,{maximumFractionDigits:2})} GB)</p><p>{t.warning}</p></div>:null}
    {busy?<p role="status">{messages.loading}</p>:null}
    {error?<p role="alert" className="error-notice">{error}</p>:null}
    <div className="modal-actions">
    {preview?<Button variant="secondary" isDisabled={busy} onPress={()=>{setPreview(null);setError('')}}>{t.back}</Button>:null}
    <Button isDisabled={!policy||!valid||busy} onPress={()=>void submit()}>{preview?t.confirm:t.preview}</Button>
    </div></section>
    {open?<LiveCoverSettingsEditor api={cmsApi} scope="defaults" disabled={!canPublish||busy} onDirtyChange={setCoverDirty}/>:null}
   </Modal.Body>
   <Modal.Footer className="modal-actions"><Button onPress={close} variant="tertiary" isDisabled={busy}>{messages.cancel}</Button></Modal.Footer>
  </Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
 </>
}

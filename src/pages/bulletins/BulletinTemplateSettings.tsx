import {Button,Input,Label,Modal,TextField} from '@hallelujahhomechurch/ui'
import {History,Settings} from 'lucide-react'
import {useEffect,useRef,useState} from 'react'
import type {BulletinTemplateSettings as SavedSettings,BulletinTemplateText,BulletinTemplateSettingsRevision} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {CmsApiError} from '../../lib/cms-api'
import {useLocale} from '../../preferences/locale-context'

const copy={
 'zh-Hant':{title:'共用封面設定',visionMission:'異象使命',visionFellowship:'團契行動',visionCommitment:'堅持理想',hint:'新轉換使用；既有週報維持原設定。',save:'儲存設定',saved:'已儲存',history:'版本紀錄',version:'版本',apply:'套用版本',reload:'重新載入',conflict:'設定已被更新，您的修改仍保留。重新載入後再核對。',load:'無法載入設定，請重試。',historyError:'無法載入版本紀錄，您的修改仍保留。',error:'無法儲存設定。請確認各欄為 1–64 個字，再重試。',empty:'沒有版本紀錄。'},
 'zh-Hans':{title:'共用封面设置',visionMission:'异象使命',visionFellowship:'团契行动',visionCommitment:'坚持理想',hint:'新转换使用；已有周报维持原设置。',save:'保存设置',saved:'已保存',history:'版本记录',version:'版本',apply:'应用版本',reload:'重新加载',conflict:'设置已被更新，您的修改仍保留。重新加载后再核对。',load:'无法加载设置，请重试。',historyError:'无法加载版本记录，您的修改仍保留。',error:'无法保存设置。请确认各栏为 1–64 个字，再重试。',empty:'没有版本记录。'},
 en:{title:'Shared cover settings',visionMission:'Vision and mission',visionFellowship:'Fellowship',visionCommitment:'Commitment',hint:'Used by new conversions. Existing bulletins keep their settings.',save:'Save settings',saved:'Saved',history:'Version history',version:'Version',apply:'Apply version',reload:'Reload',conflict:'Settings changed. Your edits are preserved. Reload to review the latest values.',load:'Could not load settings. Try again.',historyError:'Could not load history. Your edits are preserved.',error:'Could not save. Check that each value contains 1–64 characters and try again.',empty:'No version history.'},
}
const keys=['visionMission','visionFellowship','visionCommitment'] as const
const text=(value:BulletinTemplateText):BulletinTemplateText=>({visionMission:value.visionMission,visionFellowship:value.visionFellowship,visionCommitment:value.visionCommitment})
const empty={visionMission:'',visionFellowship:'',visionCommitment:''}

export function BulletinTemplateSettings({onDirtyChange,confirmDiscard}:{onDirtyChange:(dirty:boolean,busy:boolean)=>void;confirmDiscard:(action:()=>void,dirty?:boolean)=>void}) {
 const {cmsApi,profile}=useAuth(),{locale,messages}=useLocale(),c=copy[locale]
 const canWrite=hasPermission(profile,'cms:bulletins:write')
 const [open,setOpen]=useState(false),[saved,setSaved]=useState<SavedSettings|null>(null)
 const [values,setValues]=useState<BulletinTemplateText>(empty),[busy,setBusy]=useState(false)
 const [error,setError]=useState<'load'|'history'|'save'|'conflict'|null>(null)
 const [history,setHistory]=useState<BulletinTemplateSettingsRevision[]|null>(null),[loadingHistory,setLoadingHistory]=useState(false)
 const [reload,setReload]=useState(0),[justSaved,setJustSaved]=useState(false)
 const read=useRef<AbortController|null>(null),operation=useRef<AbortController|null>(null)
 const dirty=Boolean(open&&saved&&keys.some(key=>values[key]!==saved[key]))
 const valid=keys.every(key=>{const size=Array.from(values[key].trim()).length;return size>=1&&size<=64})
 useEffect(()=>{onDirtyChange(dirty,busy)},[dirty,busy,onDirtyChange])
 useEffect(()=>()=>operation.current?.abort(),[])
 useEffect(()=>{
  if(!open)return
  const controller=new AbortController();read.current=controller
  setSaved(null);setHistory(null);setLoadingHistory(false);setError(null);setJustSaved(false)
  cmsApi.getBulletinTemplateSettings(controller.signal).then(value=>{
   if(!controller.signal.aborted){setSaved(value);setValues(text(value))}
  }).catch(()=>{if(!controller.signal.aborted)setError('load')})
  return()=>{controller.abort();read.current?.abort()}
 },[open,reload,cmsApi])
 function close(){if(!operation.current)confirmDiscard(()=>setOpen(false),dirty)}
 function refresh(){if(!operation.current)confirmDiscard(()=>setReload(value=>value+1),dirty)}
 async function loadHistory(){
  if(loadingHistory||!saved||operation.current)return
  const controller=new AbortController();read.current=controller;setLoadingHistory(true);setError(null)
  try{const revisions=await cmsApi.listBulletinTemplateSettingsRevisions(controller.signal);if(!controller.signal.aborted)setHistory(revisions)}
  catch{if(!controller.signal.aborted)setError('history')}
  finally{if(!controller.signal.aborted)setLoadingHistory(false)}
 }
 async function save(){
  if(operation.current||!saved||!canWrite||!dirty||!valid)return
  const controller=new AbortController();operation.current=controller;setBusy(true);setError(null);setJustSaved(false)
  try{
   const result=await cmsApi.saveBulletinTemplateSettings(saved.version,text(values),controller.signal)
   if(!controller.signal.aborted){setSaved(result);setValues(text(result));setHistory(null);setJustSaved(true)}
  }catch(e){if(!controller.signal.aborted)setError(e instanceof CmsApiError&&e.status===412?'conflict':'save')}
  finally{if(operation.current===controller){operation.current=null;setBusy(false)}}
 }
 return <>
  <Button variant="secondary" className="mobile-icon-action" aria-label={c.title} onPress={()=>setOpen(true)}><Settings size={17} aria-hidden="true"/><span className="mobile-action-label">{c.title}</span></Button>
  <Modal isOpen={open} onOpenChange={value=>{if(value)setOpen(true);else close()}}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
   <Modal.Header><Modal.Heading>{c.title}</Modal.Heading></Modal.Header>
   <Modal.Body className="modal-form-grid">
    <p className="modal-copy">{c.hint}</p>
    {keys.map(key=><TextField key={key} isDisabled={!saved||busy||!canWrite} isRequired value={values[key]} onChange={value=>{setValues(previous=>({...previous,[key]:value}));setJustSaved(false)}}><Label>{c[key]}</Label><Input/></TextField>)}
    {!saved&&!error?<p role="status">{messages.loading}</p>:null}
    {error?<p role="alert" className="error-notice">{error==='conflict'?c.conflict:error==='load'?c.load:error==='history'?c.historyError:c.error}</p>:null}
    {error==='load'||error==='conflict'?<Button variant="secondary" isDisabled={busy} onPress={refresh}>{c.reload}</Button>:null}
    {justSaved?<p role="status">{c.saved}</p>:null}
    <Button variant="ghost" isPending={loadingHistory} isDisabled={!saved||busy} onPress={()=>void loadHistory()}><History size={16} aria-hidden="true"/>{c.history}</Button>
    {history?<section aria-label={c.history}>{history.length?<ul className="bulletin-template-history">{history.map(value=><li key={value.version}><div><strong>{c.version} {value.version}</strong><time dateTime={value.createdAt}>{new Date(value.createdAt).toLocaleString(locale)}</time></div>{canWrite?<Button size="sm" variant="secondary" aria-label={`${c.apply} ${value.version}`} isDisabled={busy} onPress={()=>{setValues(text(value));setError(null);setJustSaved(false)}}>{c.apply}</Button>:null}</li>)}</ul>:<p className="modal-copy">{c.empty}</p>}</section>:null}
   </Modal.Body>
   <Modal.Footer className="modal-actions"><Button variant="tertiary" isDisabled={busy} onPress={close}>{messages.cancel}</Button>{canWrite?<Button isPending={busy} isDisabled={!saved||!dirty||!valid||loadingHistory} onPress={()=>void save()}>{c.save}</Button>:null}</Modal.Footer>
  </Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
 </>
}

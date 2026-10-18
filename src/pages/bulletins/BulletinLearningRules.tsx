import {Button,Modal,StatusBadge} from '@hallelujahhomechurch/ui'
import type {BulletinLearningRule,BulletinLearningRuleDetail} from '@hallelujahhomechurch/hhc-web-client'
import {ArrowLeft,BookCheck} from 'lucide-react'
import {useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {CmsApiError} from '../../lib/cms-api'
import {tw2s} from '../../lib/zh-hans'
import {useLocale} from '../../preferences/locale-context'
import {useOnlineCopy} from './online-copy'
import './learning-rules.css'

const en={title:'Classification learning',hint:'Learns article categories from verified corrections for future drafts. Existing bulletins remain unchanged.',empty:'No confirmed corrections yet.',loading:'Loading…',more:'Load more',back:'All rules',close:'Close',reload:'Reload',disable:'Disable',restore:'Restore automatic use',sources:'Learning sources',superseded:'Replaced by confirmation',history:'Version history',version:'Version',issue:'Issue',count:'confirmed issues',pending:'Needs more evidence',active:'Automatic',conflicted:'Conflicting evidence',disabled:'Disabled',limited:'Automatic use requires consistent corrections from at least two issues.',conflict:'This rule changed. Reload before choosing again.',error:'Could not load the rules. Try again.',saveError:'Could not update the rule. Reload before choosing again.',historyError:'Rule updated, but its history could not be loaded. Reload to view it.'}
const hant:typeof en={title:'分類學習紀錄',hint:'學習已核對的文章分類修正，僅套用後續草稿；既有週報不變。',empty:'尚未累積已確認修正。',loading:'載入中…',more:'載入更多',back:'全部規則',close:'關閉',reload:'重新載入',disable:'停用',restore:'恢復自動套用',sources:'學習來源',superseded:'已由確認版本取代',history:'版本紀錄',version:'版本',issue:'期',count:'期已確認',pending:'待累積',active:'自動套用',conflicted:'判斷衝突',disabled:'已停用',limited:'至少兩期一致的修正，才會自動套用；衝突需人工核對。',conflict:'規則已被更新，請重新載入後再選擇。',error:'無法載入規則，請重試。',saveError:'無法更新規則，請重新載入後再選擇。',historyError:'規則已更新，但紀錄未能載入，請重新載入。'}
const hans=Object.fromEntries(Object.entries(hant).map(([key,value])=>[key,tw2s(value)])) as typeof en

export function BulletinLearningRules({onBusyChange}:{onBusyChange?:(busy:boolean)=>void}) {
 const {cmsApi,profile}=useAuth(),{locale}=useLocale(),labels=useOnlineCopy(),c=locale==='en'?en:locale==='zh-Hans'?hans:hant
 const canWrite=hasPermission(profile,'cms:bulletins:write')
 const [open,setOpen]=useState(false),[selected,setSelected]=useState(''),[reload,setReload]=useState(0)
 const [items,setItems]=useState<BulletinLearningRule[]>([]),[cursor,setCursor]=useState<string>()
 const [detail,setDetail]=useState<BulletinLearningRuleDetail|null>(null),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false)
 const [error,setError]=useState<'load'|'conflict'|'save'|'history'|null>(null)
 const read=useRef<AbortController|null>(null),operation=useRef<AbortController|null>(null)
 useEffect(()=>()=>{read.current?.abort();operation.current?.abort()},[])
 useEffect(()=>{onBusyChange?.(busy)},[busy,onBusyChange])
 useEffect(()=>()=>onBusyChange?.(false),[onBusyChange])
 useEffect(()=>{
  if(!open)return
  const controller=new AbortController();read.current=controller;setLoading(true);setError(null);setDetail(null)
  if(selected)void cmsApi.getBulletinLearningRule(selected,controller.signal).then(value=>{if(!controller.signal.aborted)setDetail(value)}).catch(()=>{if(!controller.signal.aborted)setError('load')}).finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  else void cmsApi.listBulletinLearningRules(undefined,controller.signal).then(value=>{if(!controller.signal.aborted){setItems(value.items);setCursor(value.nextCursor)}}).catch(()=>{if(!controller.signal.aborted)setError('load')}).finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return()=>controller.abort()
 },[cmsApi,open,selected,reload])
 function close(){if(!operation.current){read.current?.abort();setOpen(false)}}
 async function more(){
  if(loading||!cursor)return
  const controller=new AbortController();read.current?.abort();read.current=controller;setLoading(true);setError(null)
  try{const value=await cmsApi.listBulletinLearningRules(cursor,controller.signal);if(!controller.signal.aborted){setItems(old=>[...old,...value.items.filter(item=>!old.some(existing=>existing.signature===item.signature))]);setCursor(value.nextCursor)}}
  catch{if(!controller.signal.aborted)setError('load')}
  finally{if(!controller.signal.aborted)setLoading(false)}
 }
 async function control(enabled:boolean){
  if(!detail||!canWrite||operation.current||error==='conflict'||error==='save')return
  if(enabled&&(detail.rule.conflicted||detail.rule.confirmedIssues<2))return
  const controller=new AbortController();operation.current=controller;setBusy(true);setError(null)
  try{
   const rule=await cmsApi.setBulletinLearningRuleEnabled(detail.rule.signature,detail.rule.version,enabled,controller.signal)
   if(controller.signal.aborted)return
   setItems(old=>old.map(item=>item.signature===rule.signature?rule:item));setDetail({...detail,rule,revisions:[]})
   try{const latest=await cmsApi.getBulletinLearningRule(rule.signature,controller.signal);if(!controller.signal.aborted)setDetail(latest)}
   catch{if(!controller.signal.aborted)setError('history')}
  }catch(e){if(!controller.signal.aborted)setError(e instanceof CmsApiError&&e.status===412?'conflict':'save')}
  finally{if(operation.current===controller){operation.current=null;setBusy(false)}}
 }
 const badge=(rule:BulletinLearningRule)=><StatusBadge tone={rule.status==='active'?'success':rule.status==='conflicted'?'warning':'neutral'}>{c[rule.status]}</StatusBadge>
 return <>
  <Button variant="secondary" className="mobile-icon-action" aria-label={c.title} onPress={()=>{setSelected('');setItems([]);setCursor(undefined);setOpen(true)}}><BookCheck size={17} aria-hidden="true"/><span className="mobile-action-label">{c.title}</span></Button>
  <Modal isOpen={open} onOpenChange={value=>{if(!value)close()}}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container bulletin-learning-container" placement="center"><Modal.Dialog className="modal-dialog bulletin-learning-dialog">
   <Modal.Header><Modal.Heading>{c.title}</Modal.Heading></Modal.Header>
   <Modal.Body className="modal-form-grid">
    {selected?<Button size="sm" variant="ghost" isDisabled={busy} onPress={()=>{read.current?.abort();setSelected('')}}><ArrowLeft size={16} aria-hidden="true"/>{c.back}</Button>:<p className="modal-copy">{c.hint}</p>}
    {loading?<p role="status">{c.loading}</p>:null}
    {error?<p role="alert" className="error-notice">{error==='conflict'?c.conflict:error==='save'?c.saveError:error==='history'?c.historyError:c.error}</p>:null}
    {error?<Button variant="secondary" isDisabled={busy||loading} onPress={()=>setReload(value=>value+1)}>{c.reload}</Button>:null}
    {!selected?<>
     {!loading&&!error&&!items.length?<p className="modal-copy">{c.empty}</p>:null}
     <ul className="bulletin-learning-list">{items.map(rule=><li key={rule.signature}><div><Button variant="ghost" onPress={()=>{read.current?.abort();setSelected(rule.signature)}}>{rule.title}</Button><small>{rule.speaker} · {labels[rule.kind]}</small></div><div>{badge(rule)}<small>{rule.confirmedIssues} {c.count}</small></div></li>)}</ul>
     {cursor?<Button variant="secondary" isPending={loading} onPress={()=>void more()}>{c.more}</Button>:null}
    </>:detail?<>
     <section className="bulletin-learning-detail"><h3>{detail.rule.title}</h3><p>{detail.rule.speaker} · {labels[detail.rule.kind]}</p>{badge(detail.rule)}<p className="modal-copy">{detail.rule.confirmedIssues} {c.count} · {c.version} {detail.rule.version}</p></section>
     {detail.rule.conflicted||detail.rule.confirmedIssues<2?<p className="modal-copy">{c.limited}</p>:null}
     {canWrite?<div>{detail.rule.status!=='disabled'?<Button variant="secondary" isPending={busy} isDisabled={error==='conflict'||error==='save'} onPress={()=>void control(false)}>{c.disable}</Button>:!detail.rule.conflicted&&detail.rule.confirmedIssues>=2?<Button variant="secondary" isPending={busy} isDisabled={error==='conflict'||error==='save'} onPress={()=>void control(true)}>{c.restore}</Button>:null}</div>:null}
     <section><h3>{c.sources}</h3><ul className="bulletin-learning-list">{detail.examples.map(value=><li key={`${value.documentId}:${value.revision}:${value.componentId}`}><div><Link to={`/content/bulletins/${value.issueId}`}>{locale==='en'?`Issue ${value.issueNumber}`:`第 ${value.issueNumber} ${c.issue}`}</Link><small>{c.version} {value.revision} · PDF {value.sourcePage}</small>{'supersededByRevision' in value&&typeof value.supersededByRevision==='number'&&<small>{c.superseded} {value.supersededByRevision}</small>}</div><span>{labels[value.kind]}</span></li>)}</ul></section>
     <section><h3>{c.history}</h3><ul className="bulletin-learning-list">{detail.revisions.map(value=><li key={value.version}><div><span>{c.version} {value.version} · {c[value.status]} · {labels[value.kind]}</span><small>{value.createdBy}</small></div><time dateTime={value.createdAt}>{new Date(value.createdAt).toLocaleString(locale)}</time></li>)}</ul></section>
    </>:null}
   </Modal.Body>
   <Modal.Footer className="modal-actions"><Button variant="tertiary" isDisabled={busy} onPress={close}>{c.close}</Button></Modal.Footer>
  </Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
 </>
}

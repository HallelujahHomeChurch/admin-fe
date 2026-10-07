import {AlertDialog, Button} from '@hallelujahhomechurch/ui'
import {useEffect,useRef,useState} from 'react'
import type {DSRRequest,DSRWithdrawalOwner,DSRWithdrawalPreview,DSRWithdrawalInput} from '../lib/api'
import {tw2s} from '../lib/zh-hans'
import {dsrText} from './dsr-guidance'
const english={saved:'Saved withdrawal authority',previous:'Previous commands',title:'Withdraw a processing restriction',help:'The original case stays completed. This queues a separate withdrawal of this request’s restriction only. Other restrictions remain. Membership, roles, subscriptions, consent, files and old jobs are not restored.',owner:'Purpose',preview:'Preview withdrawal',active:'Active restrictions',evidence:'Private requester-authority evidence reference',confirm:'I verified the requester’s withdrawal and authority for this purpose.',queue:'Queue withdrawal',dialog:'Confirm withdrawal',cancel:'Cancel',retry:'Retry the original command with the same key; its previous delivery is uncertain.',unavailable:'Withdrawal is unavailable for the current restriction state; owner review is required.',error:'Preview failed. Reload the case and try again; no withdrawal was queued.',stale:'The case changed. Preview the latest case before submitting.',manual:'Subscriptions require fresh confirmation by the requester. Website content and unavailable owner evidence require manual review.',historical:'Execution results describe the recorded withdrawal, not a guarantee that no new restriction exists now.'}
const traditional={saved:'已保存的解除授權',previous:'歷次命令',title:'撤回資料處理限制',help:'原限制案件仍保持已完成。這會另排入此申請的限制解除，其他限制仍有效；不恢復會員、角色、訂閱、同意、檔案或舊工作。',owner:'用途',preview:'預覽限制解除',active:'有效限制筆數',evidence:'本人撤回要求與授權的受限證據參照',confirm:'我已核對本人撤回此用途限制的要求及身份／代理授權。',queue:'排入限制解除',dialog:'確認解除限制',cancel:'取消',retry:'原操作的投遞結果不明，會保留同一命令與識別重試。',unavailable:'目前限制狀態無法解除，需由資料負責人核對。',error:'無法取得預覽。請重新載入案件後再試；尚未排入解除。',stale:'案件已變更，請重新預覽最新狀態再送出。',manual:'訂閱需本人重新確認同意；網站內容及來源不足的限制需人工核對。',historical:'執行結果描述當時的解除紀錄，不表示現在沒有其他新限制。'}
export function DSRRestrictionWithdrawal({request,locale,onPreview,onQueue,onDirtyChange}:{onDirtyChange?:(dirty:boolean)=>void;request:DSRRequest;locale:string;onPreview:(owner:DSRWithdrawalOwner,version:number)=>Promise<DSRWithdrawalPreview>;onQueue:(input:DSRWithdrawalInput)=>Promise<boolean>}){
 const t=locale==='en'?english:traditional,common=dsrText(locale),label=(s:string)=>locale==='zh-Hans'?tw2s(s):s
 const owners=(['operations','website_watermark'] as const).filter(owner=>request.executions?.some(e=>e.owner===owner&&e.action==='restrict_processing'&&e.status==='succeeded')&&request.scope_targets?.includes(owner==='operations'?'membership':'personalized_bulletins'))
 const [owner,setOwner]=useState<DSRWithdrawalOwner>(owners[0]??'operations'),[preview,setPreview]=useState<DSRWithdrawalPreview|null>(null),[evidence,setEvidence]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(false)
 const dirty=Boolean(evidence||confirmed)
 useEffect(()=>{onDirtyChange?.(dirty)},[dirty,onDirtyChange])
 const generation=useRef(0)
 useEffect(()=>()=>{generation.current++},[request.id,request.version])
 const existing=request.executions?.find(e=>e.owner===owner&&e.action==='withdraw_restriction')
 const eligible=owners.includes(owner)&&(!existing||existing.status==='failed')
 const history=request.withdrawal_evidence?.find(item=>item.owner===owner)
 const evidenceValue=preview?.retry_original?(history?.current.evidence_ref??''):evidence
 const stale=preview!==null&&(preview.version!==request.version||preview.owner!==owner)
 async function load(){const attempt=++generation.current;setBusy(true);setError(false);setPreview(null);setConfirmed(false);try{const result=await onPreview(owner,request.version);if(attempt===generation.current)setPreview(result)}catch{if(attempt===generation.current)setError(true)}finally{setBusy(false)}}
 const valid=eligible&&preview?.can_submit&&!stale&&evidenceValue.trim().length>0&&confirmed
 async function submit(){if(!valid||!preview||busy)return;setBusy(true);try{const ok=await onQueue({version:preview.version,owner,expected_state:preview.state.stateToken,evidence_ref:evidenceValue.trim(),confirmed:true});setPreview(null);setConfirmed(false);if(ok)setEvidence('')}finally{setBusy(false)}}
 if(request.request_type!=='restrict_processing'||request.status!=='completed'||request.plan_version!==1)return null
 return <section className="form-stack"><h3>{label(t.title)}</h3><p>{label(t.help)}</p><p>{label(t.manual)}</p>
 {owners.length>0?<><label>{label(t.owner)}<select value={owner} disabled={busy} onChange={event=>{generation.current++;setOwner(event.target.value as DSRWithdrawalOwner);setPreview(null);setConfirmed(false)}}>{owners.map(value=><option key={value} value={value}>{common.owners[value]}</option>)}</select></label>
 {history?<section aria-label={label(t.saved)}><h4>{label(t.saved)}</h4><p>{history.current.evidence_ref}</p><p>{history.current.actor_id} · <time dateTime={history.current.recorded_at}>{history.current.recorded_at}</time></p>{history.previous.length>0?<details><summary>{label(t.previous)}</summary><ul>{history.previous.map(item=><li key={item.command_id}>{item.evidence_ref} · {item.actor_id} · <time dateTime={item.recorded_at}>{item.recorded_at}</time></li>)}</ul></details>:null}</section>:null}
 <Button variant="secondary" isDisabled={busy||!eligible} onPress={load}>{label(t.preview)}</Button>
 {error?<p role="alert">{label(t.error)}</p>:null}
 {stale?<p role="status">{label(t.stale)}</p>:null}
 {preview?(preview.retry_original?<p>{label(t.retry)}</p>:preview.can_submit?<p>{label(t.active)}: {preview.state.activeRestrictions}</p>:<p role="status">{label(t.unavailable)}</p>):null}
 <label>{label(t.evidence)}<input maxLength={500} value={evidenceValue} disabled={busy||preview?.retry_original} onChange={event=>setEvidence(event.target.value)}/></label>
 <label><input type="checkbox" checked={confirmed} disabled={busy||!preview?.can_submit||stale} onChange={event=>setConfirmed(event.target.checked)}/>{label(t.confirm)}</label>
 <AlertDialog trigger={<Button isDisabled={busy||!valid}>{label(t.queue)}</Button>} title={label(t.dialog)} description={`${common.owners[owner]} — ${label(t.help)}`} confirmLabel={label(t.dialog)} cancelLabel={label(t.cancel)} onConfirm={submit}/></>:null}
 <p>{label(t.historical)}</p></section>
}

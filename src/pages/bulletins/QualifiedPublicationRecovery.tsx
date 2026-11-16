import {createPortal} from 'react-dom'
import {Button,Modal} from '@hallelujahhomechurch/ui'
import {HhcWebApiError,type HhcWebClient,type OnlineBulletinRecoveryResult,type OnlineBulletinState,type OnlineBulletinRecoveryBlocker} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useRef,useState} from 'react'
import {usePublicationControlsCopy} from './publication-controls-copy'
import {useRecoveryQueryCopy} from './publication-recovery-query-copy'
import {acceptBulletinSnapshot} from './bulletin-durable-progress'
import {canCapturePublicationRecovery,capturePublicationRecovery,clearPublicationRecovery,publicationRecoveryScope,publicationRecoveryViewScope,readPublicationRecovery,recoveryBelongsToActorIssue,recoveryMatchesSource,recoveryReceiptMatches,storePublicationRecovery,type PendingPublicationRecovery} from './publication-recovery'
type RecoveryProps={actionContainer?:HTMLElement|null;accountId:string;state:OnlineBulletinState;canPublish:boolean;api:Pick<HhcWebClient,'recoverOnlineBulletinPublication'|'getOnlineBulletinState'>;showNewOperation?:boolean;disabled?:boolean;onRefresh:()=>void;onReview?:()=>void}
export function QualifiedPublicationRecovery(props:RecoveryProps){
 const {accountId,state}=props
 const scope=JSON.stringify([accountId,publicationRecoveryViewScope(state),props.canPublish===true,state.capabilities?.qualifiedDraftRecovery===true])
 return <Recovery key={scope} {...props}/>
}
function Recovery({actionContainer,accountId,state,canPublish,api,showNewOperation=false,disabled=false,onRefresh,onReview}:RecoveryProps){
 const c=usePublicationControlsCopy()
 const q=useRecoveryQueryCopy()
 const [pending,setPending]=useState(()=>readPublicationRecovery(accountId,state.issueId))
 const [capture,setCapture]=useState<PendingPublicationRecovery|null>(null),[busy,setBusy]=useState(false)
 const [message,setMessage]=useState<keyof typeof c|null>(null),[blockers,setBlockers]=useState<readonly OnlineBulletinRecoveryBlocker[]>([])
 const [receipt,setReceipt]=useState<OnlineBulletinRecoveryResult|null>(null)
 const [freshScope,setFreshScope]=useState<string|null>(null),[refreshing,setRefreshing]=useState(false),[refreshError,setRefreshError]=useState(false)
 const lock=useRef(false),mounted=useRef(true),controller=useRef<AbortController|null>(null)
 const currentRead=useRef<AbortController|null>(null),currentReadTimer=useRef<ReturnType<typeof setTimeout>|null>(null)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort();currentRead.current?.abort();if(currentReadTimer.current!==null)clearTimeout(currentReadTimer.current)}},[])
 const currentScope=publicationRecoveryScope(state)
 useEffect(()=>{setCapture(null)},[currentScope])
 useEffect(()=>{if(showNewOperation!==true||disabled)setCapture(null)},[showNewOperation,disabled])
 const enabled=canPublish===true&&Boolean(accountId)&&state.capabilities?.qualifiedDraftRecovery===true&&state.contentLocale==='zh-Hant'
 const eligible=canCapturePublicationRecovery(accountId,state)
 const owned=pending!==null&&pending!=='invalid'&&recoveryBelongsToActorIssue(pending,accountId,state.issueId)
 const matches=pending!==null&&pending!=='invalid'&&recoveryMatchesSource(pending,accountId,state)
 const canStartNew=showNewOperation===true&&eligible&&!pending&&(!receipt||freshScope===publicationRecoveryScope(state))
 async function readCurrent(){
  const active=new AbortController();currentRead.current?.abort();currentRead.current=active
  setFreshScope(null);setRefreshError(false);setRefreshing(true)
  const timer=setTimeout(()=>active.abort(),15000);currentReadTimer.current=timer
  try{
   const fresh=await api.getOnlineBulletinState({issueId:state.issueId,series:'general',contentLocale:'zh-Hant'},active.signal)
   if(!mounted.current||currentRead.current!==active)return
   if(active.signal.aborted||fresh.issueId!==state.issueId||fresh.series!=='general'||fresh.contentLocale!=='zh-Hant'||acceptBulletinSnapshot(state,fresh)!==fresh){setRefreshError(true);return}
   if(canCapturePublicationRecovery(accountId,fresh))setFreshScope(publicationRecoveryScope(fresh))
  }catch{if(mounted.current&&currentRead.current===active)setRefreshError(true)}
  finally{clearTimeout(timer);if(currentRead.current===active){currentRead.current=null;currentReadTimer.current=null;if(mounted.current)setRefreshing(false)}}
 }
 async function refreshStatus(){
  onRefresh()
  if(!receipt||lock.current)return
  lock.current=true;setBusy(true)
  try{await readCurrent()}finally{lock.current=false;if(mounted.current)setBusy(false)}
 }
 async function submit(request:PendingPublicationRecovery,replay=false){
  if(lock.current||!enabled||!recoveryBelongsToActorIssue(request,accountId,state.issueId)||!replay&&(disabled||request.onlineVersion!==state.version||!canStartNew||!recoveryMatchesSource(request,accountId,state))){setMessage('recoveryScopeChanged');return}
  if(!replay&&!storePublicationRecovery(request)){setMessage('recoveryStorage');return}
  if(!replay){setReceipt(null);setFreshScope(null);setRefreshError(false)}
  setPending(request);setCapture(null);lock.current=true;setBusy(true);setMessage(null);setBlockers([])
  const active=new AbortController();controller.current=active
  try{
   const result=await api.recoverOnlineBulletinPublication({issueId:request.issueId,series:'general',contentLocale:'zh-Hant'},request.onlineVersion,{canonicalVersion:request.canonicalVersion,revision:request.revision,layoutValidationHash:request.layoutValidationHash},request.key,active.signal)
   if(!mounted.current||active.signal.aborted)return
   if(!recoveryReceiptMatches(request,result)){setMessage('recoveryMismatch');return}
   clearPublicationRecovery(accountId,state.issueId);setPending(null);setReceipt(result);setMessage(result.replayed?'recoveryHistorical':'recoveryRecorded');onRefresh()
   await readCurrent()
  }catch(error){
   if(!mounted.current||active.signal.aborted)return
   if(error instanceof HhcWebApiError&&error.code==='recovery_blocked'){
    setBlockers(error.blockers??[]);setMessage('recoveryBlocked')
    // A failed reconciliation must retain the original key and complete input.
    // It cannot silently turn an unresolved earlier operation into a new one.
    if(!replay&&error.blockers?.length){clearPublicationRecovery(accountId,state.issueId);setPending(null)}
   }else if(error instanceof HhcWebApiError&&[401,403,404].includes(error.status)){setMessage('recoveryDenied')}
   else setMessage('recoveryUnknown')
  }finally{lock.current=false;if(mounted.current)setBusy(false)}
 }
 const newAction=(<Button size="sm" variant="outline" isDisabled={disabled||busy||blockers.length>0} onPress={()=>setCapture(capturePublicationRecovery(accountId,state))}>{c.recoveryAction}</Button>)
 if(!enabled&&!pending)return null
 return <section className="cms-file-status-hint" aria-label={c.recoveryTitle}>
  {pending==='invalid'?<p role="status">{q.invalidRequest}</p>:pending&&owned?<><p role="status">{!enabled?c.recoveryDenied:message?c[message]:matches?c.recoveryUnknown:c.recoveryScopeChanged}</p><p>{q.originalHint}</p>{enabled&&<Button size="sm" variant="outline" isDisabled={busy} onPress={()=>void submit(pending,true)}>{q.confirmOriginal}</Button>}</>:pending?<p role="status">{c.recoveryDenied}</p>:enabled&&canStartNew&&(actionContainer?createPortal(newAction,actionContainer):newAction)}
  {message&&!pending&&<p role="status">{c[message]}</p>}
  {blockers.length>0&&<ul>{blockers.map(blocker=><li key={blocker}>{c[blocker]??c.recoveryBlocked}</li>)}</ul>}
  {refreshing&&<p role="status">{q.refreshingCurrent}</p>}
  {refreshError&&<p role="status">{q.currentRefreshFailed}</p>}
  {(pending||message||blockers.length>0)&&<div className="cms-locale-actions"><Button size="sm" variant="outline" isDisabled={busy} onPress={()=>void refreshStatus()}>{c.recoveryRefresh}</Button>{onReview&&<Button size="sm" variant="outline" isDisabled={busy} onPress={onReview}>{c.recoveryReview}</Button>}</div>}
  <Modal isOpen={Boolean(capture)} onOpenChange={open=>{if(!open&&!busy)setCapture(null)}}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog"><Modal.Header><Modal.Heading>{c.recoveryTitle}</Modal.Heading></Modal.Header><Modal.Body><p>{c.recoveryHint}</p></Modal.Body><Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary">{c.recoveryReview}</Button><Button isDisabled={disabled||!canStartNew} isPending={busy} onPress={()=>capture&&void submit(capture)}>{c.recoveryConfirm}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
 </section>
}

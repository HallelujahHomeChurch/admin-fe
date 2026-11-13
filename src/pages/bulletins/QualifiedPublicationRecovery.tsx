import {Button,Modal} from '@hallelujahhomechurch/ui'
import {HhcWebApiError,type HhcWebClient,type OnlineBulletinRecoveryResult,type OnlineBulletinState,type OnlineBulletinRecoveryBlocker} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useRef,useState} from 'react'
import {usePublicationControlsCopy} from './publication-controls-copy'
import {canCapturePublicationRecovery,capturePublicationRecovery,clearPublicationRecovery,readPublicationRecovery,recoveryMatchesSource,recoveryReceiptMatches,storePublicationRecovery,type PendingPublicationRecovery} from './publication-recovery'
type RecoveryProps={accountId:string;state:OnlineBulletinState;api:Pick<HhcWebClient,'recoverOnlineBulletinPublication'>;disabled?:boolean;onRefresh:()=>void;onReview?:()=>void}
export function QualifiedPublicationRecovery(props:RecoveryProps){
 const {accountId,state}=props
 const scope=JSON.stringify([accountId,state.issueId,state.documentId,state.canonicalVersion,state.local?.revision,state.production?.sourceIdentity??state.local?.document.sourceAssetChecksum,state.local?.document.layoutManifest.layoutValidationHash])
 return <Recovery key={scope} {...props}/>
}
function Recovery({accountId,state,api,disabled=false,onRefresh,onReview}:RecoveryProps){
 const c=usePublicationControlsCopy()
 const [pending,setPending]=useState(()=>readPublicationRecovery(accountId,state.issueId))
 const [capture,setCapture]=useState<PendingPublicationRecovery|null>(null),[busy,setBusy]=useState(false)
 const [message,setMessage]=useState<keyof typeof c|null>(null),[blockers,setBlockers]=useState<readonly OnlineBulletinRecoveryBlocker[]>([])
 const [receipt,setReceipt]=useState<OnlineBulletinRecoveryResult|null>(null)
 const lock=useRef(false),mounted=useRef(true),controller=useRef<AbortController|null>(null)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort()}},[])
 const enabled=state.capabilities?.qualifiedDraftRecovery===true&&state.contentLocale==='zh-Hant'
 const eligible=canCapturePublicationRecovery(accountId,state)
 const matches=pending!==null&&pending!=='invalid'&&recoveryMatchesSource(pending,accountId,state)
 async function submit(request:PendingPublicationRecovery,replay=false){
  if(lock.current||disabled||!enabled||!recoveryMatchesSource(request,accountId,state)||!replay&&state.version!==request.onlineVersion){setMessage('recoveryScopeChanged');return}
  if(!replay&&!storePublicationRecovery(request)){setMessage('recoveryStorage');return}
  setPending(request);setCapture(null);lock.current=true;setBusy(true);setMessage(null);setBlockers([])
  const active=new AbortController();controller.current=active
  try{
   const result=await api.recoverOnlineBulletinPublication({issueId:request.issueId,series:'general',contentLocale:'zh-Hant'},request.onlineVersion,{canonicalVersion:request.canonicalVersion,revision:request.revision,layoutValidationHash:request.layoutValidationHash},request.key,active.signal)
   if(!mounted.current||active.signal.aborted)return
   if(!recoveryReceiptMatches(request,result)){setMessage('recoveryMismatch');return}
   clearPublicationRecovery(accountId,state.issueId);setPending(null);setReceipt(result);setMessage(result.replayed?'recoveryHistorical':'recoveryRecorded');onRefresh()
  }catch(error){
   if(!mounted.current||active.signal.aborted)return
   if(error instanceof HhcWebApiError&&error.code==='recovery_blocked'){
    setBlockers(error.blockers??[]);setMessage('recoveryBlocked')
    if(error.blockers?.length){clearPublicationRecovery(accountId,state.issueId);setPending(null)}
   }else if(error instanceof HhcWebApiError&&[401,403,404].includes(error.status)){setMessage('recoveryDenied')}
   else setMessage('recoveryUnknown')
  }finally{lock.current=false;if(mounted.current)setBusy(false)}
 }
 if(!enabled&&!pending)return null
 return <section className="cms-file-status-hint" aria-label={c.recoveryTitle}>
  {pending&&!matches?<p role="status">{c.recoveryScopeChanged}</p>:pending?<><p role="status">{message?c[message]:c.recoveryUnknown}</p>{enabled&&message!=='recoveryMismatch'&&<Button size="sm" variant="outline" isDisabled={disabled||busy} onPress={()=>void submit(pending,true)}>{c.recoveryReplay}</Button>}</>:enabled&&eligible&&!receipt&&<Button size="sm" variant="outline" isDisabled={disabled||busy||blockers.length>0} onPress={()=>setCapture(capturePublicationRecovery(accountId,state))}>{c.recoveryAction}</Button>}
  {message&&!pending&&<p role="status">{c[message]}</p>}
  {blockers.length>0&&<ul>{blockers.map(blocker=><li key={blocker}>{c[blocker]??c.recoveryBlocked}</li>)}</ul>}
  {receipt&&<p>{c.recoveryReceipt}: <code>{receipt.receipt.id}</code> <time dateTime={receipt.receipt.createdAt}>{receipt.receipt.createdAt}</time></p>}
  {(pending||message||blockers.length>0)&&<div className="cms-locale-actions"><Button size="sm" variant="outline" isDisabled={busy} onPress={onRefresh}>{c.recoveryRefresh}</Button>{onReview&&<Button size="sm" variant="outline" isDisabled={busy} onPress={onReview}>{c.recoveryReview}</Button>}</div>}
  <Modal isOpen={Boolean(capture)} onOpenChange={open=>{if(!open&&!busy)setCapture(null)}}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog"><Modal.Header><Modal.Heading>{c.recoveryTitle}</Modal.Heading></Modal.Header><Modal.Body><p>{c.recoveryHint}</p></Modal.Body><Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary">{c.recoveryReview}</Button><Button isPending={busy} onPress={()=>capture&&void submit(capture)}>{c.recoveryConfirm}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
 </section>
}

import {Button,Modal} from '@hallelujahhomechurch/ui'
import {HhcWebApiError,type HhcWebClient,type OnlineBulletinState,type OnlineBulletinSimplifiedRecoveryResult,type OnlineBulletinSimplifiedRecoveryBlocker} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useRef,useState} from 'react'
import {acceptBulletinSnapshot} from './bulletin-durable-progress'
import {qualifiedSimplifiedRecoveryInput,captureSimplifiedRecovery,readSimplifiedRecovery,storeSimplifiedRecovery,clearSimplifiedRecovery,simplifiedRecoveryMatches,simplifiedRecoveryScope,simplifiedReceiptMatches,type PendingSimplifiedRecovery} from './simplified-publication-recovery'
import {usePublicationJourneyCopy,usePublicationJourneyLabels} from './publication-journey-copy'
type Props={accountId:string;state:OnlineBulletinState;source?:OnlineBulletinState|null;canPublish:boolean;showNewOperation?:boolean;disabled?:boolean;api:Pick<HhcWebClient,'getOnlineBulletinState'|'recoverSimplifiedOnlineBulletinPublication'>;onRefresh:()=>void}
export function QualifiedSimplifiedPublicationRecovery(props:Props){return <Recovery key={JSON.stringify([props.accountId,props.state.issueId,props.state.series,props.state.contentLocale,props.canPublish===true])} {...props}/>}
function Recovery({accountId,state,source,canPublish,showNewOperation=false,disabled=false,api,onRefresh}:Props){
 const label=usePublicationJourneyLabels(),c=usePublicationJourneyCopy(),[pending,setPending]=useState(()=>readSimplifiedRecovery(accountId,state.issueId)),[capture,setCapture]=useState<PendingSimplifiedRecovery|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState<keyof typeof c|null>(null),[receipt,setReceipt]=useState<OnlineBulletinSimplifiedRecoveryResult|null>(null),[blockers,setBlockers]=useState<readonly OnlineBulletinSimplifiedRecoveryBlocker[]>([])
 const lock=useRef(false),mounted=useRef(true),active=useRef<AbortController|null>(null)
 const scope=simplifiedRecoveryScope(state,source),scopeNow=useRef(scope);scopeNow.current=scope
 const permitted=canPublish===true&&Boolean(accountId)&&state.series==='general'&&state.contentLocale==='zh-Hans'
 const newEnabled=permitted&&showNewOperation&&state.capabilities?.simplifiedPublicationRecovery===true&&!disabled&&!pending&&Boolean(source&&qualifiedSimplifiedRecoveryInput(accountId,state,source))
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;active.current?.abort()}},[])
 useEffect(()=>{setCapture(null);active.current?.abort()},[scope])
 useEffect(()=>{if(disabled||!showNewOperation)setCapture(null)},[disabled,showNewOperation])
 async function check(){
  if(lock.current||!newEnabled)return
  lock.current=true;setBusy(true);setMessage(null);setBlockers([])
  const controller=new AbortController();active.current=controller;const requestedScope=scope
  const timer=setTimeout(()=>controller.abort(),15000)
  try{
   const [target,freshSource]=await Promise.all([api.getOnlineBulletinState({issueId:state.issueId,series:'general',contentLocale:'zh-Hans'},controller.signal),api.getOnlineBulletinState({issueId:state.issueId,series:'general',contentLocale:'zh-Hant'},controller.signal)])
   if(!mounted.current||active.current!==controller)return
   if(controller.signal.aborted||scopeNow.current!==requestedScope||!source||target.issueId!==state.issueId||target.series!=='general'||target.contentLocale!=='zh-Hans'||freshSource.issueId!==state.issueId||freshSource.series!=='general'||freshSource.contentLocale!=='zh-Hant'||acceptBulletinSnapshot(state,target)!==target||acceptBulletinSnapshot(source,freshSource)!==freshSource||simplifiedRecoveryScope(target,freshSource)!==requestedScope){setMessage('changed');onRefresh();return}
   const packet=captureSimplifiedRecovery(accountId,target,freshSource)
   if(packet)setCapture(packet);else setMessage('blocked')
  }catch{if(mounted.current)setMessage('changed')}
  finally{clearTimeout(timer);lock.current=false;if(mounted.current)setBusy(false)}
 }
 async function submit(packet:PendingSimplifiedRecovery,replay=false){
  if(lock.current||!permitted||packet.actor!==accountId||packet.issueId!==state.issueId||packet.locale!=='zh-Hans'||!replay&&(!newEnabled||!source||!simplifiedRecoveryMatches(packet,accountId,state,source))){setCapture(null);setMessage('changed');return}
  if(!replay&&!storeSimplifiedRecovery(packet)){setMessage('storage');setCapture(null);return}
  setPending(packet);setCapture(null);setReceipt(null);lock.current=true;setBusy(true);setMessage(null);setBlockers([])
  const controller=new AbortController();active.current=controller
  const timer=setTimeout(()=>controller.abort(),15000)
  try{
   const result=await api.recoverSimplifiedOnlineBulletinPublication({issueId:packet.issueId,series:'general',contentLocale:'zh-Hans'},packet.targetVersion,packet.input,packet.key,controller.signal)
   if(!mounted.current||active.current!==controller)return
   if(controller.signal.aborted){setMessage('unknownResult');return}
   if(!simplifiedReceiptMatches(packet,result)){setMessage('mismatch');return}
   clearSimplifiedRecovery(accountId,state.issueId)
   // A storage failure retains the original operation and cannot unlock another grant.
   setPending(readSimplifiedRecovery(accountId,state.issueId));setReceipt(result);setMessage('recorded');onRefresh()
  }catch(error){
   if(!mounted.current)return
   if(error instanceof HhcWebApiError&&[401,403].includes(error.status))setMessage('denied')
   else if(error instanceof HhcWebApiError&&(error.status===412||error.status===409&&error.code==='recovery_blocked'&&Boolean(error.simplifiedRecoveryBlockers?.length))){setBlockers(error.simplifiedRecoveryBlockers??[]);clearSimplifiedRecovery(accountId,state.issueId);setPending(readSimplifiedRecovery(accountId,state.issueId));setMessage('blocked');onRefresh()}
   else setMessage('unknownResult')
  }finally{clearTimeout(timer);lock.current=false;if(mounted.current)setBusy(false)}
 }
 if(!permitted)return null
 if(!pending&&!newEnabled&&!receipt&&!message)return null
 return <section className="cms-file-status-hint simplified-publication-recovery" aria-label={c.recover}>
  {pending==='invalid'?<p role="status">{c.invalid}</p>:pending?<><p role="status">{message?c[message]:c.unknownResult}</p><p>{c.originalHint}</p><Button size="sm" variant="outline" isDisabled={busy} onPress={()=>void submit(pending,true)}>{c.original}</Button></>:newEnabled&&<Button size="sm" variant="outline" isDisabled={busy} onPress={()=>void check()}>{c.check}</Button>}
  {busy&&<p role="status">{c.checking}</p>}{message&&!pending&&<p role="status">{c[message]}</p>}
  {blockers.length>0&&<ul>{blockers.map(b=><li key={b}>{label(b)} · <code>{b}</code></li>)}</ul>}
  {receipt&&<p>{c.receipt}: <code>{receipt.receipt.id}</code> · {c.authorization}: <code>{receipt.receipt.authorizationId}</code> · <time dateTime={receipt.receipt.createdAt}>{receipt.receipt.createdAt}</time></p>}
  <Button size="sm" variant="outline" isDisabled={busy} onPress={onRefresh}>{c.refresh}</Button>
  <Modal isOpen={Boolean(capture)} onOpenChange={open=>{if(!open)setCapture(null)}}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog"><Modal.Header><Modal.Heading>{c.recoverTitle}</Modal.Heading></Modal.Header><Modal.Body><p>{c.recoverHint}</p>{capture&&<p>{c.source}: v{capture.input.source.revision} · {c.simplified}: v{capture.input.revision}</p>}</Modal.Body><Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary">{c.cancel}</Button><Button isDisabled={!newEnabled||busy} onPress={()=>capture&&void submit(capture)}>{c.confirmRecovery}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
 </section>
}

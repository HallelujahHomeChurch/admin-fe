import {useCallback,useEffect,useRef,useState} from 'react'
import type {OnlineBulletinState,OnlineBulletinSelector} from '@hallelujahhomechurch/hhc-web-client'
import {startBoundedPolling} from '../../lib/bounded-polling'
import {acceptBulletinSnapshot} from './bulletin-durable-progress'
export function simplifiedPublicationPending(state:OnlineBulletinState|null,source?:OnlineBulletinState){const release=state?.derivedPublication,current=!source||release?.sourceCurrent===true&&release.source.documentId===source.documentId&&release.source.revision===source.publishedRevision;return Boolean(state&&(['queued','converting','validating'].includes(state.conversion?.status??'')||['queued','validating'].includes(state.layout?.status??'')||current&&['pending','processing'].includes(release?.status??'')))}
export function usePublicationPeer(actor:string,state:OnlineBulletinState,get:(selector:OnlineBulletinSelector,signal?:AbortSignal)=>Promise<OnlineBulletinState>){
 const locale=state.contentLocale==='zh-Hant'?'zh-Hans':'zh-Hant'
 const scope=JSON.stringify([actor,state.issueId,'general',locale]),scopeNow=useRef(scope);scopeNow.current=scope
 const [value,setValue]=useState<{scope:string;target:OnlineBulletinState|null;loaded:boolean;error:boolean;timedOut:boolean}>({scope,target:null,loaded:false,error:false,timedOut:false})
 const [retry,setRetry]=useState(0),epoch=useRef(0),accepted=useRef<{scope:string;target:OnlineBulletinState|null}>({scope,target:null})
 const refresh=useCallback(()=>setRetry(v=>v+1),[])
 useEffect(()=>{
  const request=++epoch.current;let previous=accepted.current.scope===scope?accepted.current.target:null
  const active=()=>scopeNow.current===scope&&epoch.current===request
  setValue(v=>v.scope===scope?{...v,error:false,timedOut:false}:{scope,target:null,loaded:false,error:false,timedOut:false})
  const stop=startBoundedPolling({poll:async signal=>{
   try{
    const next=await get({issueId:state.issueId,series:'general',contentLocale:locale},signal)
    if(signal.aborted||!active())return false
    if(next.issueId!==state.issueId||next.series!=='general'||next.contentLocale!==locale||!Number.isSafeInteger(next.version)||next.version<0||!Number.isSafeInteger(next.canonicalVersion)||next.canonicalVersion<1)throw new Error('peer_scope_mismatch')
    if(acceptBulletinSnapshot(previous,next)!==next)return true
    const before=previous?.derivedPublication,after=next.derivedPublication
    if(before&&!after&&previous?.version===next.version&&previous.canonicalVersion===next.canonicalVersion)return true
    if(before?.updatedAt&&after?.updatedAt&&Date.parse(after.updatedAt)<Date.parse(before.updatedAt))return true
    previous=next;accepted.current={scope,target:next};setValue({scope,target:next,loaded:true,error:false,timedOut:false})
    return simplifiedPublicationPending(next)||locale==='zh-Hans'&&Boolean(state.publishedRevision)&&Boolean(next.derivedPublication&&(next.derivedPublication.sourceCurrent===false||next.derivedPublication.source.revision!==state.publishedRevision||next.derivedPublication.source.documentId!==state.documentId))||locale==='zh-Hans'&&Boolean(state.publishedRevision)&&!next.derivedPublication&&(!next.publishedRevision||next.publishedRevision!==next.local?.revision||next.derivation?.stale===true||next.derivation?.sourceRevision!==state.publishedRevision)&&next.conversion?.status!=='failed'&&next.layout?.status!=='failed'
   }catch(error){
    if(signal.aborted||!active())return false
    if(typeof error==='object'&&error!==null&&'status' in error&&error.status===404){setValue({scope,target:null,loaded:true,error:false,timedOut:false});return locale==='zh-Hans'&&Boolean(state.publishedRevision)}
    throw error
   }
  },onError:()=>{if(active())setValue(v=>({...v,error:true}))},onTimeout:()=>{if(active())setValue(v=>({...v,timedOut:true}))}})
  return()=>{stop()}
 },[scope,get,state.issueId,state.version,state.canonicalVersion,state.publishedRevision,state.documentId,locale,retry])
 return {...(value.scope===scope?value:{target:null,loaded:false,error:false,timedOut:false}),refresh}
}

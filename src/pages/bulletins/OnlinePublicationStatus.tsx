import {QualifiedSimplifiedPublicationRecovery} from './QualifiedSimplifiedPublicationRecovery'
import {hasPermission} from '../../lib/access-control'
import {useCallback,useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import type {BulletinIssue,OnlineBulletinState,BulletinPublicationOutcome} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {useLocale} from '../../preferences/locale-context'
import {startBoundedPolling} from '../../lib/bounded-polling'
import {BulletinPublicationStatus} from './BulletinPublicationStatus'
import {usePublicationPeer} from './use-publication-peer'

export function OnlinePublicationStatus({state,onSourceObservation,advanced=false,disabled=false,onRefresh,refreshError=false,onOutcome,actionContainer,hasContextualFeedback=false}:{hasContextualFeedback?:boolean;actionContainer?:HTMLElement|null;state:OnlineBulletinState;onOutcome?:(outcome:BulletinPublicationOutcome|undefined)=>void;refreshError?:boolean;advanced?:boolean;disabled?:boolean;onRefresh?:()=>void;onSourceObservation:(value:{documentId:string;revision:number}|null)=>void}){
 const {cmsApi,profile}=useAuth(),{locale}=useLocale()
 const [issue,setIssue]=useState<BulletinIssue|null>(null),[error,setError]=useState(false)
 const get=useCallback((selector:Parameters<typeof cmsApi.onlineBulletins.getOnlineBulletinState>[0],signal?:AbortSignal)=>cmsApi.onlineBulletins.getOnlineBulletinState(selector,signal),[cmsApi.onlineBulletins])
 const peer=usePublicationPeer(profile?.id??'',state,get)
 useEffect(()=>{onSourceObservation(state.contentLocale==='zh-Hans'&&peer.target?.publishedRevision?{documentId:peer.target.documentId,revision:peer.target.publishedRevision}:null)},[state.contentLocale,peer.target?.documentId,peer.target?.publishedRevision,onSourceObservation])
 useEffect(()=>startBoundedPolling({poll:async signal=>{
   const next=await cmsApi.getBulletin(state.issueId,signal)
   if(signal.aborted)return false
   if(next.id!==state.issueId)throw new Error('wrong bulletin')
   setIssue(current=>current&&current.version>next.version?current:next);setError(false)
   return next.publicationOutcome?.status==='preparing'
 },onError:()=>setError(true),onTimeout:()=>setError(true)}),[cmsApi,state.issueId,state.canonicalVersion,state.version])
 useEffect(()=>{onOutcome?.(issue?.publicationOutcome)},[issue?.publicationOutcome,onOutcome])
 // A delayed online poll cannot suppress an authoritative issue-level error.
 const hideProgress=hasContextualFeedback&&issue?.publicationOutcome?.status==='preparing'
 return <>{state.contentLocale==='zh-Hans'&&profile?.id&&<QualifiedSimplifiedPublicationRecovery actionContainer={actionContainer} accountId={profile.id} state={state} source={peer.target} canPublish={hasPermission(profile,'cms:bulletins:publish')} showNewOperation={advanced} disabled={disabled||peer.error} api={cmsApi.onlineBulletins} onRefresh={()=>{peer.refresh();onRefresh?.()}}/>}{((!hideProgress&&(!issue||issue.publicationOutcome))||error||refreshError)&&<BulletinPublicationStatus outcome={issue?.publicationOutcome} refreshError={error||refreshError}/>}{issue?.publicationOutcome?.status==='needs_attention'&&<Link to={`/content/bulletins/${state.issueId}`}>{locale==='en'?'Resolve publication issue':'處理發布問題'}</Link>}</>
}

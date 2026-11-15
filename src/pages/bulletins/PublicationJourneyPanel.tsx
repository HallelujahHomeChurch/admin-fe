import {useCallback,useEffect} from 'react'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {usePublicationPeer} from './use-publication-peer'
import {PublicationJourneySummary} from './PublicationJourneySummary'
import {QualifiedSimplifiedPublicationRecovery} from './QualifiedSimplifiedPublicationRecovery'
export function PublicationJourneyPanel({state,showRecovery=false,disabled=false,refreshError=false,onRefresh,onSourceObservation}:{state:OnlineBulletinState;showRecovery?:boolean;disabled?:boolean;refreshError?:boolean;onRefresh?:()=>void;onSourceObservation?:(source:{documentId:string;revision:number}|null)=>void}){
 const {cmsApi,profile}=useAuth()
 const get=useCallback((selector:Parameters<typeof cmsApi.onlineBulletins.getOnlineBulletinState>[0],signal?:AbortSignal)=>cmsApi.onlineBulletins.getOnlineBulletinState(selector,signal),[cmsApi.onlineBulletins])
 const peer=usePublicationPeer(profile?.id??'',state,get),derived=state.contentLocale==='zh-Hans'
 useEffect(()=>{onSourceObservation?.(derived&&peer.target?.publishedRevision?{documentId:peer.target.documentId,revision:peer.target.publishedRevision}:null)},[derived,peer.target?.documentId,peer.target?.publishedRevision,onSourceObservation])
 return <><PublicationJourneySummary traditional={derived?peer.target:state} simplified={derived?state:peer.target} refreshError={peer.error||refreshError}/>{derived&&profile?.id&&<QualifiedSimplifiedPublicationRecovery accountId={profile.id} state={state} source={peer.target} canPublish={hasPermission(profile,'cms:bulletins:publish')} showNewOperation={showRecovery} disabled={disabled||peer.error} api={cmsApi.onlineBulletins} onRefresh={()=>{peer.refresh();onRefresh?.()}}/>}</>
}

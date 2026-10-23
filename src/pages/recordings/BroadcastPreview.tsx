import {Button} from '@hallelujahhomechurch/ui'
import {HlsPlayer,type PlayerBookmark} from '@hallelujahhomechurch/ui/player'
import '@hallelujahhomechurch/ui/player.css'
import {HhcWebApiError,type BroadcastView} from '@hallelujahhomechurch/hhc-web-client'
import {useCallback,useEffect,useRef,useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {useLocale} from '../../preferences/locale-context'
import {previewMediaUrls} from './broadcast-preview'
import {previewPlayerLabels} from './preview-player-labels'

export function BroadcastPreview({recordingId,binding,health,ended,label,loadingLabel,loadLabel,errorLabel,automatic=false}:{recordingId:string;binding:NonNullable<BroadcastView['binding']>;health:BroadcastView['health'];ended:boolean;label:string;loadingLabel:string;loadLabel:string;errorLabel:string;automatic?:boolean}){
 const videoRef=useRef<HTMLVideoElement|null>(null),recoveryAttempts=useRef(0),retryTimer=useRef(0)
 const {cmsApi}=useAuth(),{locale}=useLocale(),labels=previewPlayerLabels[locale]
 const [playback,setPlayback]=useState<{url:string;client:typeof cmsApi}|null>(null),[error,setError]=useState(false),[load,setLoad]=useState(automatic?1:0),[mediaRetry,setMediaRetry]=useState(0)
 const url=playback?.client===cmsApi?playback.url:''
 const bookmark=useRef<PlayerBookmark|undefined>(undefined),failedGeneration=useRef(false)
 const active=useRef({url,mediaRetry,client:cmsApi,mounted:true});active.current.url=url;active.current.mediaRetry=mediaRetry;active.current.client=cmsApi
 useEffect(()=>{bookmark.current=undefined;recoveryAttempts.current=0},[cmsApi])
 useEffect(()=>{const state=active.current;state.mounted=true;return()=>{state.mounted=false}},[])
 useEffect(()=>{if(!load)return;const abort=new AbortController();let cookie='',playbackScopeId='',timer=0,failures=0,inFlight=false;setPlayback(null);setError(false)
  const acquire=async()=>{
   if(abort.signal.aborted||inFlight)return
   inFlight=true;window.clearTimeout(timer)
   try{
    const input={captureId:binding.captureId,epoch:binding.epoch,...(playbackScopeId?{playbackScopeId}:{})}
    const grant=await cmsApi.getBroadcastPreviewAccess(recordingId,input,abort.signal)
    if(abort.signal.aborted)return
    const urls=previewMediaUrls(grant,recordingId,{captureId:binding.captureId,epoch:binding.epoch});cookie=urls.cookie
    const response=await fetch(cookie,{method:'POST',credentials:'include',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{'content-type':'application/json'},body:JSON.stringify({credential:grant.exchangeCredential}),signal:abort.signal})
    if(!response.ok)throw new HhcWebApiError(response.status,'preview_exchange_failed','Preview unavailable')
    if(abort.signal.aborted)return
    playbackScopeId=grant.playbackScopeId
    failures=0;setError(false);setPlayback({url:urls.media,client:cmsApi})
    timer=window.setTimeout(()=>void acquire(),Math.max(1000,Date.parse(grant.expiresAt)-Date.now()-30000))
   }catch(failure){
    if(abort.signal.aborted)return
    const waiting=failure instanceof HhcWebApiError&&failure.status===409
    const denied=failure instanceof HhcWebApiError&&[400,401,403,404].includes(failure.status)
    setError(!waiting)
    if(denied)setPlayback(null)
    if(!denied&&(waiting||++failures<=5))timer=window.setTimeout(()=>void acquire(),waiting?5000:Math.min(30000,5000*2**(failures-1)))
   }finally{inFlight=false}
  }
  void acquire()
  return()=>{abort.abort();window.clearTimeout(timer);if(cookie)void fetch(cookie,{method:'DELETE',credentials:'include',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'}).catch(()=>{})}
 },[cmsApi,recordingId,binding.captureId,binding.epoch,load])
 useEffect(()=>{failedGeneration.current=false;return()=>{window.clearTimeout(retryTimer.current);retryTimer.current=0}},[url,mediaRetry,cmsApi])
 const currentPlayer=useCallback(()=>active.current.mounted&&active.current.url===url&&active.current.mediaRetry===mediaRetry&&active.current.client===cmsApi,[url,mediaRetry,cmsApi])
 const remember=useCallback((value:PlayerBookmark)=>{if(currentPlayer())bookmark.current=value},[currentPlayer])
 const failed=useCallback((value?:PlayerBookmark)=>{
  if(!currentPlayer())return
  if(value)bookmark.current=value
  failedGeneration.current=true;setError(true)
  if(!retryTimer.current&&recoveryAttempts.current<3){recoveryAttempts.current++;retryTimer.current=window.setTimeout(()=>{setError(false);setMediaRetry(v=>v+1)},5000)}
 },[currentPlayer])
 const playing=()=>{if(!failedGeneration.current){recoveryAttempts.current=0;setError(false)}}
 const canFollow=!ended&&['healthy','recovering'].includes(health.state)
 return <section className="broadcast-preview" onPlayingCapture={playing}>{!automatic?<><h2>{label}</h2><Button variant="secondary" onPress={()=>setLoad(v=>v+1)}>{loadLabel}</Button></>:null}{automatic&&!url&&!error?<p role="status">{loadingLabel}</p>:null}{url?<HlsPlayer key={`${url}:${mediaRetry}`} playbackUrl={url} playbackMode="live" videoRef={videoRef} title={label} labels={labels} availableQualities={['480p','720p','1080p']} muted onError={failed} onBookmark={remember} resume={bookmark.current} live={{verifiedEnd:health.verifiedEndSeconds??0,canFollow,ended,label:ended?labels.ended:canFollow?labels.live:labels.interrupted,backToLive:labels.backToLive,liveLabel:labels.live}}/>:null}{error?<p className="broadcast-preview-message" role="alert">{errorLabel}</p>:null}</section>
}

import {AccountSessionError} from '@hallelujahhomechurch/account-client'
import {Button} from '@hallelujahhomechurch/ui'
import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {CmsApiError,type CmsApi} from '../../lib/cms-api'
import type {BroadcastView} from '@hallelujahhomechurch/hhc-web-client'
import {useLocale} from '../../preferences/locale-context'
import {LiveCoverSettingsEditor} from './LiveCoverSettingsEditor'

const labels={
 'zh-Hant':{title:'直播縮圖',none:'尚無縮圖',auto:'自動擷取',custom:'固定縮圖',waiting:'等待直播畫面',pending:'縮圖處理中',ready:'縮圖已就緒',failed:'縮圖處理失敗',open:'前往控制室管理縮圖',loading:'載入直播縮圖…',error:'無法載入直播縮圖，請重試。',retry:'重試'},
 'zh-Hans':{title:'直播缩略图',none:'暂无缩略图',auto:'自动截取',custom:'固定缩略图',waiting:'等待直播画面',pending:'缩略图处理中',ready:'缩略图已就绪',failed:'缩略图处理失败',open:'前往控制室管理缩略图',loading:'载入直播缩略图…',error:'无法载入直播缩略图，请重试。',retry:'重试'},
 en:{title:'Live thumbnail',none:'No thumbnail yet',auto:'Automatic frame',custom:'Fixed thumbnail',waiting:'Waiting for a live frame',pending:'Processing thumbnail',ready:'Thumbnail ready',failed:'Thumbnail failed',open:'Manage thumbnail in control room',loading:'Loading live thumbnail…',error:'Could not load the live thumbnail. Please retry.',retry:'Retry'},
}
type Props={api:Pick<CmsApi,'getBroadcast'|'getLiveCoverSettings'|'setLiveCoverSettings'|'uploadLiveCover'|'getLiveCoverUpload'|'getLiveCoverContent'>;scope:{recordingId:string;captureId:string};disabled:boolean;onDirtyChange:(dirty:boolean)=>void}
export function CaptureLiveCoverSettings({api,scope,disabled,onDirtyChange}:Props){
 const {locale}=useLocale(),t=labels[locale]
 const {recordingId,captureId}=scope
 const [cover,setCover]=useState<BroadcastView['cover']|null>(null)
 const [legacy,setLegacy]=useState(false),[error,setError]=useState(false),[reload,setReload]=useState(0)
 useEffect(()=>{
  const controller=new AbortController();let timer=0,failures=0,attempts=0,broadcastFound=false
  setCover(null);setLegacy(false);setError(false)
  const load=async()=>{
   attempts++
   try{
    const value=await api.getBroadcast(recordingId,controller.signal)
    if(controller.signal.aborted)return
    broadcastFound=true;setCover(value.cover);setError(false);failures=0
    if(!['waiting','pending'].includes(value.cover.coverState))return
   }catch(failure){
    if(controller.signal.aborted)return
    // B1 and legacy capture covers have different ownership and write APIs.
    if(!broadcastFound&&failure instanceof CmsApiError&&failure.status===404){setLegacy(true);setError(false);return}
    setError(true)
    const retryable=failure instanceof TypeError||(failure instanceof CmsApiError||failure instanceof AccountSessionError)&&([408,429].includes(failure.status)||failure.status>=500)
    if(!retryable)return
    if(++failures>=6)return
   }
   if(attempts<120)timer=window.setTimeout(()=>void load(),Math.min(60000,5000*2**failures))
   else setError(true)
  }
  void load();return()=>{controller.abort();window.clearTimeout(timer)}
 },[api,recordingId,captureId,reload])
 if(legacy)return <LiveCoverSettingsEditor api={api} scope={scope} disabled={disabled} onDirtyChange={onDirtyChange}/>
 return <section className="recording-live-cover-settings" aria-label={t.title}>
  <h3>{t.title}</h3>
  {cover?<><p role="status">{t[cover.selection.mode]} · {t[cover.coverState]}</p><Link to={`/content/broadcasts/${recordingId}`}>{t.open}</Link></>:!error?<p role="status">{t.loading}</p>:null}
  {error?<div className="error-notice" role="alert">{t.error}<Button variant="outline" size="sm" onPress={()=>setReload(value=>value+1)}>{t.retry}</Button></div>:null}
 </section>
}

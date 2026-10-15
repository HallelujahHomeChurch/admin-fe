import {Button} from '@hallelujahhomechurch/ui'
import type {RecordingAdminMetrics} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {useLocale} from '../../preferences/locale-context'

export function StudioMetrics({recordingId}:{recordingId:string}){
 const {cmsApi}=useAuth(),{locale}=useLocale(),en=locale==='en'
 const [data,setData]=useState<RecordingAdminMetrics|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0)
 useEffect(()=>{
  const abort=new AbortController();let timer=0,failures=0
  const load=async()=>{try{const value=await cmsApi.getAdminRecordingMetrics(recordingId,abort.signal);if(abort.signal.aborted)return;setData(value);setError(false);failures=0}catch{if(!abort.signal.aborted){setError(true);failures++}}if(!abort.signal.aborted)timer=window.setTimeout(()=>void load(),Math.min(60000,15000*2**failures))}
  void load();return()=>{abort.abort();window.clearTimeout(timer)}
 },[cmsApi,recordingId,retry])
 const labels=en?['Concurrent viewers','Peak concurrent','Views','Watch hours']:locale==='zh-Hans'?['正在观看','最高同时观看','观看次数','观看时数']:['正在觀看','最高同時觀看','觀看次數','觀看時數']
 const values=data?[data.currentViewers,data.peakConcurrent,data.totalViews,data.watchSeconds/3600]:[]
 return <section className="studio-monitor-panel" aria-label={en?'Stream analytics':'直播數據'}>
  <dl className="studio-metrics">{labels.map((label,i)=><div key={label}><dt>{label}</dt><dd>{data&&!error?new Intl.NumberFormat(locale,{maximumFractionDigits:i===3?1:0}).format(values[i]):'—'}</dd></div>)}</dl>
  {error?<p role="status">{en?'Analytics are unavailable.':'目前無法取得數據。'} <Button variant="tertiary" onPress={()=>setRetry(v=>v+1)}>{en?'Retry':'重試'}</Button></p>:data?<p className="form-hint">{data.status==='not_started'?(en?'No viewing activity yet.':'尚無觀看紀錄。'):(en?'Updated ':'更新於 ')+new Date(data.measuredAt).toLocaleTimeString(locale)}</p>:<p role="status">{en?'Loading…':'載入中…'}</p>}
 </section>
}

import {Button} from '@hallelujahhomechurch/ui'
import {HhcWebApiError,type RecordingAdminMetrics} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {useLocale} from '../../preferences/locale-context'

const labels = {
 en: {
  title:'This broadcast', current:'Concurrent viewers', peak:'Peak concurrent', total:'Views', hours:'Watch hours',
  notStarted:'No measurement data yet.', notObserved:'Not observed', peakBasis:'Peak is sampled and may include replay viewers.',
  loading:'Loading…', unavailable:'Analytics are unavailable.', disabled:'Analytics are turned off.', retry:'Retry', updated:'Updated',
 },
 'zh-Hant': {
  title:'本場數據', current:'正在觀看', peak:'最高同時觀看', total:'觀看次數', hours:'觀看時數',
  notStarted:'尚無量測資料', notObserved:'未觀測到', peakBasis:'峰值來自取樣，可能包含回放觀眾。',
  loading:'載入中…', unavailable:'目前無法取得數據。', disabled:'影音量測目前已停用。', retry:'重試', updated:'更新於',
 },
 'zh-Hans': {
  title:'本场数据', current:'正在观看', peak:'最高同时观看', total:'观看次数', hours:'观看时数',
  notStarted:'暂无测量数据', notObserved:'未观测到', peakBasis:'峰值来自采样，可能包含回放观众。',
  loading:'加载中…', unavailable:'目前无法获取数据。', disabled:'影音测量目前已停用。', retry:'重试', updated:'更新于',
 },
}

export function StudioMetrics({recordingId}:{recordingId:string}){
 const {cmsApi}=useAuth(),{locale}=useLocale(),text=labels[locale]
 const [data,setData]=useState<RecordingAdminMetrics|null>(null)
 const [error,setError]=useState<'disabled'|'unavailable'|null>(null)
 const [retry,setRetry]=useState(0)
 useEffect(()=>{
  const abort=new AbortController()
  let timer=0,failures=0
  const load=async()=>{
   try{
    const value=await cmsApi.getAdminRecordingMetrics(recordingId,abort.signal)
    if(abort.signal.aborted)return
    setData(value)
    setError(null)
    failures=0
   }catch(failure){
    if(abort.signal.aborted)return
    const disabled=failure instanceof HhcWebApiError&&failure.status===503&&failure.code==='recording_analytics_unavailable'
    setError(disabled?'disabled':'unavailable')
    failures++
   }
   if(!abort.signal.aborted)timer=window.setTimeout(()=>void load(),Math.min(60000,15000*2**failures))
  }
  void load()
  return()=>{abort.abort();window.clearTimeout(timer)}
 },[cmsApi,recordingId,retry])

 const available=data?.status==='available'&&!error
 const count=new Intl.NumberFormat(locale)
 const formatHours=new Intl.NumberFormat(locale,{maximumFractionDigits:2})
 const hours=data?data.watchSeconds/3600:0
 const rows=[
  {label:text.current,value:available?count.format(data.currentViewers):'—'},
  {label:text.peak,value:available?(data.peakConcurrent===0?text.notObserved:count.format(data.peakConcurrent)):'—'},
  {label:text.total,value:available?count.format(data.totalViews):'—'},
  {label:text.hours,value:available?(hours>0&&hours<0.01?`<${formatHours.format(0.01)}`:formatHours.format(hours)):'—'},
 ]
 return <section className="studio-monitor-panel" aria-label={text.title}>
  <dl className="studio-metrics">{rows.map(({label,value})=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  {error?<p role="status">{text[error]} <Button variant="tertiary" onPress={()=>setRetry(value=>value+1)}>{text.retry}</Button></p>
   :data?.status==='not_started'?<p className="form-hint">{text.notStarted}</p>
   :data?<div className="studio-metric-notes"><p>{text.peakBasis}</p><p>{text.updated} <time dateTime={data.measuredAt}>{new Date(data.measuredAt).toLocaleTimeString(locale)}</time></p></div>
   :<p role="status">{text.loading}</p>}
 </section>
}

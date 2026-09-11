import {Button} from '@hallelujahhomechurch/ui'
import {useEffect,useState} from 'react'
import {useAuth} from '../auth/auth-context'
import {hasPermission} from '../lib/access-control'
import {startBoundedPolling} from '../lib/bounded-polling'
import type {Campaign} from '../lib/cms-api'
import {useLocale} from '../preferences/locale-context'

export function BulletinNotificationStatus({issueId,version,pending}:{issueId:string;version:number;pending:boolean}) {
  const {cmsApi,profile}=useAuth();const {locale}=useLocale()
  const canRead=hasPermission(profile,'campaigns:read')
  const [rows,setRows]=useState<Campaign[]|null>(null);const [partial,setPartial]=useState(false);const [failed,setFailed]=useState(false);const [refresh,setRefresh]=useState(0)
  useEffect(()=>{
    if(!canRead)return
    return startBoundedPolling({
      poll:async signal=>{
        const page=await cmsApi.listCampaigns(1,20,'',signal,issueId)
        if(signal.aborted)return false
        const items=page.items.filter(item=>item.source?.kind==='bulletin'&&item.source.issueId===issueId)
        const generation=Math.max(0,...items.map(item=>item.source?.notificationGeneration??0))
        const latest=items.filter(item=>(item.source?.notificationGeneration??0)===generation)
        setRows(latest);setPartial(page.total>page.items.length);setFailed(false)
        return latest.some(item=>['draft','queued','sending'].includes(item.status))||(latest.length===0&&pending)
      },onError:()=>setFailed(true),onTimeout:()=>setFailed(true),
    })
  },[cmsApi,canRead,issueId,version,pending,refresh])
  if(!canRead)return null
  const copy=locale==='en'?{title:'Bulletin notifications',channel:'Channel',status:'Status',counts:'Sent / Failed / Suppressed',none:'Not queued',unknown:'Not shown in this page',loading:'Loading',error:'Notification status unavailable.',refresh:'Refresh'}:locale==='zh-Hans'?{title:'周报通知',channel:'通道',status:'状态',counts:'已发送 / 失败 / 已跳过',none:'尚未排入发送',unknown:'本页无记录',loading:'读取中',error:'无法读取通知状态。',refresh:'刷新'}:{title:'週報通知',channel:'通道',status:'狀態',counts:'已傳送 / 失敗 / 已略過',none:'尚未排入傳送',unknown:'本頁無紀錄',loading:'讀取中',error:'無法讀取通知狀態。',refresh:'重新整理'}
  return <section className="bulletin-editor-section page-stack" aria-label={copy.title}>
    <h2>{copy.title}</h2><Button variant="ghost" onPress={()=>setRefresh(value=>value+1)}>{copy.refresh}</Button>
    {failed?<p role="alert">{copy.error}</p>:rows===null?<p role="status">{copy.loading}</p>:<table><thead><tr><th>{copy.channel}</th><th>{copy.status}</th><th>{copy.counts}</th></tr></thead><tbody>{(['email','web_push'] as const).map(channel=>{
      const entry=rows.find(item=>item.channel===channel);const summary=entry?.deliverySummary
      return <tr key={channel}><th>{channel==='email'?'Email':'Web Push'}</th><td>{entry?.status??(partial?copy.unknown:copy.none)}</td><td>{summary?`${summary.sent} / ${summary.failed} / ${summary.suppressed}`:'—'}</td></tr>
    })}</tbody></table>}
  </section>
}

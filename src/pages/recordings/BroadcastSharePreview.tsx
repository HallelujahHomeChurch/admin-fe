import {Button} from '@hallelujahhomechurch/ui'
import {useEffect,useState} from 'react'
import type {AdminUiLocale} from '../../preferences/preferences'

type Props={url:string;revision:string;dirty:boolean;locale:AdminUiLocale}
type Preview={key:string;status:'checking'|'image'|'ready'|'unavailable'|'imageError'|'error';title?:string;image?:string}
const labels={
 en:{checking:'Checking the public preview…',ready:'Public preview is ready.',unavailable:'This preview is not public yet. You can copy the link for later.',imageError:'The public image is not ready.',error:'Could not verify the public preview. Try again.',dirty:'Unsaved changes are not included in this preview.',retry:'Check again'},
 'zh-Hant':{checking:'正在檢查公開預覽…',ready:'公開預覽已就緒。',unavailable:'預覽尚未公開，可以先複製網址待用。',imageError:'公開圖片尚未就緒。',error:'暫時無法確認公開預覽，請重試。',dirty:'尚未儲存的修改不會出現在此預覽。',retry:'重新檢查'},
 'zh-Hans':{checking:'正在检查公开预览…',ready:'公开预览已就绪。',unavailable:'预览尚未公开，可以先复制网址待用。',imageError:'公开图片尚未就绪。',error:'暂时无法确认公开预览，请重试。',dirty:'尚未保存的修改不会出现在此预览。',retry:'重新检查'}
}

export function BroadcastSharePreview({url,revision,dirty,locale}:Props){
 const t=labels[locale]
 const [attempt,setAttempt]=useState(0),[preview,setPreview]=useState<Preview|null>(null)
 const publicId=url.match(/^https:\/\/www\.alive\.org\.tw\/video\/([A-Za-z0-9_-]{11})$/)?.[1]
 const key=`${url}:${revision}:${attempt}`
 const current=preview?.key===key?preview:null
 useEffect(()=>{
  if(!publicId)return
  const abort=new AbortController()
  const timer=window.setTimeout(()=>{
   abort.abort()
   setPreview(value=>value?.key===key&&['checking','image'].includes(value.status)?{key,status:'error'}:value)
  },5000)
  setPreview({key,status:'checking'})
  void fetch(`https://www.alive.org.tw/api/video-previews/${publicId}`,{credentials:'omit',cache:'no-store',redirect:'error',signal:abort.signal}).then(async response=>{
   if(!response.ok){if(!abort.signal.aborted)setPreview({key,status:response.status===404?'unavailable':'error'});window.clearTimeout(timer);return}
   const body:unknown=await response.json()
   if(typeof body!=='object'||body===null||!('data' in body)||typeof body.data!=='object'||body.data===null||!('title' in body.data)||typeof body.data.title!=='string'||!body.data.title.trim()||[...body.data.title].length>180)throw new Error('invalid preview')
   if(!abort.signal.aborted)setPreview({key,status:'image',title:body.data.title,image:`https://www.alive.org.tw/api/video-previews/${publicId}/cover`})
  }).catch(()=>{if(!abort.signal.aborted)setPreview({key,status:'error'});window.clearTimeout(timer)})
  return()=>{abort.abort();window.clearTimeout(timer)}
 },[key,publicId])
 const imageResult=(status:'ready'|'imageError')=>setPreview(value=>value?.key===key&&value.status==='image'?{...value,status}:value)
 const status=!publicId?'error':current?.status??'checking'
 return <section className="broadcast-share-preview" aria-live="polite">
  {dirty?<p className="form-hint">{t.dirty}</p>:null}
  <p role="status">{t[status==='image'?'checking':status]}</p>
  {current?.image&&['image','ready'].includes(status)?<figure>
   <img key={key} crossOrigin="anonymous" src={current.image} alt={current.title} width={320} height={180} onLoad={()=>imageResult('ready')} onError={()=>imageResult('imageError')}/>
   <figcaption>{current.title}</figcaption>
  </figure>:null}
  {['unavailable','imageError','error'].includes(status)?<Button variant="secondary" onPress={()=>setAttempt(value=>value+1)}>{t.retry}</Button>:null}
 </section>
}

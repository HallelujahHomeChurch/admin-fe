import {AlertDialog,Button} from '@hallelujahhomechurch/ui'
import type {RecordingModerationInput,RecordingModerationPage} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {useLocale} from '../../preferences/locale-context'
export function RecordingComments({recordingId}:{recordingId:string}){
 const {cmsApi,profile}=useAuth(),{locale}=useLocale(),en=locale==='en',canWrite=hasPermission(profile,'cms:recordings:write')
 const [page,setPage]=useState<RecordingModerationPage|null>(null),[error,setError]=useState(false),[busy,setBusy]=useState(false),[reload,setReload]=useState(0),[cursor,setCursor]=useState<string>()
 useEffect(()=>{const abort=new AbortController();void cmsApi.listRecordingModeration(recordingId,{cursor,signal:abort.signal}).then(value=>{if(!abort.signal.aborted){setPage(value);setError(false)}}).catch(()=>{if(!abort.signal.aborted)setError(true)});return()=>abort.abort()},[cmsApi,recordingId,cursor,reload])
 const mutate=async(input:RecordingModerationInput)=>{setBusy(true);try{await cmsApi.moderateRecordingComments(recordingId,input);setReload(v=>v+1)}catch{setError(true)}finally{setBusy(false)}}
 return <section className="studio-monitor-panel" aria-label={en?'Comment moderation':'留言管理'}>
 <div className="list-toolbar"><h2>{en?'Comments':'留言'}</h2>{page&&canWrite?<AlertDialog title={page.commentsEnabled?(en?'Turn off comments':'關閉留言'):(en?'Turn on comments':'開啟留言')} description={en?'Existing comments are preserved.':'現有留言會保留。'} confirmLabel={en?'Confirm':'確認'} cancelLabel={en?'Cancel':'取消'} trigger={<Button variant="secondary" isDisabled={busy||error}>{page.commentsEnabled?(en?'Turn off comments':'關閉留言'):(en?'Turn on comments':'開啟留言')}</Button>} onConfirm={()=>mutate({operation:'settings',expectedRevision:page.revision,enabled:!page.commentsEnabled})}/>:null}</div>
 {error?<p role="alert">{en?'Unable to load or update comments. Reload before retrying.':'無法載入或更新留言，請重新載入後再試。'} <Button onPress={()=>setReload(v=>v+1)}>{en?'Reload':'重新載入'}</Button></p>:null}
 {!page&&!error?<p role="status">{en?'Loading…':'載入中…'}</p>:null}
 {page?.items.map(item=><article key={item.comment.id} className="studio-moderation-comment"><header><strong>{item.comment.displayName}</strong><time dateTime={item.comment.createdAt}>{new Date(item.comment.createdAt).toLocaleString(locale)}</time><span>{item.comment.hidden?(en?'Hidden':'已隱藏'):item.comment.deleted?(en?'Deleted':'已刪除'):''}</span></header><p>{item.comment.text||'—'}</p>{item.reports>0?<details><summary>{item.reports} {en?'reports':'則檢舉'}</summary><ul>{item.reasons.map((reason,index)=><li key={index}>{reason}</li>)}</ul></details>:null}{canWrite?<div className="toolbar-actions"><Button size="sm" variant="secondary" isDisabled={busy||error} onPress={()=>void mutate({operation:item.comment.hidden?'restore':'hide',commentId:item.comment.id,expectedRevision:item.comment.revision})}>{item.comment.hidden?(en?'Restore':'恢復顯示'):(en?'Hide':'隱藏')}</Button>{item.reports>0?<Button size="sm" variant="tertiary" isDisabled={busy||error} onPress={()=>void mutate({operation:'resolve',commentId:item.comment.id,expectedRevision:item.comment.revision})}>{en?'Resolve reports':'標示已處理'}</Button>:null}</div>:null}</article>)}
 {page&&!page.items.length?<p>{en?'No comments yet.':'尚無留言。'}</p>:null}
 <div className="toolbar-actions">{cursor?<Button variant="tertiary" isDisabled={busy} onPress={()=>setCursor(undefined)}>{en?'First page':'第一頁'}</Button>:null}{page?.nextCursor?<Button variant="secondary" isDisabled={busy} onPress={()=>setCursor(page.nextCursor)}>{en?'Next':'下一頁'}</Button>:null}</div>
 </section>
}

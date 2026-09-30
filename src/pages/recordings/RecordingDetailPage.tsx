import { AlertDialog, Button, FieldError, Input, Label, StatusBadge, TextField } from '@hallelujahhomechurch/ui'
import { HhcWebApiError } from '@hallelujahhomechurch/hhc-web-client'
import { ArrowLeft, Check, CloudUpload, FileVideo, RotateCcw, Send } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { MemberRecording, RecordingFile } from '../../lib/cms-api'
import { uploadRecording } from '../../lib/recording-upload'
import { useLocale } from '../../preferences/locale-context'
import { RecordingFilePicker } from './RecordingFilePicker'
import { takeRecordingFile } from './pending-file'
import { editorLabels } from './editor-labels'
import { recordingLabels } from './labels'

type Progress = { stage: 'hashing' | 'uploading' | 'validating'; fraction: number }
export function RecordingDetailPage() {
  const { recordingId = '' } = useParams<{recordingId: string}>()
  return <RecordingEditor key={recordingId} recordingId={recordingId} />
}

function RecordingEditor({recordingId}: {recordingId: string}) {
  const { cmsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = recordingLabels[locale], t = editorLabels[locale]
  const navigate = useNavigate()
  const canWrite = hasPermission(profile, 'cms:recordings:write')
  const canPublish = hasPermission(profile, 'cms:recordings:publish')
  const [record, setRecord] = useState<MemberRecording | null>(null)
  const recordRef = useRef(record); recordRef.current = record
  const [files, setFiles] = useState<RecordingFile[]>([])
  const [title, setTitle] = useState('')
  const [featured, setFeatured] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState('')
  const [saveFailed, setSaveFailed] = useState(false)
  const [busy, setBusy] = useState('')
  const mutationPending = useRef(false)
  const [reload, setReload] = useState(0)
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [uploadActive, setUploadActive] = useState(false)
  const [uploadError, setUploadError] = useState(false)
  const [uploadPaused, setUploadPaused] = useState(false)
  const [resumeSession, setResumeSession] = useState<{storageKey:string; expiresAt:number} | null>(null)
  const uploadAbort = useRef<AbortController | null>(null)
  const [now, setNow] = useState(Date.now())
  const expired = Boolean(record?.expiresAt && new Date(record.expiresAt).getTime() <= now)
  const editable = canWrite && !expired && (record?.status !== 'published' || canPublish)
  const fieldsDisabled = !editable || Boolean(busy && busy !== 'save')
  const validTitle = title.trim().length > 0 && [...title.trim()].length <= 180
  const dirty = Boolean(record && (title.trim() !== record.title || featured !== record.featured || hidden !== record.hidden))
  const canResume = Boolean(resumeSession && resumeSession.expiresAt > now)
  const blocker = useBlocker(({currentLocation,nextLocation}) => (uploadActive || dirty || Boolean(busy)) && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!uploadActive && !dirty && !busy) return
    const guard = (event: BeforeUnloadEvent) => {event.preventDefault(); event.returnValue = ''}
    window.addEventListener('beforeunload',guard)
    return () => window.removeEventListener('beforeunload',guard)
  }, [uploadActive,dirty,busy])
  useEffect(() => () => uploadAbort.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([cmsApi.getRecording(recordingId,controller.signal),cmsApi.listRecordingFiles(recordingId,controller.signal)])
      .then(([value,nextFiles]) => {
        if (controller.signal.aborted) return
        setRecord(value); setTitle(value.title); setFeatured(value.featured); setHidden(value.hidden); setFiles(nextFiles); setLoadError(false); setSaveFailed(false); setError('')
      }).catch(() => {if (!controller.signal.aborted) setLoadError(true)})
    return () => controller.abort()
  }, [cmsApi,recordingId,reload,canWrite,labels.loadError])

  useEffect(() => {
    if (uploadActive) return
    setResumeSession(null)
    if (files.length !== 1 || files[0].status !== 'created') return
    const controller = new AbortController()
    const prefix = `hhc-recording-upload:${recordingId}:`
    const sessionKey = Object.keys(localStorage).find(key => key.startsWith(prefix) && key.endsWith(':session') && localStorage.getItem(key.slice(0,-8)))
    const sessionID = sessionKey && localStorage.getItem(sessionKey)
    if (sessionID) {
      void cmsApi.getRecordingUpload(recordingId,sessionID,controller.signal).then(session => {
        if (!controller.signal.aborted && sessionKey && session.status === 'created' && session.assetVersionId === files[0].assetVersionId) setResumeSession({storageKey:sessionKey.slice(0,-8),expiresAt:new Date(session.expiresAt).getTime()})
      }).catch(() => { /* Unknown sessions cannot be resumed safely. */ })
    }
    return () => controller.abort()
  }, [cmsApi,recordingId,files,uploadActive])

  const saveDetails = useCallback(async () => {
    const current = recordRef.current
    if (!current || !editable || !validTitle || mutationPending.current) return
    mutationPending.current = true; setBusy('save'); setSaveFailed(false); setError('')
    try {
      let value = current
      if (title.trim() !== value.title) {
        value = await cmsApi.updateRecordingTitle(recordingId,value.version,title.trim())
        recordRef.current = value; setRecord(value)
      }
      if (featured !== value.featured || hidden !== value.hidden) {
        value = await cmsApi.setRecordingExposure(recordingId,value.version,featured,hidden)
        recordRef.current = value; setRecord(value)
      }
    } catch (failure) {
      setSaveFailed(true)
      setError(failure instanceof HhcWebApiError && failure.status === 412 ? t.conflict : t.saveFailed)
    } finally {mutationPending.current = false; setBusy('')}
  }, [cmsApi,editable,validTitle,recordingId,title,featured,hidden,t.conflict,t.saveFailed])
  useEffect(() => {
    if (record?.status !== 'draft' || !dirty || !editable || !validTitle || busy || saveFailed) return
    const timer = window.setTimeout(() => void saveDetails(), 800)
    return () => window.clearTimeout(timer)
  }, [record?.status,dirty,editable,validTitle,busy,saveFailed,saveDetails])

  const refreshFiles = useCallback(async (signal: AbortSignal) => {
    const [nextFiles, value] = await Promise.all([cmsApi.listRecordingFiles(recordingId,signal),cmsApi.getRecording(recordingId,signal)])
    if (signal.aborted) return
    setFiles(nextFiles)
    // Attaching the first file does not change the metadata version; preserve in-flight edits.
    setRecord(current => current ? {...current,primaryAssetVersionId:value.primaryAssetVersionId,uploadedAt:value.uploadedAt,expiresAt:value.expiresAt}:current)
  }, [cmsApi,recordingId])

  const upload = useCallback(async (file: File) => {
    if (!canWrite || uploadAbort.current || expired) return
    const controller = new AbortController(); uploadAbort.current = controller
    setUploadFile(file); setUploadActive(true); setUploadError(false); setUploadPaused(false); setProgress({stage:'hashing',fraction:0})
    const storageKey = resumeSession?.storageKey ?? `hhc-recording-upload:${recordingId}:${file.name}:${file.size}:${file.lastModified}`
    try {
      const key = localStorage.getItem(storageKey) || crypto.randomUUID()
      const sessionID = localStorage.getItem(`${storageKey}:session`)
      if (files.length > 0 && !sessionID) throw new Error('Original upload session is required')
      if (sessionID) {
        try {
          const session = await cmsApi.getRecordingUpload(recordingId,sessionID,controller.signal)
          if (['ready','validating','completing'].includes(session.status)) {
            if (session.status === 'completing') await cmsApi.completeRecordingUpload(recordingId,sessionID)
            await refreshFiles(controller.signal); setProgress(null)
            localStorage.removeItem(storageKey); localStorage.removeItem(`${storageKey}:session`)
            return
          }
          if (session.status !== 'created' || new Date(session.expiresAt).getTime() <= Date.now()) throw new Error('Upload session no longer resumable')
        } catch (failure) {
          if (!(failure instanceof HhcWebApiError) || failure.status !== 404) throw failure
          throw failure
        }
      }
      localStorage.setItem(storageKey,key)
      await uploadRecording(cmsApi,recordingId,file,(stage,fraction) => setProgress({stage,fraction}),controller.signal,fetch,key,id => localStorage.setItem(`${storageKey}:session`,id))
      localStorage.removeItem(storageKey); localStorage.removeItem(`${storageKey}:session`)
      await refreshFiles(controller.signal)
      if (!controller.signal.aborted) setProgress(null)
    } catch {
      setUploadError(true); setUploadPaused(controller.signal.aborted)
      setProgress(null)
    } finally {
      if (uploadAbort.current === controller) {uploadAbort.current = null; setUploadActive(false)}
    }
  }, [cmsApi,recordingId,canWrite,expired,refreshFiles,files.length,resumeSession])
  useEffect(() => {
    if (!record || !canWrite) return
    const file = takeRecordingFile(recordingId)
    if (file) void upload(file)
  }, [record,recordingId,canWrite,upload])

  const checking = files.some(file => ['validating','completing'].includes(file.status))
  useEffect(() => {
    if (!checking) return
    const controller = new AbortController(); let inFlight = false
    const timer = window.setInterval(() => {
      if (inFlight) return
      inFlight = true
      void refreshFiles(controller.signal)
        .catch(() => {if (!controller.signal.aborted) {setError(labels.loadError); window.clearInterval(timer)}}).finally(() => {inFlight=false})
    }, 5000)
    return () => {controller.abort(); window.clearInterval(timer)}
  }, [checking,refreshFiles,labels.loadError])

  const mutate = async (name: string, action: (value: MemberRecording) => Promise<MemberRecording>) => {
    if (!recordRef.current || mutationPending.current) return
    mutationPending.current=true; setBusy(name); setError('')
    try {
      const value=await action(recordRef.current)
      recordRef.current=value; setRecord(value); setFeatured(value.featured); setHidden(value.hidden)
    } catch (failure) {setError(failure instanceof HhcWebApiError && failure.status===412 ? t.conflict : labels.saveError)}
    finally {mutationPending.current=false; setBusy('')}
  }
  const ready = files.length === 1 && files[0].status === 'ready' && files[0].assetVersionId === record?.primaryAssetVersionId && Boolean(record?.uploadedAt && record.expiresAt)
  const reason=expired ? t.expiredHint : !validTitle ? t.titleHint : dirty || saveFailed ? t.needSave : uploadActive || !ready ? t.needFile : ''
  const formatDate=(value:string)=>new Date(value).toLocaleString(locale,{timeZone:'Asia/Taipei',dateStyle:'medium',timeStyle:'short'})
  const formatBytes=(value:number)=>value>=1e9 ? `${(value/1e9).toFixed(2)} GB` : `${(value/1e6).toFixed(1)} MB`
  if (loadError) return <section className="page-stack"><div className="error-notice" role="alert">{labels.loadError}<Button onPress={()=>setReload(value=>value+1)}>{labels.reload}</Button></div></section>
  if (!record) return <section className="page-stack" aria-busy="true" />
  return <section className="page-stack recording-editor">
    <header className="editor-page-header">
      <Button variant="ghost" aria-label={labels.back} onPress={()=>navigate('/content/recordings')}><ArrowLeft size={18}/></Button>
      <div className="editor-title-group"><h1>{record.title}</h1><StatusBadge tone={record.status==='published'&&!expired ? 'success':'neutral'}>{expired ? t.expired : labels[record.status]}</StatusBadge></div>
      <div className="editor-header-actions recording-header-actions">
        <span className="recording-save-status" role="status">{busy==='save' ? t.saving : saveFailed ? t.saveFailed : dirty ? t.unsaved : t.saved}</span>
        {editable && (record.status==='published'||saveFailed) ? <Button variant="outline" isDisabled={!dirty||!validTitle||Boolean(busy)} onPress={()=>void saveDetails()}>{t.save}</Button>:null}
        {canPublish && record.status!=='published' ? <Button isPending={busy==='publish'} isDisabled={Boolean(reason)||Boolean(busy)} onPress={()=>void mutate('publish',value=>cmsApi.publishRecording(recordingId,value.version))}><Send size={16}/>{labels.publish}</Button>:null}
      </div>
    </header>
    {import.meta.env.VITE_ACCOUNT_API_MOCK==='true' ? <p className="form-hint">{t.mock}</p>:null}
    {error ? <div className="error-notice" role="alert">{error}
      {saveFailed ? <Button variant="outline" size="sm" onPress={()=>void saveDetails()}>{t.save}</Button>:null}
      <AlertDialog trigger={<Button variant="outline" size="sm" isDisabled={uploadActive||Boolean(busy)}>{labels.reload}</Button>} title={labels.reload} description={dirty?t.leaveChanges:labels.reload} confirmLabel={labels.reload} cancelLabel={labels.cancel} onConfirm={()=>setReload(value=>value+1)}/>
    </div>:null}
    {expired ? <div className="error-notice" role="alert">{t.expiredHint}</div>:null}
    <div className="recording-editor-grid">
      <div className="recording-editor-main">
        <section className="bulletin-editor-section" aria-labelledby="recording-basics"><h2 id="recording-basics">{t.basics}</h2>
          <TextField value={title} onChange={value=>{setTitle(value);setSaveFailed(false)}} isDisabled={fieldsDisabled} isRequired isInvalid={!validTitle}><Label>{t.title}</Label><Input placeholder={t.titleHint}/><FieldError>{t.titleHint}</FieldError></TextField>
          <p className="form-hint">{t.titleHint}</p>
        </section>
        <section className="bulletin-editor-section" aria-labelledby="recording-display"><h2 id="recording-display">{t.display}</h2>
          <label className="recording-toggle"><input type="checkbox" checked={featured} disabled={fieldsDisabled||!canPublish} onChange={event=>{setFeatured(event.currentTarget.checked);setSaveFailed(false)}}/><span>{labels.featured}</span></label>
          {record.status==='published' ? <label className="recording-toggle"><input type="checkbox" checked={hidden} disabled={fieldsDisabled||!canPublish} onChange={event=>{setHidden(event.currentTarget.checked);setSaveFailed(false)}}/><span>{labels.hidden}<small>{t.hiddenHint}</small></span></label>:null}
          <p className="form-hint">{t.audience}</p>
          {record.status==='published' && canPublish ? <AlertDialog trigger={<Button variant="outline" isDisabled={Boolean(busy)||dirty||expired}>{labels.unpublish}</Button>} title={labels.unpublish} description={t.draft} confirmLabel={labels.unpublish} cancelLabel={labels.cancel} onConfirm={()=>mutate('unpublish',value=>cmsApi.unpublishRecording(recordingId,value.version))}/>:null}
        </section>
      </div>
      <aside className="bulletin-editor-section recording-files" aria-labelledby="recording-files"><div className="recording-section-heading"><FileVideo size={20}/><h2 id="recording-files">{labels.files}</h2></div>
        {uploadActive && progress ? <div className="recording-upload-progress" role="status"><CloudUpload size={26}/><strong>{uploadFile?.name}</strong><div><span>{progress.stage==='hashing' ? t.preparing : progress.stage==='uploading' ? t.uploading : t.validating}</span><span>{progress.stage==='validating' ? '' : `${Math.round(progress.fraction*100)}%`}</span></div><progress aria-label={progress.stage==='hashing' ? t.preparing:t.uploading} max={1} value={progress.stage==='validating' ? undefined:progress.fraction}/><p>{t.uploadHint}</p><Button size="sm" variant="outline" onPress={()=>uploadAbort.current?.abort()}>{t.pause}</Button></div>:null}
        {uploadError ? <div className="error-notice" role="alert">{uploadPaused ? t.paused : labels.uploadError}{uploadFile ? <Button size="sm" variant="outline" onPress={()=>void upload(uploadFile)}><RotateCcw size={15}/>{t.retry}</Button>:null}</div>:null}
        <ul className="recording-file-list">{files.map(file=><li key={file.assetVersionId}><div className="recording-file-name"><FileVideo size={18}/><strong>{file.fileName}</strong></div><small>{formatBytes(file.sizeBytes)}{file.durationSeconds>0 ? ` · ${Math.round(file.durationSeconds/60)} min`:''}</small><div className="recording-file-status"><StatusBadge tone={file.status==='ready'?'success':file.status==='failed'?'danger':'neutral'}>{file.status==='ready'?t.ready:file.status==='failed'?t.failed:['created','cancelled'].includes(file.status)?t.interrupted:t.validating}</StatusBadge><small>{record.status==='published'?t.original:t.retained}</small></div>
        </li>)}</ul>
        {checking ? <p className="form-hint" role="status">{t.processingHint}</p>:null}
        {!uploadActive && canResume ? <p className="form-hint">{t.resumeHint}</p>:null}
        {canWrite && !expired && !uploadActive && canResume && files.length===1 && files[0].status==='created' ? <div className="recording-file-picker"><RecordingFilePicker resumeOnly onFile={file=>{if(file.size!==files[0].sizeBytes){setError(t.resumeHint);return}void upload(file)}} disabled={Boolean(busy)}/></div>:null}
        {!uploadActive && (files.length===0 || files.some(file=>['failed','cancelled','deleted'].includes(file.status))) ? <p className="form-hint">{t.newRecordingHint}</p>:null}
        <dl className="recording-summary"><div><dt>{labels.uploadedAt}</dt><dd>{record.uploadedAt?formatDate(record.uploadedAt):t.pendingCompletion}</dd></div><div><dt>{labels.expires}</dt><dd>{record.expiresAt?formatDate(record.expiresAt):t.pendingCompletion}</dd></div></dl>
        <p className="form-hint">{t.retentionHint}</p>
        {record.status!=='published' ? <p className="recording-publish-hint">{reason || <><Check size={16}/>{t.ready} · {t.draft}</>}</p>:null}
      </aside>
    </div>
    <AlertDialog isOpen={blocker.state==='blocked'} onOpenChange={open=>{if (!open&&blocker.state==='blocked') blocker.reset()}} title={t.leaveTitle} description={[uploadActive?t.leaveUpload:'',dirty?t.leaveChanges:''].filter(Boolean).join(' ')} confirmLabel={t.leave} cancelLabel={t.stay} confirmVariant="danger" onConfirm={()=>{if(blocker.state==='blocked'){uploadAbort.current?.abort();blocker.proceed()}}}/>
  </section>
}

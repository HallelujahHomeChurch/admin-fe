import {useReleaseHold} from '../../lib/use-release-hold'
import {AccountSessionError} from '@hallelujahhomechurch/account-client'
import { AlertDialog, Button, FieldError, Input, Label, StatusBadge, TextField } from '@hallelujahhomechurch/ui'
import { HhcWebApiError } from '@hallelujahhomechurch/hhc-web-client'
import { ArrowLeft, Check, CloudUpload, FileVideo, RotateCcw, Send, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { AdminRecording, RecordingSource, RecordingPackageStatus, RecordingCoverSelection } from '../../lib/cms-api'
import { uploadRecording } from '../../lib/recording-upload'
import { useLocale } from '../../preferences/locale-context'
import { RecordingFilePicker } from './RecordingFilePicker'
import { takeRecordingFile } from './pending-file'
import { editorLabels } from './editor-labels'
import { recordingLabels } from './labels'
import {CaptureLiveCoverSettings} from './CaptureLiveCoverSettings'
import {RecordingComments} from './RecordingComments'
import {StudioMetrics} from './StudioMetrics'
import {RecordingCoverEditor} from './RecordingCoverEditor'
import {formatRecordingProcessingProgress} from './processing-progress'
import {analyticsLabels} from './analytics-labels'
import {analyticsReturnHref, recordingAnalyticsPath} from './recording-analytics-query'

import {RecordingRetentionControl} from './RecordingRetentionControl'

type Progress = { stage: 'hashing' | 'uploading' | 'validating'; fraction: number }
function hasReadyMedia(record: AdminRecording | null) {
  return Boolean(record?.packageId && record.readyAt && record.uploadedAt && (record.permanentRetention || record.expiresAt))
}
export function RecordingDetailPage() {
  const { recordingId = '' } = useParams<{recordingId: string}>()
  return <RecordingEditor key={recordingId} recordingId={recordingId} />
}

function RecordingEditor({recordingId}: {recordingId: string}) {
 const [statsOpen,setStatsOpen]=useState(false),[commentsOpen,setCommentsOpen]=useState(false)
  const { cmsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = recordingLabels[locale], t = editorLabels[locale]
  const navigate = useNavigate()
  const {search} = useLocation()
  const reportLabels = analyticsLabels[locale]
  const reportReturn = analyticsReturnHref(search)
  const canWrite = hasPermission(profile, 'cms:recordings:write')
  const canPublish = hasPermission(profile, 'cms:recordings:publish')
  const [record, setRecord] = useState<AdminRecording | null>(null)
  const libraryPath=record?.isBroadcast?'/content/broadcasts':'/content/recordings'
  const recordRef = useRef(record); recordRef.current = record
  const [source, setSource] = useState<RecordingSource | null>(null)
  const [mediaPackage, setMediaPackage] = useState<RecordingPackageStatus | null>(null)
  const [title, setTitle] = useState('')
  const [description,setDescription]=useState('')
  const [coverChoice,setCoverChoice]=useState<RecordingCoverSelection|null>(null)
  const [vodCoverBusy,setVodCoverBusy]=useState(false)
  const [liveCoverDirty,setLiveCoverDirty]=useState(false)
  const coverBusy=vodCoverBusy||liveCoverDirty
  const coverSave=useRef<{choice:RecordingCoverSelection;version:number;key:string}|null>(null)
  const [deleted, setDeleted] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState('')
  const [saveFailed, setSaveFailed] = useState(false)
  const [busy, setBusy] = useState('')
  const mutationPending = useRef(false)
  const captureKeys=useRef(new Map<string,string>())
  const captureRequest=useRef<AbortController|null>(null)
  const [reload, setReload] = useState(0)
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [uploadActive, setUploadActive] = useState(false)
  const [uploadError, setUploadError] = useState(false)
  const [uploadPaused, setUploadPaused] = useState(false)
  const uploadAbort = useRef<AbortController | null>(null)
  const [now, setNow] = useState(Date.now())
  const expired = Boolean(record?.readyAt && record.expiresAt && new Date(record.expiresAt).getTime() <= now) || source?.state === 'expired'
  const editable = canWrite && !expired && (record?.status !== 'published' || canPublish)
  const fieldsDisabled = !editable || Boolean(busy && busy !== 'save')
  const validTitle = title.trim().length > 0 && [...title.trim()].length <= 180
  const validDescription=[...description].length<=5000
  const titleDirty = Boolean(record && title.trim() !== record.title)
  const descriptionDirty=Boolean(record&&description!==(record.description??''))
  const metadataDirty=titleDirty||descriptionDirty
  const dirty = metadataDirty || coverChoice!==null
  const dirtyRef = useRef(dirty); dirtyRef.current = dirty
  const canResume = !record?.isBroadcast && ((source?.state === 'uploading' && Date.parse(source.expiresAt) > now)
    || (record?.status === 'draft' && !record.sourceId && !record.packageId && !source && !mediaPackage))
  const blocker = useBlocker(({currentLocation,nextLocation}) => !deleted && (uploadActive || coverBusy || dirty || Boolean(busy)) && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))
  useEffect(() => {if (deleted) navigate(libraryPath, {replace:true})}, [deleted,navigate,libraryPath])

  const readMedia = useCallback(async (value: AdminRecording, signal: AbortSignal) => {
    if (hasReadyMedia(value) || value.processingProgress) return {source: null, mediaPackage: null}
    try {
      return {
        source: value.sourceId ? await cmsApi.getRecordingSource(recordingId,value.sourceId,{limit:1,signal}) : null,
        mediaPackage: value.packageId ? await cmsApi.getRecordingPackage(recordingId,value.packageId,signal) : null,
      }
    } catch (failure) {
      // Upload capabilities belong to the uploader. CMS metadata remains readable
      // to other staff, including media uploaded by a CLI service principal.
      if (failure instanceof HhcWebApiError && [403,404].includes(failure.status)) return {source:null,mediaPackage:null}
      throw failure
    }
  }, [cmsApi,recordingId])
  const applyMetadata = useCallback((value: AdminRecording) => {
    const current = recordRef.current
    const merged = {...value,isBroadcast:value.isBroadcast??current?.isBroadcast,broadcastStartedAt:value.broadcastStartedAt??current?.broadcastStartedAt,sourceId:value.sourceId??current?.sourceId,packageId:value.packageId??current?.packageId}
    if (current?.readyAt && !value.readyAt) Object.assign(merged,{readyAt:current.readyAt,uploadedAt:current.uploadedAt,expiresAt:value.permanentRetention ? null : (value.expiresAt ?? current.expiresAt)})
    recordRef.current = merged; setRecord(merged)
    return merged
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  useReleaseHold(!deleted && Boolean(uploadActive || coverBusy || dirty || busy))
  useEffect(() => {
    if (deleted || (!uploadActive && !coverBusy && !dirty && !busy)) return
    const guard = (event: BeforeUnloadEvent) => {event.preventDefault(); event.returnValue = ''}
    window.addEventListener('beforeunload',guard)
    return () => window.removeEventListener('beforeunload',guard)
  }, [uploadActive,coverBusy,dirty,busy,deleted])
  useEffect(() => () => {uploadAbort.current?.abort();captureRequest.current?.abort()}, [])
  useEffect(() => {
    const controller = new AbortController()
    cmsApi.getRecording(recordingId,controller.signal)
      .then(async value => {
        const {source:nextSource,mediaPackage:nextPackage} = await readMedia(value,controller.signal)
        if (nextSource?.state === 'ready' || nextPackage?.state === 'ready') value = await cmsApi.getRecording(recordingId,controller.signal)
        if (controller.signal.aborted) return
        setRecord(value); setTitle(value.title); setDescription(value.description??''); setCoverChoice(null); setSource(nextSource); setMediaPackage(nextPackage); setLoadError(false); setSaveFailed(false); setError('')
      }).catch(() => {if (!controller.signal.aborted) setLoadError(true)})
    return () => controller.abort()
  }, [cmsApi,recordingId,reload,canWrite,readMedia])

  const saveDetails = useCallback(async (includeCover=true) => {
    const current = recordRef.current
    if (!current || !editable || !validTitle || !validDescription || mutationPending.current) return
    mutationPending.current = true; setBusy('save'); setSaveFailed(false); setError('')
    try {
      let value = current
      if (title.trim() !== value.title || description !== (value.description??'')) {
        value = description !== (value.description??'')
          ? await cmsApi.updateRecordingTitle(recordingId,value.version,title.trim(),description)
          : await cmsApi.updateRecordingTitle(recordingId,value.version,title.trim())
        value = applyMetadata(value)
      }
      if(includeCover&&coverChoice) {
        if(coverSave.current?.choice!==coverChoice)coverSave.current={choice:coverChoice,version:value.version,key:crypto.randomUUID()}
        const intent=coverSave.current
        const result=await cmsApi.setRecordingCover(recordingId,intent.version,intent.choice,intent.key)
        applyMetadata(result.recording)
        if(result.outcome!=='selected')throw new HhcWebApiError(412,'cover_changed',t.conflict)
        coverSave.current=null
        setCoverChoice(current=>current===coverChoice?null:current)
      }
    } catch (failure) {
      setSaveFailed(true)
      setError(failure instanceof HhcWebApiError && failure.status === 412 ? t.conflict : t.saveFailed)
    } finally {mutationPending.current = false; setBusy('')}
  }, [cmsApi,editable,validTitle,validDescription,recordingId,title,description,coverChoice,t.conflict,t.saveFailed,applyMetadata])
  useEffect(() => {
    if (record?.status !== 'draft' || !metadataDirty || !editable || !validTitle || !validDescription || busy || saveFailed) return
    const timer = window.setTimeout(() => void saveDetails(false), 800)
    return () => window.clearTimeout(timer)
  }, [record?.status,metadataDirty,editable,validTitle,validDescription,busy,saveFailed,saveDetails])

  const refreshMedia = useCallback(async (signal: AbortSignal) => {
    let value: AdminRecording = await cmsApi.getRecording(recordingId,signal)
    const {source:nextSource,mediaPackage:nextPackage} = await readMedia(value,signal)
    if (nextSource?.state === 'ready' || nextPackage?.state === 'ready') value = await cmsApi.getRecording(recordingId,signal)
    if (signal.aborted) return
    const current = recordRef.current
    if (current && value.version < current.version) return
    setSource(nextSource); setMediaPackage(nextPackage)
    // Media projection does not change the metadata version; preserve in-flight edits.
    if(current){
      if(value.version!==current.version&&!dirtyRef.current&&!mutationPending.current){
        applyMetadata(value);setTitle(value.title);setDescription(value.description??'')
      }else{
        applyMetadata({...current,sourceId:value.sourceId,packageId:value.packageId,readyAt:value.readyAt,uploadedAt:value.uploadedAt,expiresAt:value.expiresAt,permanentRetention:value.permanentRetention,processingProgress:value.processingProgress,capture:value.capture})
        if(value.version!==current.version)setError(t.conflict)
      }
    }
  }, [cmsApi,recordingId,readMedia,applyMetadata,t.conflict])

  const upload = useCallback(async (file: File) => {
    if (!canWrite || uploadAbort.current || expired) return
    const controller = new AbortController(); uploadAbort.current = controller
    setUploadFile(file); setUploadActive(true); setUploadError(false); setUploadPaused(false); setProgress({stage:'hashing',fraction:0})
    const storageKey = `hhc-recording-source:${recordingId}`
    try {
      const key = localStorage.getItem(storageKey) || crypto.randomUUID()
      const sourceID = recordRef.current?.sourceId ?? localStorage.getItem(`${storageKey}:source`) ?? undefined
      if (recordRef.current?.packageId) throw new Error('Recording already has a package')
      localStorage.setItem(storageKey,key)
      const receipt = await uploadRecording(cmsApi,recordingId,file,(stage,fraction) => setProgress({stage,fraction}),controller.signal,fetch,key,id => localStorage.setItem(`${storageKey}:source`,id),sourceID)
      setSource(receipt); setProgress(null); setUploadActive(false)
      localStorage.removeItem(storageKey); localStorage.removeItem(`${storageKey}:source`)
      try { await refreshMedia(controller.signal) } catch { if (!controller.signal.aborted) setError(labels.loadError) }
    } catch {
      setUploadError(true); setUploadPaused(controller.signal.aborted)
      setProgress(null)
    } finally {
      if (uploadAbort.current === controller) {uploadAbort.current = null; setUploadActive(false)}
    }
  }, [cmsApi,recordingId,canWrite,expired,refreshMedia,labels.loadError])
  useEffect(() => {
    if (!record || !canWrite) return
    const file = takeRecordingFile(recordingId)
    if (file) void upload(file)
  }, [record,recordingId,canWrite,upload])

  const mediaState = hasReadyMedia(record) ? 'ready' : source?.state ?? mediaPackage?.state ?? (record?.sourceId || record?.packageId ? 'pending' : undefined)
  const checking = Boolean(record?.capture&&(record.capture.liveEnabled||record.capture.autoPublish==='pending') || mediaState && ['pending','finalizing','queued','processing','freezing','validating'].includes(mediaState))
  useEffect(() => {
    if (!checking) return
    const controller = new AbortController(); let timer = 0, failures = 0
    const poll = async () => {
      try {
        await refreshMedia(controller.signal)
        if (controller.signal.aborted) return
        failures = 0
        setError(current => current === labels.loadError ? '' : current)
      } catch (failure) {
        if (controller.signal.aborted) return
        setError(labels.loadError)
        const retryable = failure instanceof TypeError || (failure instanceof HhcWebApiError || failure instanceof AccountSessionError) && ([408,429].includes(failure.status) || failure.status >= 500)
        if (!retryable) return
        if (++failures >= 6) return
      }
      timer = window.setTimeout(() => void poll(), Math.min(60000, 5000 * 2 ** failures))
    }
    timer = window.setTimeout(() => void poll(), 5000)
    return () => {controller.abort(); window.clearTimeout(timer)}
  }, [checking,refreshMedia,labels.loadError,reload])

  const mutate = async (name: string, action: (value: AdminRecording) => Promise<AdminRecording>) => {
    if (!recordRef.current || mutationPending.current || coverBusy) return
    mutationPending.current=true; setBusy(name); setError('')
    try {
      const value=await action(recordRef.current)
      applyMetadata(value)
    } catch (failure) {setError(failure instanceof HhcWebApiError && failure.status===412 ? t.conflict : labels.saveError)}
    finally {mutationPending.current=false; setBusy('')}
  }
  const controlCapture=async(kind:'live'|'auto')=>{
    const current=recordRef.current,capture=current?.capture
    if(!current||!capture||!canPublish||mutationPending.current)return
    const controller=new AbortController();captureRequest.current=controller
    mutationPending.current=true;setBusy(kind);setError('')
    const intent=`${capture.captureId}:${kind}`,key=captureKeys.current.get(intent)??crypto.randomUUID()
    captureKeys.current.set(intent,key)
    try{
      const result=kind==='live'?await cmsApi.closeRecordingLive(recordingId,capture.captureId,key,controller.signal):await cmsApi.cancelRecordingAutoPublish(recordingId,capture.captureId,key,controller.signal)
      if(controller.signal.aborted)return
      captureKeys.current.delete(intent)
      const state=result.capture
      applyMetadata({...recordRef.current!,capture:{captureId:state.captureId,liveEnabled:state.liveEnabled,liveState:state.liveState,autoPublish:state.autoPublish}})
      mutationPending.current=false
      await refreshMedia(controller.signal)
    }catch{if(!controller.signal.aborted)setError(labels.saveError)}
    finally{mutationPending.current=false;captureRequest.current=null;if(!controller.signal.aborted)setBusy('')}
  }
  const ready = hasReadyMedia(record)
  const remove = async () => {
    if (!recordRef.current || mutationPending.current || uploadActive || coverBusy) return
    mutationPending.current=true;setBusy('delete');setError('')
    try {
      await cmsApi.deleteRecording(recordingId,recordRef.current.version)
      const storageKey=`hhc-recording-source:${recordingId}`
      localStorage.removeItem(storageKey);localStorage.removeItem(`${storageKey}:source`)
      setDeleted(true)
    } catch(failure) {
      setError(failure instanceof HhcWebApiError && failure.status===412 ? t.conflict : labels.saveError)
    } finally {mutationPending.current=false;setBusy('')}
  }
  const retryProcessing = async () => {
    if (!source || mutationPending.current) return
    mutationPending.current = true; setBusy('retry'); setError('')
    try { setSource(await cmsApi.retryRecordingSource(recordingId,source.sourceId)) }
    catch { setError(labels.saveError) }
    finally { mutationPending.current = false; setBusy('') }
  }
  const reason=expired ? t.expiredHint : !validTitle ? t.titleHint : !validDescription ? t.descriptionHint : dirty || saveFailed || coverBusy ? t.needSave : uploadActive || !ready ? t.needFile : ''
  const formatDate=(value:string)=>new Date(value).toLocaleString(locale,{timeZone:'Asia/Taipei',dateStyle:'medium',timeStyle:'short'})
  const formatBytes=(value:number)=>value>=1e9 ? `${(value/1e9).toFixed(2)} GB` : `${(value/1e6).toFixed(1)} MB`
  const processing = formatRecordingProcessingProgress(record?.processingProgress,mediaState??'',now,locale)
  if (loadError) return <section className="page-stack">
    {reportReturn ? <Link className="studio-back" to={reportReturn}>{reportLabels.back}</Link> : null}
    <div className="error-notice" role="alert">{labels.loadError}<Button onPress={()=>setReload(value=>value+1)}>{labels.reload}</Button></div>
  </section>
  if (!record) return <section className="page-stack" aria-busy="true" />
  return <section className="page-stack recording-editor">
    <header className="editor-page-header">
      {reportReturn ? <Link className="studio-back" to={reportReturn}><ArrowLeft size={18} aria-hidden="true"/>{reportLabels.back}</Link> :
        <Button variant="ghost" aria-label={labels.back} onPress={()=>navigate(libraryPath)}><ArrowLeft size={18}/></Button>}
      <div className="editor-title-group"><h1>{record.title}</h1><StatusBadge tone={record.status==='published'&&!expired ? 'success':'neutral'}>{expired ? t.expired : labels[record.status]}</StatusBadge></div>
      <div className="editor-header-actions recording-header-actions">
        <span className="recording-save-status" role="status">{busy==='save' ? t.saving : saveFailed ? t.saveFailed : dirty ? t.unsaved : t.saved}</span>
        {editable && (record.status==='published'||saveFailed||coverChoice) ? <Button variant="outline" isDisabled={!dirty||!validTitle||!validDescription||Boolean(busy)||coverBusy} onPress={()=>void saveDetails()}>{t.save}</Button>:null}
        {canPublish && record.status!=='published' ? <Button isPending={busy==='publish'} isDisabled={Boolean(reason)||Boolean(busy)} onPress={()=>void mutate('publish',value=>cmsApi.publishRecording(recordingId,value.version))}><Send size={16}/>{labels.publish}</Button>:null}
        {canWrite && (record.status!=='published'||canPublish) ? <AlertDialog trigger={<Button variant="danger" isPending={busy==='delete'} isDisabled={uploadActive||coverBusy||Boolean(busy)}><Trash2 size={16}/>{labels.delete}</Button>} title={t.deleteTitle} description={t.deleteHint.replace('{title}',record.title)} confirmLabel={labels.delete} cancelLabel={labels.cancel} confirmVariant="danger" onConfirm={remove}/>:null}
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
        <section className="bulletin-editor-section" aria-labelledby="recording-basics"><div className="recording-details-heading"><h2 id="recording-basics">{t.basics}</h2>
          {record.status==='published' && canPublish ? <AlertDialog trigger={<Button variant="outline" isDisabled={Boolean(busy)||dirty||expired}>{labels.unpublish}</Button>} title={labels.unpublish} description={t.draft} confirmLabel={labels.unpublish} cancelLabel={labels.cancel} onConfirm={()=>mutate('unpublish',value=>cmsApi.unpublishRecording(recordingId,value.version))}/>:null}
          </div>
          <TextField value={title} onChange={value=>{setTitle(value);setSaveFailed(false)}} isDisabled={fieldsDisabled} isRequired isInvalid={!validTitle}><Label>{t.title}</Label><Input placeholder={t.titleHint}/><FieldError>{t.titleHint}</FieldError></TextField>
          <p className="form-hint">{t.titleHint}</p>
          <label className="content-field" htmlFor="recording-description"><span>{t.description}</span><textarea id="recording-description" rows={5} value={description} disabled={fieldsDisabled} aria-invalid={!validDescription} aria-describedby="recording-description-hint" onChange={event=>{setDescription(event.target.value);setSaveFailed(false)}}/></label>
          <p id="recording-description-hint" className="form-hint" role={!validDescription?'alert':undefined}>{t.descriptionHint} · {[...description].length} / 5000</p>
          {record.capture?.autoPublish==='pending'?<p className="form-hint">{t.captureEditHint}</p>:null}
          {record.capture&&!record.isBroadcast&&!ready&&record.capture.liveEnabled?<CaptureLiveCoverSettings key={record.capture.captureId} api={cmsApi} scope={{recordingId,captureId:record.capture.captureId}} disabled={!editable||!canPublish||Boolean(busy)} onDirtyChange={setLiveCoverDirty}/>:null}
          <RecordingCoverEditor key={recordingId} api={cmsApi} id={recordingId} ready={ready} disabled={!editable||Boolean(busy)} value={coverChoice} onChange={setCoverChoice} onBusyChange={setVodCoverBusy} refreshKey={reload+record.version}/>
        </section>
        {record.capture&&!record.isBroadcast?<section className="bulletin-editor-section" aria-labelledby="recording-capture"><h2 id="recording-capture">{t.capture}</h2>
          <p role="status">{record.capture.liveEnabled?t[`live_${record.capture.liveState}`]:t.liveClosed} · {t[`auto_${record.capture.autoPublish}`]}</p>
          <div className="recording-header-actions">
            {canPublish&&record.capture.liveEnabled?<AlertDialog trigger={<Button variant="outline" isDisabled={Boolean(busy)}>{t.closeLive}</Button>} title={t.closeLive} description={t.closeLiveHint} confirmLabel={t.closeLive} cancelLabel={labels.cancel} onConfirm={()=>controlCapture('live')}/>:null}
            {canPublish&&record.capture.autoPublish==='pending'?<AlertDialog trigger={<Button variant="outline" isDisabled={Boolean(busy)}>{t.cancelAuto}</Button>} title={t.cancelAuto} description={t.cancelAutoHint} confirmLabel={t.cancelAuto} cancelLabel={labels.cancel} onConfirm={()=>controlCapture('auto')}/>:null}
          </div>
        </section>:null}
      </div>
      <aside className="bulletin-editor-section recording-files" aria-labelledby="recording-files"><div className="recording-section-heading"><FileVideo size={20}/><h2 id="recording-files">{labels.files}</h2></div>
        {uploadActive && progress ? <div className="recording-upload-progress" role="status"><CloudUpload size={26}/><strong>{uploadFile?.name}</strong><div><span>{progress.stage==='hashing' ? t.preparing : progress.stage==='uploading' ? t.uploading : t.validating}</span><span>{progress.stage==='validating' ? '' : `${Math.round(progress.fraction*100)}%`}</span></div><progress aria-label={progress.stage==='hashing' ? t.preparing:t.uploading} max={1} value={progress.stage==='validating' ? undefined:progress.fraction}/><p>{t.uploadHint}</p><Button size="sm" variant="outline" onPress={()=>uploadAbort.current?.abort()}>{t.pause}</Button></div>:null}
        {uploadError ? <div className="error-notice" role="alert">{uploadPaused ? t.paused : labels.uploadError}{uploadFile ? <Button size="sm" variant="outline" onPress={()=>void upload(uploadFile)}><RotateCcw size={15}/>{t.retry}</Button>:null}</div>:null}
        {source || mediaPackage || record.sourceId || record.packageId ? <ul className="recording-file-list"><li><div className="recording-file-name"><FileVideo size={18}/><strong>{source?.fileName ?? record.title}</strong></div>{source||mediaPackage ? <small>{formatBytes(source?.sizeBytes ?? mediaPackage!.sizeBytes)}</small>:null}<div className="recording-file-status"><StatusBadge tone={ready?'success':mediaState==='failed'?'danger':'neutral'}>{ready?t.ready:mediaState==='failed'?t.failed:mediaState==='uploading'?t.interrupted:mediaState==='finalizing'?t.finalizing:mediaState==='queued'?t.queued:mediaState==='pending'?t.needFile:t.processing}</StatusBadge><small>{record.status==='published'?t.original:t.retained}</small></div></li></ul>:null}
        {checking && !ready ? <p className="form-hint" role="status">{mediaState==='pending'?t.needFile:t.processingHint}</p>:null}
        {processing.waiting ? <div className="form-hint" role="status">
          <strong>{processing.label}</strong>
          {processing.detail ? <p>{processing.detail}</p>:null}
        </div>:null}
        {!uploadActive && canResume ? <p className="form-hint">{t.resumeHint}</p>:null}
        {canWrite && !expired && !uploadActive && canResume ? <div className="recording-file-picker"><RecordingFilePicker resumeOnly onFile={file=>void upload(file)} disabled={Boolean(busy)}/></div>:null}
        {source?.state==='failed' && source.retryUntil ? <p className="form-hint">{t.retryUntil} {formatDate(source.retryUntil)}</p>:null}
        {canWrite && source?.state==='failed' && source.failureCode==='retry' && Date.parse(source.retryUntil??'')>now ? <Button variant="outline" isPending={busy==='retry'} isDisabled={Boolean(busy)} onPress={()=>void retryProcessing()}><RotateCcw size={15}/>{t.retryProcessing}</Button>:null}
        {!record.isBroadcast && !uploadActive && !canResume && ((!source && !mediaPackage && !record.sourceId && !record.packageId) || mediaState==='expired' || (mediaState==='failed' && !(source?.failureCode==='retry' && Date.parse(source.retryUntil??'')>now))) ? <p className="form-hint">{t.newRecordingHint}</p>:null}
        <dl className="recording-summary"><div><dt>{record.isBroadcast?(locale==='en'?'Live started':'直播開始時間'):labels.uploadedAt}</dt><dd>{record.isBroadcast?(record.broadcastStartedAt?formatDate(record.broadcastStartedAt):(locale==='en'?'Not recorded':'未記錄')):record.uploadedAt?formatDate(record.uploadedAt):t.pendingCompletion}</dd></div><div><dt>{labels.expires}</dt><dd>{record.permanentRetention?t.permanent:record.expiresAt?formatDate(record.expiresAt):t.pendingCompletion}</dd></div></dl>
        {editable && typeof record.permanentRetention === 'boolean' ?
          <RecordingRetentionControl key={record.id + ':' + record.version} permanent={record.permanentRetention} ready={ready}
            disabled={Boolean(busy) || dirty || uploadActive || coverBusy} now={now}
            onChange={permanent => mutate('retention', value => cmsApi.setRecordingPermanentRetention(value.id, value.version, permanent))} />
          : null}
        {record.status!=='published' ? <p className="recording-publish-hint">{reason || <><Check size={16}/>{t.ready} · {t.draft}</>}</p>:null}
      </aside>
    </div>
    <AlertDialog isOpen={blocker.state==='blocked'} onOpenChange={open=>{if (!open&&blocker.state==='blocked') blocker.reset()}} title={t.leaveTitle} description={[uploadActive?t.leaveUpload:'',dirty?t.leaveChanges:''].filter(Boolean).join(' ')} confirmLabel={t.leave} cancelLabel={t.stay} confirmVariant="danger" onConfirm={()=>{if(blocker.state==='blocked'){uploadAbort.current?.abort();blocker.proceed()}}}/>
    <details className="bulletin-editor-section" onToggle={e=>setStatsOpen(e.currentTarget.open)}>
      <summary>{locale==='en'?'Viewing statistics':locale==='zh-Hans'?'观看统计':'觀看統計'}</summary>
      {statsOpen ? <><StudioMetrics recordingId={recordingId}/><Link to={reportReturn ?? recordingAnalyticsPath}>{reportLabels.viewReport}</Link></> : null}
    </details>
    <details className="bulletin-editor-section" onToggle={e=>setCommentsOpen(e.currentTarget.open)}><summary>{locale==='en'?'Comments':'留言'}</summary>{commentsOpen?<RecordingComments recordingId={recordingId}/>:null}</details>
  </section>
}

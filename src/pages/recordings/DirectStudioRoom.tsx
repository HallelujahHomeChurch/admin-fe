import {Link} from 'react-router-dom'
import {Button} from '@hallelujahhomechurch/ui'
import {HhcWebApiError, type StudioSource} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect, useRef, useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {useLocale} from '../../preferences/locale-context'
import {useUnsavedChanges} from '../../lib/use-unsaved-changes'
import {BroadcastControlRoom} from './BroadcastControlPage'
import {directSignalLabels} from './direct-signal-labels'
import {studioLabels} from './studio-labels'

type Props = {
  source: StudioSource
  canPrepare: boolean
  onSelectSource: (id: string) => void
  onDirtyChange: (dirty: boolean) => void
  navigationBusy: boolean
}

function PreparationGuard({busy}: {busy: boolean}) {
  return useUnsavedChanges(false, busy).dialog
}

export function DirectStudioRoom({source, canPrepare, onSelectSource, onDirtyChange, navigationBusy}: Props) {
  const {cmsApi} = useAuth()
  const {locale} = useLocale()
  const labels = directSignalLabels[locale]
  const t = studioLabels[locale]
  const [current, setCurrent] = useState(source)
  const latestRevision = useRef(source.revision)
  const [viewing, setViewing] = useState(source.directRecordingId ?? null)
  const [readError, setReadError] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const committed = useRef<{id:string; expectedRevision:number} | null>(null)
  const [reload, setReload] = useState(0)
  const request = useRef<AbortController | null>(null)
  const intent = useRef<{operationKey: string; expectedRevision: number; prepareNext: true; title?: string} | null>(null)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    let timer = 0
    let reading = false
    async function read() {
      if (reading) return
      window.clearTimeout(timer)
      reading = true
      try {
        const snapshot = (await cmsApi.listStudioSources(controller.signal)).find(item => item.id === source.id)
        if (controller.signal.aborted) return
        if (!snapshot || !snapshot.configured) throw new Error('Source unavailable')
        if (snapshot.revision < latestRevision.current) return
        latestRevision.current = snapshot.revision
        const receipt = committed.current
        if (receipt) {
          if (snapshot.directRecordingId === receipt.id) setViewing(receipt.id)
          else if (snapshot.revision <= receipt.expectedRevision) return
          else setError(t.conflict)
          committed.current = null
          setBusy(false)
        }
        setCurrent(previous => previous.revision > snapshot.revision ? previous : snapshot)
        setReadError(false)
      } catch {
        if (!controller.signal.aborted) setReadError(true)
      } finally {
        reading = false
        if (!controller.signal.aborted) timer = window.setTimeout(read, document.hidden ? 60000 : 5000)
      }
    }
    const visible = () => { if (!document.hidden) void read() }
    void read()
    document.addEventListener('visibilitychange', visible)
    return () => { controller.abort(); window.clearTimeout(timer); document.removeEventListener('visibilitychange', visible) }
  }, [cmsApi, source.id, reload, t.conflict])

  const other = current.directRecordingId && current.directRecordingId !== viewing ? current.directRecordingId : null
  const prepare = async (title?: string) => {
    if (!canPrepare || committed.current || request.current || navigationBusy || readError) return
    if (other && !intent.current) { setViewing(other); setError(''); return }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    intent.current ??= {operationKey: crypto.randomUUID(), expectedRevision: current.revision, prepareNext: true, ...(title ? {title} : {})}
    try {
      const result = await cmsApi.ensureDirectBroadcast(source.id, intent.current, controller.signal)
      if (controller.signal.aborted) return
      const consumedRevision = intent.current.expectedRevision
      intent.current = null
      committed.current = {id: result.recordingId, expectedRevision: consumedRevision}
      setReload(value => value + 1)
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause instanceof HhcWebApiError && [400, 401, 403, 404, 409, 412].includes(cause.status)) {
        intent.current = null
        setReadError(true)
        setReload(value => value + 1)
        if (cause.status === 401) setError(labels.signedOut)
        else if (cause.status === 403) setError(labels.forbidden)
        else if (cause.code === 'broadcast_source_busy') setError(labels.occupied)
        else setError([409, 412].includes(cause.status) ? t.conflict : t.error)
      } else {
        setError(t.error)
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted && !committed.current) setBusy(false)
    }
  }
  const reserved = 'reservedTargetId' in current && typeof current.reservedTargetId === 'string' ? current.reservedTargetId : null
  const action = other && !intent.current ? labels.openCurrent : viewing ? labels.prepareNext : labels.prepareFirst
  const status = <>{readError ? <p role="alert">{t.unavailable} <Button variant="tertiary" onPress={() => setReload(value => value + 1)}>{t.retry}</Button></p> : null}
    {error ? <p role="alert">{error}</p> : null}</>
  if (!viewing && reserved) return <section>{status}<p>{labels.occupied}</p><Link to={`/content/broadcasts/${reserved}`}>{t.scheduled}</Link></section>
  if (!viewing) return <section><PreparationGuard busy={busy || navigationBusy}/>{status}<Button isDisabled={navigationBusy || readError || busy} isPending={busy} onPress={() => void prepare()}>{action}</Button></section>
  return <>{status}<BroadcastControlRoom key={viewing} recordingId={viewing}
    directAction={canPrepare?{label: action, openExisting: Boolean(other && !intent.current), inputReleased: current.directInputReleased === true && current.directRecordingId === viewing, available: Boolean(other || current.directHandoffEnabled && current.directInputReleased && current.directRecordingId === viewing || intent.current), disabled: readError || busy, retryPending: Boolean(intent.current), scheduledTarget: reserved, prepare: (title?: string) => void prepare(title)}:undefined}
    onDirtyChange={onDirtyChange} navigationBusy={navigationBusy || busy} onSelectSource={onSelectSource}/></>
}

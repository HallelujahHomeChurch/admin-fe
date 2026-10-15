import { Button, DataTableFrame, Modal, SortableColumnHeader, StatusBadge, useToast } from '@hallelujahhomechurch/ui'
import { ScanSearch } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { recordingTraceEnabled } from '../../auth/runtime-config'
import { hasPermission } from '../../lib/access-control'
import type { MemberRecording } from '../../lib/cms-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'
import { recordingLabels } from './labels'
import { editorLabels } from './editor-labels'
import { RecordingFilePicker } from './RecordingFilePicker'
import { rememberRecordingFile } from './pending-file'
import { RecordingNavigation } from './RecordingNavigation'
import { RecordingSettings } from './RecordingSettings'
import {StudioSourceSettings} from './StudioSourceSettings'
import {VideoCreateMenu} from './VideoCreateMenu'

export function RecordingListPage() {
  const { cmsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const labels = recordingLabels[locale]
  const t = editorLabels[locale]
  const navigate = useNavigate()
  const [searchParams,setSearchParams] = useSearchParams()
  const toast = useToast()
  const canWrite = hasPermission(profile, 'cms:recordings:write')
  const canInvestigate = recordingTraceEnabled && hasPermission(profile, 'cms:recordings:investigate')
  const [retentionDirty, setRetentionDirty] = useState(false)
 const [keyBusy,setKeyBusy]=useState(false)
  const unsaved = useUnsavedChanges(retentionDirty,keyBusy)
  const [records, setRecords] = useState<MemberRecording[]>([])
  const createKey = useRef(crypto.randomUUID())
  const createPending = useRef(false)
  const [creating, setCreating] = useState(searchParams.get('upload')==='1')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [sort, setSort] = useState<{key: 'date' | 'name' | 'status' | 'expires'; direction: SortDirection} | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    cmsApi.listRecordings(controller.signal, 'upload')
      .then((nextRecords) => {
        if (controller.signal.aborted) return
        setRecords(nextRecords)
        setError(false)
      }).catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [canWrite, cmsApi, retry])

  const newest = [...records].sort((a, b) => (b.uploadedAt??'').localeCompare(a.uploadedAt??'') || a.id.localeCompare(b.id))
  const sorted = sort ? sortTableRows(newest, (item) => ({date: item.uploadedAt??'', name: item.title, status: item.status, expires: item.expiresAt??''})[sort.key], sort.direction, locale) : newest
  const header = (key: 'date' | 'name' | 'status' | 'expires', label: string) => <SortableColumnHeader direction={sort?.key === key ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, key, key === 'name' ? 'asc' : 'desc'))}>{label}</SortableColumnHeader>
  const create = async (file: File) => {
    if (createPending.current) return
    createPending.current = true
    setBusy(true)
    try {
      const title = [...file.name.replace(/\.mp4$/i,'').trim()].slice(0,180).join('') || t.newTitle
      const value = await cmsApi.createRecording(title, createKey.current)
      rememberRecordingFile(value.id, file)
      navigate(`/content/recordings/${value.id}`)
    } catch {
      toast.add({message: labels.saveError, tone: 'danger'})
    } finally { setBusy(false); createPending.current = false }
  }

  return <section className="page-stack cms-list-page recording-list-page">
    {unsaved.dialog}
    <h1 className="sr-only">{labels.title}</h1>
    <RecordingNavigation actions={<>
      {canWrite ? <RecordingSettings overflow onDirtyChange={setRetentionDirty} confirmDiscard={unsaved.confirmDiscard} onSaved={()=>{setLoading(true);setRetry(value=>value+1)}} /> : null}
      {canInvestigate ? <Button variant="secondary" onPress={() => navigate('/content/recordings/investigations')}><ScanSearch size={17} aria-hidden="true"/>{messages.investigate}</Button> : null}
      <StudioSourceSettings onBusyChange={setKeyBusy}/><VideoCreateMenu onUpload={()=>{setCreating(true);setSearchParams({})}}/>

</>}>
    {error ? <div className="error-notice" role="alert">{labels.loadError} <Button size="sm" variant="outline" onPress={() => {setLoading(true); setRetry((value) => value + 1)}}>{labels.reload}</Button></div> : null}
    <DataTableFrame className="cms-list-frame"><table className="data-table" aria-busy={loading}><thead><tr>{header('date', labels.uploadedAt)}{header('name', labels.name)}{header('status', labels.status)}{header('expires', labels.expires)}<th data-sort-excluded="action">{labels.actions}</th></tr></thead><tbody>
      {sorted.map((record) => <tr key={record.id}><td>{record.uploadedAt ? new Date(record.uploadedAt).toLocaleString(locale, {timeZone: 'Asia/Taipei'}) : t.pendingCompletion}</td><td data-column-kind="primary"><Link className="recording-title-link" to={`/content/recordings/${record.id}`}><strong>{record.title}</strong></Link></td><td><StatusBadge tone={record.status === 'published' ? 'success' : 'neutral'}>{record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now() ? t.expired : labels[record.status]}</StatusBadge></td><td>{record.expiresAt?new Date(record.expiresAt).toLocaleString(locale, {timeZone: 'Asia/Taipei'}):t.pendingCompletion}</td><td><Link className="table-row-action" to={`/content/recordings/${record.id}`}>{labels.open}</Link>{canInvestigate ? <Link className="table-row-action" to={`/content/recordings/investigations?recordingId=${encodeURIComponent(record.id)}`}>{messages.investigate}</Link> : null}</td></tr>)}
      {loading && !records.length ? <tr><td className="empty-table-cell" colSpan={5}><span role="status">{messages.loading}</span></td></tr> : null}
      {!loading && !error && !records.length ? <tr><td className="empty-table-cell" colSpan={5}>{labels.noRecords}</td></tr> : null}
    </tbody></table></DataTableFrame>
    </RecordingNavigation>
    <Modal isOpen={creating} onOpenChange={(open) => { if (!busy) { setCreating(open); if (!open) createKey.current = crypto.randomUUID() } }}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog"><Modal.Header><Modal.Heading>{labels.create}</Modal.Heading></Modal.Header><Modal.Body className="modal-form-grid">
      <RecordingFilePicker disabled={busy} onFile={(file) => void create(file)} />
      {busy ? <p role="status">{messages.loading}</p> : null}
    </Modal.Body><Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary" isDisabled={busy}>{messages.cancel}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
  </section>
}

import {BroadcastDefaultsSettings} from './BroadcastDefaultsSettings'
import { AccountSessionError } from '@hallelujahhomechurch/account-client'
import { Button, DataTableFrame, Modal, SortableColumnHeader, StatusBadge, useToast } from '@hallelujahhomechurch/ui'
import { ScanSearch, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { AdminPageHeader } from '../../components/patterns'
import { recordingTraceEnabled } from '../../auth/runtime-config'
import { hasPermission } from '../../lib/access-control'
import { CmsApiError, type AdminRecording } from '../../lib/cms-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'
import { recordingLabels } from './labels'
import { editorLabels } from './editor-labels'
import { RecordingFilePicker } from './RecordingFilePicker'
import { rememberRecordingFile } from './pending-file'
import { RecordingNavigation } from './RecordingNavigation'
import { RecordingSettings } from './RecordingSettings'
import {VideoCreateMenu} from './VideoCreateMenu'
import {RecordingThumbnail} from './RecordingThumbnail'
import './recording-library.css'

type ConfirmDeleteItem = {
  id: string
  version: number
  title: string
  status: AdminRecording['status']
  expiresAt: string | null
}

type DeleteFailureReason = 'conflict' | 'forbidden' | 'unauthorized' | 'notFound' | 'uncertain' | 'rateLimited' | 'general'

type BatchDeleteFailure = {
  id: string
  title: string
  reason: DeleteFailureReason
}

type BatchDeleteResult = {
  succeededCount: number
  failedItems: BatchDeleteFailure[]
  abortedCount: number
}

function classifyDeleteFailure(failure: unknown): DeleteFailureReason {
  if (failure instanceof AccountSessionError) {
    if (failure.status === 401) return 'unauthorized'
    if (failure.status === 403) return 'forbidden'
    if (failure.status === 429) return 'rateLimited'
  }
  if (failure instanceof CmsApiError) {
    if (failure.status === 401) return 'unauthorized'
    if (failure.status === 403) return 'forbidden'
    if (failure.status === 404) return 'notFound'
    if (failure.status === 412) return 'conflict'
    if (failure.status === 429) return 'rateLimited'
    return 'general'
  }
  if (failure instanceof TypeError) return 'uncertain'
  return 'general'
}

function isScopeInvalidationError(failure: unknown): boolean {
  return (failure instanceof AccountSessionError || failure instanceof CmsApiError) && [401, 403].includes(failure.status)
}

export function RecordingListPage({origin='upload'}:{origin?:'upload'|'live'}) {
  const live=origin==='live'
  const { cmsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const labels = recordingLabels[locale]
  const t = editorLabels[locale]
  const navigate = useNavigate()
  const [searchParams,setSearchParams] = useSearchParams()
  const toast = useToast()
  const canWrite = hasPermission(profile, 'cms:recordings:write')
  const canPublish = hasPermission(profile, 'cms:recordings:publish')
  const canInvestigate = recordingTraceEnabled && hasPermission(profile, 'cms:recordings:investigate')
  const [defaultsDirty, setDefaultsDirty] = useState(false)
  const [retentionDirty, setRetentionDirty] = useState(false)
  const [deletingProgress, setDeletingProgress] = useState<{ current: number; total: number; retryAfterSeconds?: number } | null>(null)
  const deleting = deletingProgress !== null
  const unsaved = useUnsavedChanges(retentionDirty || defaultsDirty, deleting)
  const [records, setRecords] = useState<AdminRecording[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [confirmSnapshot, setConfirmSnapshot] = useState<ConfirmDeleteItem[] | null>(null)
  const [confirmChecked, setConfirmChecked] = useState(false)
  const [deleteResult, setDeleteResult] = useState<BatchDeleteResult | null>(null)
  const selectAllRef = useRef<HTMLInputElement | null>(null)
  const canWriteRef = useRef(canWrite)
  canWriteRef.current = canWrite
  const canPublishRef = useRef(canPublish)
  canPublishRef.current = canPublish
  const scopeEpochRef = useRef(0)
  const permissionRevokedRef = useRef(false)
  const deletePendingRef = useRef(false)
  const deleteWaitRef = useRef<AbortController | null>(null)
  const identityKey = `${origin}:${profile?.id ?? ''}:${profile?.email ?? ''}:${profile === null ? 'anon' : 'auth'}`
  const permissionKey = `${canWrite}:${canPublish}`
  const prevIdentityRef = useRef(identityKey)
  const prevPermissionRef = useRef(permissionKey)
  const createKey = useRef(crypto.randomUUID())
  const createPending = useRef(false)
  const [creating, setCreating] = useState(!live&&searchParams.get('upload')==='1')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [sort, setSort] = useState<{key: 'date' | 'name' | 'status' | 'expires'; direction: SortDirection} | null>(null)

  useEffect(() => () => {
    deleteWaitRef.current?.abort()
    scopeEpochRef.current += 1
    deletePendingRef.current = false
  }, [])

  useEffect(() => {
    if (prevIdentityRef.current !== identityKey) {
      prevIdentityRef.current = identityKey
      prevPermissionRef.current = permissionKey
      scopeEpochRef.current += 1
      deleteWaitRef.current?.abort()
      deletePendingRef.current = false
      permissionRevokedRef.current = false
      setSelectedIds(new Set())
      setConfirmSnapshot(null)
      setConfirmChecked(false)
      setDeletingProgress(null)
      setDeleteResult(null)
      setRecords([])
      setError(false)
      return
    }
    if (prevPermissionRef.current !== permissionKey) {
      prevPermissionRef.current = permissionKey
      setSelectedIds(new Set())
      setConfirmSnapshot(null)
      setConfirmChecked(false)
      if (deletePendingRef.current) {
        permissionRevokedRef.current = true
        deleteWaitRef.current?.abort()
      } else {
        scopeEpochRef.current += 1
        setDeleteResult(null)
      }
    }
  }, [identityKey, permissionKey])

  useEffect(() => {
    if (deletePendingRef.current) return
    const controller = new AbortController()
    const epoch = scopeEpochRef.current
    setLoading(true)
    setConfirmSnapshot(null)
    setConfirmChecked(false)
    cmsApi.listRecordings(controller.signal, origin)
      .then((nextRecords) => {
        if (controller.signal.aborted || scopeEpochRef.current !== epoch) return
        setRecords(nextRecords)
        setError(false)
        const deletable = new Set(
          nextRecords
            .filter((item) => canWriteRef.current && (item.status !== 'published' || canPublishRef.current))
            .map((item) => item.id),
        )
        setSelectedIds((current) => {
          if (!current.size) return current
          const filtered = new Set([...current].filter((id) => deletable.has(id)))
          return filtered.size === current.size ? current : filtered
        })
      }).catch(() => { if (!controller.signal.aborted && scopeEpochRef.current === epoch) setError(true) })
      .finally(() => { if (!controller.signal.aborted && scopeEpochRef.current === epoch) setLoading(false) })
    return () => controller.abort()
  }, [identityKey, permissionKey, cmsApi, retry, origin])

  const recordedAt=(record:AdminRecording)=>live?record.broadcastStartedAt:record.uploadedAt
  const dateLabel=live?(locale==='en'?'Live started':locale==='zh-Hans'?'直播开始时间':'直播開始時間'):labels.uploadedAt
  const missingDate=live?(locale==='en'?'Not recorded':locale==='zh-Hans'?'未记录':'未記錄'):t.pendingCompletion
  const newest = [...records].sort((a, b) => (recordedAt(b)??'').localeCompare(recordedAt(a)??'') || a.id.localeCompare(b.id))
  const sorted = sort ? sortTableRows(newest, (item) => ({date: recordedAt(item)??'', name: item.title, status: item.status, expires: item.expiresAt??''})[sort.key], sort.direction, locale) : newest
  const canDeleteRecord = (record: AdminRecording) => canWrite && (record.status !== 'published' || canPublish)
  const deletableRecords = sorted.filter(canDeleteRecord)
  const selectedRecords = sorted.filter((record) => selectedIds.has(record.id) && canDeleteRecord(record))
  const allSelected = deletableRecords.length > 0 && selectedRecords.length === deletableRecords.length
  const someSelected = selectedRecords.length > 0 && !allSelected
  const showBatchBar = canWrite && (selectedRecords.length > 0 || deletingProgress !== null)
  const columnCount = canWrite ? 6 : 5

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected
    }
  }, [someSelected, allSelected, canWrite])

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

  const openDeleteConfirm = () => {
    if (deletePendingRef.current || loading || !selectedRecords.length) return
    setConfirmSnapshot(
      selectedRecords.map((record) => ({
        id: record.id,
        version: record.version,
        title: record.title,
        status: record.status,
        expiresAt: record.expiresAt,
      })),
    )
    setConfirmChecked(false)
  }

  const closeDeleteConfirm = () => {
    if (deletePendingRef.current) return
    setConfirmSnapshot(null)
    setConfirmChecked(false)
  }

  const executeBatchDelete = async () => {
    if (deletePendingRef.current || !confirmSnapshot?.length || !confirmChecked) return
    const snapshot = [...confirmSnapshot]
    const runEpoch = scopeEpochRef.current
    const waitController = new AbortController()
    deleteWaitRef.current = waitController
    deletePendingRef.current = true
    permissionRevokedRef.current = false
    setConfirmSnapshot(null)
    setConfirmChecked(false)
    setDeleteResult(null)
    setDeletingProgress({ current: 1, total: snapshot.length })

    let succeededCount = 0
    const failedItems: BatchDeleteFailure[] = []
    let abortedCount = 0

    try {
      batch: for (let index = 0; index < snapshot.length; index += 1) {
        const item = snapshot[index]
        if (scopeEpochRef.current !== runEpoch) return
        if (
          permissionRevokedRef.current ||
          !canWriteRef.current ||
          (item.status === 'published' && !canPublishRef.current)
        ) {
          abortedCount = snapshot.length - index
          break
        }
        setDeletingProgress({ current: index + 1, total: snapshot.length })
        try {
          for (let attempt = 0; ; attempt += 1) {
            if (scopeEpochRef.current !== runEpoch) return
            if (permissionRevokedRef.current) {
              abortedCount = snapshot.length - index
              break batch
            }
            setDeletingProgress({ current: index + 1, total: snapshot.length })
            try {
              await cmsApi.deleteRecording(item.id, item.version)
              break
            } catch (failure) {
              if (!(failure instanceof CmsApiError || failure instanceof AccountSessionError) || failure.status !== 429 || attempt >= 2) throw failure
              const retryAfterSeconds = 'retryAfterSeconds' in failure && typeof failure.retryAfterSeconds === 'number'
                ? Math.max(1, failure.retryAfterSeconds) : 2 ** attempt
              // Long cooldowns require a new user action; never retry before Retry-After.
              if (!Number.isFinite(retryAfterSeconds) || retryAfterSeconds > 30) throw failure
              setDeletingProgress({ current: index + 1, total: snapshot.length, retryAfterSeconds })
              await new Promise<void>((resolve) => {
                const done = () => { clearTimeout(timer); waitController.signal.removeEventListener('abort', done); resolve() }
                const timer = setTimeout(done, retryAfterSeconds * 1000)
                waitController.signal.addEventListener('abort', done, { once: true })
                if (waitController.signal.aborted) done()
              })
            }
          }
          try {
            const storageKey = `hhc-recording-source:${item.id}`
            localStorage.removeItem(storageKey)
            localStorage.removeItem(`${storageKey}:source`)
          } catch {
            // Local storage cleanup failure must not report remote deletion as failed.
          }
          if (scopeEpochRef.current !== runEpoch) return
          succeededCount += 1
          setRecords((current) => current.filter((record) => record.id !== item.id))
          setSelectedIds((current) => {
            if (!current.has(item.id)) return current
            const next = new Set(current)
            next.delete(item.id)
            return next
          })
        } catch (failure) {
          if (scopeEpochRef.current !== runEpoch) return
          const reason = classifyDeleteFailure(failure)
          failedItems.push({ id: item.id, title: item.title, reason })
          if (isScopeInvalidationError(failure) || reason === 'rateLimited') {
            abortedCount = snapshot.length - index - 1
            break
          }
        }
      }
      if (scopeEpochRef.current === runEpoch) {
        setDeleteResult({ succeededCount, failedItems, abortedCount })
      }
    } finally {
      if (scopeEpochRef.current === runEpoch) {
        if (permissionRevokedRef.current) setRetry((value) => value + 1)
        deletePendingRef.current = false
        permissionRevokedRef.current = false
        setDeletingProgress(null)
        deleteWaitRef.current = null
      }
    }
  }

  const failureReasonLabel = (reason: DeleteFailureReason) => ({
    conflict: labels.deleteFailureConflict,
    forbidden: labels.deleteFailureForbidden,
    unauthorized: labels.deleteFailureUnauthorized,
    notFound: labels.deleteFailureNotFound,
    uncertain: labels.deleteFailureUncertain,
    rateLimited: labels.deleteFailureRateLimited,
    general: labels.deleteFailureGeneral,
  })[reason]

  return <section className="page-stack cms-list-page admin-list-page recording-list-page">
    {unsaved.dialog}
    <AdminPageHeader title={labels.title} countLabel={records.length ? String(records.length) : undefined} />
    <RecordingNavigation actions={<>
      {live && !deleting ? <BroadcastDefaultsSettings onDirtyChange={setDefaultsDirty} confirmDiscard={unsaved.confirmDiscard}/> : null}
      {canWrite ? <RecordingSettings isDisabled={deleting} onDirtyChange={setRetentionDirty} confirmDiscard={unsaved.confirmDiscard} onSaved={()=>{setLoading(true);setRetry(value=>value+1)}} /> : null}
      {canInvestigate ? <Button variant="secondary" isDisabled={deleting} onPress={() => navigate('/content/recordings/investigations')}><ScanSearch size={17} aria-hidden="true"/>{messages.investigate}</Button> : null}
      <VideoCreateMenu isDisabled={deleting} onUpload={live?undefined:()=>{if(!deleting){setCreating(true);setSearchParams({})}}}/>

</>}>
    {error ? <div className="error-notice" role="alert">{labels.loadError} <Button size="sm" variant="outline" isDisabled={deleting} onPress={() => {setLoading(true); setRetry((value) => value + 1)}}>{labels.reload}</Button></div> : null}
    {deleteResult ? (
      deleteResult.failedItems.length === 0 && deleteResult.abortedCount === 0 ? (
        <div className="notice recording-batch-result" role="status">
          <span>
            {deleteResult.succeededCount === 1
              ? labels.batchDeleteSuccessOne
              : labels.batchDeleteSuccess.replace('{count}', String(deleteResult.succeededCount))}
          </span>
        </div>
      ) : (
        <div className="error-notice recording-batch-result" role="alert">
          <div className="recording-batch-result-header">
            <strong>
              {(deleteResult.abortedCount > 0 ? labels.batchDeletePartialAborted : labels.batchDeletePartial)
                .replace('{succeeded}', String(deleteResult.succeededCount))
                .replace('{failed}', String(deleteResult.failedItems.length))
                .replace('{aborted}', String(deleteResult.abortedCount))}
            </strong>
            <Button
              size="sm"
              variant="outline"
              isDisabled={loading || deleting}
              onPress={() => {
                setDeleteResult(null)
                setLoading(true)
                setRetry((value) => value + 1)
              }}
            >
              {labels.reload}
            </Button>
          </div>
          {deleteResult.failedItems.length > 0 ? (
            <ul className="recording-batch-failure-list">
              {deleteResult.failedItems.map((item) => (
                <li key={item.id}>
                  <strong>{item.title}</strong>: {failureReasonLabel(item.reason)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )
    ) : null}
    {showBatchBar ? (
      <div className="recording-batch-bar" role="toolbar" aria-label={labels.deleteSelected}>
        <div className="recording-batch-bar-left">
          <span className="recording-batch-count" role={deletingProgress ? 'status' : undefined} aria-live={deletingProgress ? 'polite' : undefined}>
            {deletingProgress
              ? (deletingProgress.retryAfterSeconds === undefined ? labels.deletingProgress : labels.deletingCooldown.replace('{seconds}', String(deletingProgress.retryAfterSeconds)))
                  .replace('{current}', String(deletingProgress.current))
                  .replace('{total}', String(deletingProgress.total))
              : labels.selectedCount.replace('{count}', String(selectedRecords.length))}
          </span>
          <Button size="sm" variant="tertiary" isDisabled={deleting} onPress={() => setSelectedIds(new Set())}>
            {labels.clearSelection}
          </Button>
        </div>
        <div className="recording-batch-bar-actions">
          <Button
            size="sm"
            variant="secondary"
            className="recording-batch-delete-button"
            isDisabled={loading || deleting || selectedRecords.length === 0}
            onPress={openDeleteConfirm}
          >
            <Trash2 size={16} aria-hidden="true" />
            {labels.deleteSelected}
          </Button>
        </div>
      </div>
    ) : null}
    <DataTableFrame className="cms-list-frame"><table className="data-table" aria-busy={loading}><thead><tr>{canWrite ? <th className="recording-select-cell" data-sort-excluded="action"><label className="recording-select-target"><input ref={selectAllRef} type="checkbox" className="recording-select-checkbox" aria-label={labels.selectAll} aria-checked={someSelected ? 'mixed' : allSelected} checked={allSelected} disabled={loading || deleting || deletableRecords.length === 0} onChange={() => { if (deleting) return; if (allSelected) setSelectedIds(new Set()); else setSelectedIds(new Set(deletableRecords.map((item) => item.id))) }} /></label></th> : null}{header('name', labels.name)}{header('date', dateLabel)}{header('status', labels.status)}{header('expires', labels.expires)}<th data-sort-excluded="action">{labels.actions}</th></tr></thead><tbody>
      {sorted.map((record) => {
        const rowDeletable = canDeleteRecord(record)
        const rowSelected = rowDeletable && selectedIds.has(record.id)
        const disabledReasonId = `recording-delete-disabled-${record.id}`
        return <tr key={record.id} className={rowSelected ? 'is-selected' : undefined}>
          {canWrite ? <td className="recording-select-cell"><label className="recording-select-target"><input type="checkbox" className="recording-select-checkbox" aria-label={labels.selectItem.replace('{title}', record.title)} aria-describedby={!rowDeletable ? disabledReasonId : undefined} title={!rowDeletable ? labels.publishRequiredToDelete : undefined} checked={rowSelected} disabled={deleting || !rowDeletable} onChange={(event) => { if (deleting || !rowDeletable) return; const checked = event.currentTarget.checked; setSelectedIds((current) => { const next = new Set(current); if (checked) next.add(record.id); else next.delete(record.id); return next }) }} /></label>{!rowDeletable ? <span id={disabledReasonId} className="sr-only">{labels.publishRequiredToDelete}</span> : null}</td> : null}
          <td data-column-kind="primary"><Link className="recording-list-content" to={`/content/recordings/${record.id}`}><RecordingThumbnail record={record}/><strong>{record.title}</strong></Link></td>
          <td>{recordedAt(record)?<time dateTime={recordedAt(record)!}>{new Date(recordedAt(record)!).toLocaleString(locale,{timeZone:'Asia/Taipei'})}</time>:missingDate}</td>
          <td><StatusBadge tone={record.expiresAt&&Date.parse(record.expiresAt)<=Date.now()?'neutral':record.status==='published'?'success':'neutral'}>{record.expiresAt&&Date.parse(record.expiresAt)<=Date.now()?t.awaitingCleanup:labels[record.status]}</StatusBadge></td>
          <td>{record.permanentRetention?t.permanent:record.expiresAt?<time dateTime={record.expiresAt}>{new Date(record.expiresAt).toLocaleString(locale,{timeZone:'Asia/Taipei'})}</time>:t.pendingCompletion}</td>
          <td><Link className="table-row-action" to={`/content/recordings/${record.id}`}>{labels.open}</Link>{canInvestigate?<Link className="table-row-action" to={`/content/recordings/investigations?recordingId=${encodeURIComponent(record.id)}`}>{messages.investigate}</Link>:null}</td>
        </tr>
      })}
      {loading && !records.length ? <tr><td className="empty-table-cell" colSpan={columnCount}><span role="status">{messages.loading}</span></td></tr> : null}
      {!loading && !error && !records.length ? <tr><td className="empty-table-cell" colSpan={columnCount}>{labels.noRecords}</td></tr> : null}
    </tbody></table></DataTableFrame>
    </RecordingNavigation>
    <Modal isOpen={confirmSnapshot !== null} onOpenChange={(open) => { if (!open) closeDeleteConfirm() }}>
      <Modal.Backdrop className="modal-backdrop">
        <Modal.Container className="modal-container" placement="center">
          <Modal.Dialog className="modal-dialog">
            <Modal.Header>
              <Modal.Heading>
                {confirmSnapshot?.length === 1
                  ? labels.batchDeleteTitleOne
                  : labels.batchDeleteTitle.replace('{count}', String(confirmSnapshot?.length ?? 0))}
              </Modal.Heading>
            </Modal.Header>
            <Modal.Body className="modal-form-grid">
              <p className="modal-copy">{labels.batchDeleteWarning}</p>
              {confirmSnapshot?.length ? (
                <ul className="recording-delete-confirm-list" aria-label={labels.name}>
                  {confirmSnapshot.map((item) => {
                    const itemExpired = Boolean(item.expiresAt && Date.parse(item.expiresAt) <= Date.now())
                    return (
                      <li key={item.id}>
                        <strong>{item.title}</strong>
                        <StatusBadge tone={itemExpired ? 'neutral' : item.status === 'published' ? 'success' : 'neutral'}>
                          {itemExpired ? t.expired : labels[item.status]}
                        </StatusBadge>
                      </li>
                    )
                  })}
                </ul>
              ) : null}
              <label className="recording-confirm-checkbox">
                <input
                  type="checkbox"
                  checked={confirmChecked}
                  disabled={deleting}
                  onChange={(event) => setConfirmChecked(event.currentTarget.checked)}
                />
                <span>{labels.batchDeleteAcknowledge}</span>
              </label>
            </Modal.Body>
            <Modal.Footer className="modal-actions">
              <Button variant="tertiary" isDisabled={deleting} onPress={closeDeleteConfirm}>
                {labels.cancel}
              </Button>
              <Button
                variant="danger"
                isDisabled={!confirmChecked || deleting || !confirmSnapshot?.length}
                onPress={() => void executeBatchDelete()}
              >
                {confirmSnapshot?.length === 1
                  ? labels.batchDeleteConfirmOne
                  : labels.batchDeleteConfirm.replace('{count}', String(confirmSnapshot?.length ?? 0))}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
    <Modal isOpen={creating} onOpenChange={(open) => { if (!busy) { setCreating(open); if (!open) createKey.current = crypto.randomUUID() } }}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog"><Modal.Header><Modal.Heading>{labels.create}</Modal.Heading></Modal.Header><Modal.Body className="modal-form-grid">
      <RecordingFilePicker disabled={busy} onFile={(file) => void create(file)} />
      {busy ? <p role="status">{messages.loading}</p> : null}
    </Modal.Body><Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary" isDisabled={busy}>{messages.cancel}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
  </section>
}

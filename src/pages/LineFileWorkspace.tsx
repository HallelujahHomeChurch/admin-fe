import {
  Button,
  Input,
  Label,
  Select,
  TextField,
} from '@hallelujahhomechurch/ui'
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AdminPageHeader, AdminSectionCard } from '../components/patterns'
import { ApiError } from '../lib/api'
import { useLineHarnessApi } from '../lib/use-line-harness-api'
import {
  createLineHarnessApi,
  type HarnessFile,
  type HarnessFileReceipt,
  type HarnessFileStatus,
  type HarnessGroup,
} from '../lib/line-harness-api'
import { useLocale } from '../preferences/locale-context'
import { fileCopy } from './line-file-copy'
import './line-files.css'

type Api = ReturnType<typeof createLineHarnessApi>
type Copy = typeof fileCopy.zh
type Folder = { id: string; name: string }
const attentionQueueOption = 'view:inbox' // Asset identifiers cannot contain a colon.
const statuses = Object.keys(fileCopy.en.states) as HarnessFileStatus[]
const forbidden = (error: unknown) =>
  error instanceof ApiError && [401, 403].includes(error.status)
const fileWrites = new Set<string>()
const receiptEvent = 'hhc-line-file-receipt-change'
type ReceiptChange = { storageKey: string; refreshFiles: boolean }
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

function loadReceipt(key: string): HarnessFileReceipt | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    return value &&
      uuid.test(value.id) &&
      uuid.test(value.operationId) &&
      ['remove', 'retry'].includes(value.action) &&
      typeof value.expectedRevision === 'string' &&
      value.expectedRevision.length > 0
      ? value
      : null
  } catch {
    return null
  }
}

function useFolderName(
  api: Api,
  id: string | null,
  known: string | undefined,
  onDeny: () => void,
) {
  const [resolved, setResolved] = useState<Folder | null>(null)
  const [unavailable, setUnavailable] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setResolved(null)
    setUnavailable(null)
    if (id && !known) {
      void api
        .collectionById(id)
        .then((folder) => {
          if (!active) return
          if (folder) setResolved(folder)
          else setUnavailable(id)
        })
        .catch((error) => {
          if (!active) return
          if (forbidden(error)) onDeny()
          else setUnavailable(id)
        })
    }
    return () => {
      active = false
    }
  }, [api, id, known, onDeny, attempt])
  return {
    name: known || (resolved?.id === id ? resolved?.name : undefined),
    failed: Boolean(id && unavailable === id),
    retry: () => setAttempt((value) => value + 1),
  }
}

export function LineFileWorkspace({ actor }: { actor: string }) {
  const { locale } = useLocale()
  const t = locale.startsWith('zh') ? fileCopy.zh : fileCopy.en
  const [params, setParams] = useSearchParams()
  const api = useLineHarnessApi()
  const [folders, setFolders] = useState<Folder[]>([])
  const [folderCursor, setFolderCursor] = useState('')
  const [folderBusy, setFolderBusy] = useState(true)
  const [folderError, setFolderError] = useState(false)
  const [denied, setDenied] = useState(false)
  const [revision, setRevision] = useState(0)
  const folderLoad = useRef<symbol | null>(null)
  useEffect(() => {
    const request = Symbol()
    folderLoad.current = request
    setFolderBusy(true)
    setFolderError(false)
    setFolders([])
    setFolderCursor('')
    void api
      .collections()
      .then((page) => {
        if (folderLoad.current !== request) return
        setFolders(page.collections)
        setFolderCursor(page.hasMore ? (page.cursor ?? '') : '')
      })
      .catch((error) => {
        if (folderLoad.current !== request) return
        if (forbidden(error)) setDenied(true)
        else setFolderError(true)
      })
      .finally(() => {
        if (folderLoad.current === request) setFolderBusy(false)
      })
    return () => {
      folderLoad.current = null
    }
  }, [api, revision])
  async function moreFolders() {
    const request = Symbol()
    folderLoad.current = request
    setFolderBusy(true)
    setFolderError(false)
    try {
      const page = await api.collections(folderCursor)
      if (folderLoad.current !== request) return
      setFolders((current) => [
        ...current,
        ...page.collections.filter(
          (next) => !current.some((f) => f.id === next.id),
        ),
      ])
      setFolderCursor(page.hasMore ? (page.cursor ?? '') : '')
    } catch (error) {
      if (folderLoad.current !== request) return
      if (forbidden(error)) setDenied(true)
      else setFolderError(true)
    } finally {
      if (folderLoad.current === request) setFolderBusy(false)
    }
  }
  const inbox = params.get('inbox') === '1'
  const folder = inbox ? null : (params.get('folder') ?? folders[0]?.id ?? null)
  const group = params.get('group')
  const deny = useCallback(() => setDenied(true), [])
  const { name } = useFolderName(
    api,
    denied || folderBusy ? null : folder,
    folders.find((f) => f.id === folder)?.name,
    deny,
  )
  const folderChoices = folder && name && !folders.some(f => f.id === folder)
    ? [...folders, { id: folder, name }]
    : folders
  function reload() {
    setFolderBusy(true)
    setFolders([])
    setDenied(false)
    setRevision((n) => n + 1)
  }
  return (
    <section className="page-stack">
      <AdminPageHeader
        title={t.title}
        actions={
          <Button variant="outline" onPress={reload}>
            {t.reload}
          </Button>
        }
      />
      <div className="line-file-workspace">
        <nav className="line-file-rail" aria-label={t.folders}>
          <h2>{t.folders}</h2>
          {!denied && folderChoices.length > 0 && (
            <div className="line-file-mobile-folder">
              <Select
                label={t.folders}
                selectedKey={inbox ? attentionQueueOption : (folder ?? undefined)}
                items={[
                  ...folderChoices.map((f) => ({ id: f.id, label: f.name })),
                  { id: attentionQueueOption, label: t.inbox },
                ]}
                onSelectionChange={(key) => {
                  if (key)
                    setParams(
                      key === attentionQueueOption
                        ? { inbox: '1' }
                        : { folder: String(key) },
                    )
                }}
              />
            </div>
          )}
          {!denied &&
            folders.map((f) => (
              <button
                key={f.id}
                type="button"
                className="line-file-desktop-folder"
                aria-current={folder === f.id ? 'page' : undefined}
                onClick={() => setParams({ folder: f.id })}
              >
                {f.name}
              </button>
            ))}
          {!denied && folderCursor && (
            <Button
              isDisabled={folderBusy}
              variant="ghost"
              onPress={() => void moreFolders()}
            >
              {t.moreFolders}
            </Button>
          )}
          {!folderBusy && !folderError && !denied && !folders.length && (
            <p>{t.emptyFolders}</p>
          )}
          {folderError && !denied && <p role="status">{t.unavailable}</p>}
          <button
            type="button"
            aria-current={inbox ? 'page' : undefined}
            onClick={() => setParams({ inbox: '1' })}
          >
            {t.inbox}
          </button>
          <Link to="?view=pending">{t.pending}</Link>
          <Link to="?view=groups">{t.groups}</Link>
          <details>
            <summary>{t.add}</summary>
            <p>{t.instructions}</p>
          </details>
        </nav>
        {denied ? (
          <p role="alert">{t.forbidden}</p>
        ) : folderBusy && !folders.length && !inbox ? (
          <p role="status">{t.loading}</p>
        ) : (
          <FileList
            key={JSON.stringify([folder, inbox, group, revision])}
            {...{ api, t, locale, actor, folder, folders, group, inbox }}
            activeFolderName={name}
            title={
              inbox ? t.inbox : (name ?? (folder ? t.unknownFolder : t.all))
            }
            onDeny={deny}
          />
        )}
      </div>
    </section>
  )
}

function FolderSource({
  api,
  folder,
  t,
  onDeny,
}: {
  api: Api
  folder: string
  t: Copy
  onDeny: () => void
}) {
  const [source, setSource] = useState<HarnessGroup | null>(null)
  const [readers, setReaders] = useState<string[] | null>(null)
  const [unverifiedReaders, setUnverifiedReaders] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const scope = useRef<symbol | null>(null)
  useEffect(() => {
    const current = Symbol()
    scope.current = current
    setSource(null)
    setReaders(null)
    setError(false)
    setBusy(false)
    void api
      .groups({ collectionId: folder })
      .then((page) => {
        if (scope.current === current)
          setSource(
            page.groups.find(
              (g) =>
                g.collection_id === folder &&
                !g.bookingOnly &&
                g.state !== 'deleted',
            ) ?? null,
          )
      })
      .catch((e) => {
        if (scope.current !== current) return
        if (forbidden(e)) onDeny()
        else setError(true)
      })
    return () => {
      scope.current = null
    }
  }, [api, folder, revision, onDeny])
  async function showReaders() {
    const current = scope.current
    if (!source || !current) return
    setReaders(null)
    setUnverifiedReaders(false)
    setBusy(true)
    setError(false)
    try {
      const page = await api.readers(source.id)
      if (scope.current !== current) return
      if (page.collectionId !== folder) {
        setUnverifiedReaders(true)
        setRevision(n => n + 1)
        return
      }
      setReaders(page.readers.map((r) => r.label || r.subjectId))
    } catch (e) {
      if (scope.current !== current) return
      if (forbidden(e)) onDeny()
      else setError(true)
    } finally {
      if (scope.current === current) setBusy(false)
    }
  }
  return (
    <div className="line-file-source">
      {source && (
        <>
          <Link to={`?view=groups&group=${encodeURIComponent(source.id)}`}>
            {t.source} · {source.display_name || t.unknownGroup}
          </Link>
          <Button
            variant="ghost"
            isDisabled={busy}
            onPress={() => void showReaders()}
          >
            {t.readers}
          </Button>
        </>
      )}
      {unverifiedReaders && <p role="status">{t.unverifiedReaders}</p>}
      {readers && <p role="status">{readers.join('、') || t.noReaders}</p>}
      {error && (
        <Button variant="ghost" onPress={() => setRevision((n) => n + 1)}>
          {t.reload} · {t.source}
        </Button>
      )}
    </div>
  )
}
function FileIndexNotice({ file, t }: { file: HarnessFile; t: Copy }) {
  if (file.indexStatus !== 'failed') return null
  return <p>{file.status === 'available' ? t.indexFailedAvailable : t.indexFailed}</p>
}

function FileList({
  api,
  t,
  locale,
  actor,
  folder,
  folders,
  group,
  inbox,
  title,
  activeFolderName,
  onDeny,
}: {
  api: Api
  t: Copy
  locale: string
  actor: string
  folder: string | null
  folders: Folder[]
  group: string | null
  inbox: boolean
  title: string
  activeFolderName?: string
  onDeny: () => void
}) {
  const [input, setInput] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<HarnessFileStatus | ''>('')
  const [rows, setRows] = useState<HarnessFile[]>([])
  const [cursor, setCursor] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [detail, setDetail] = useState<string | null>(null)
  const [preview, setPreview] = useState<HarnessFile | null>(null)
  const detailFile = detail
    ? rows.find((file) => file.id === detail)
    : undefined
  const detailFolderId = detailFile?.collectionId ?? null
  const destination = useFolderName(
    api,
    detailFolderId === folder ? null : detailFolderId,
    detailFolderId === folder
      ? activeFolderName
      : folders.find((f) => f.id === detailFolderId)?.name,
    onDeny,
  )
  const scopeVerified = Boolean(
    detailFile?.name.trim() && detailFile.groupName?.trim() && destination.name,
  )
  const storageKey = `hhc-line-file-action:${actor}`
  const [receipt, setReceipt] = useState(() => loadReceipt(storageKey))
  const [writing, setWriting] = useState(() => fileWrites.has(storageKey))
  const [notice, setNotice] = useState('')
  useEffect(() => {
    function syncReceipt(event: Event) {
      const change = (event as CustomEvent<ReceiptChange>).detail
      if (change.storageKey !== storageKey) return
      if (change.refreshFiles) setRevision(n => n + 1)
      setReceipt(loadReceipt(storageKey))
      setWriting(fileWrites.has(storageKey))
    }
    window.addEventListener(receiptEvent, syncReceipt)
    return () => window.removeEventListener(receiptEvent, syncReceipt)
  }, [storageKey])
  const generation = useRef<symbol | null>(null)
  const filters = useMemo(
    () => ({
      ...(folder ? { collectionId: folder } : {}),
      ...(group ? { groupId: group } : {}),
      ...(inbox ? { attentionOnly: true } : {}),
      ...(status ? { status } : {}),
      ...(query ? { query } : {}),
    }),
    [folder, group, status, query, inbox],
  )
  useEffect(() => {
    const current = Symbol()
    generation.current = current
    setRows([])
    setCursor('')
    setError('')
    setDetail(null)
    setPreview(null)
    setBusy(true)
    void api
      .files(filters)
      .then((page) => {
        if (current !== generation.current) return
        setRows(page.files)
        setCursor(page.hasMore ? (page.cursor ?? '') : '')
      })
      .catch((e) => {
        if (current !== generation.current) return
        if (forbidden(e)) onDeny()
        else setError(t.failed)
      })
      .finally(() => {
        if (current === generation.current) setBusy(false)
      })
    return () => {
      generation.current = null
    }
  }, [api, filters, revision, t, onDeny])
  async function more() {
    const current = generation.current
    setBusy(true)
    setError('')
    try {
      const page = await api.files({ ...filters, cursor })
      if (current !== generation.current) return
      setRows((old) => [
        ...old,
        ...page.files.filter(
          (file) => !old.some((prev) => prev.id === file.id),
        ),
      ])
      setCursor(page.hasMore ? (page.cursor ?? '') : '')
    } catch (e) {
      if (current !== generation.current) return
      if (forbidden(e)) onDeny()
      else setError(t.failed)
    } finally {
      if (current === generation.current) setBusy(false)
    }
  }
  async function mutate(op: HarnessFileReceipt) {
    const previous = loadReceipt(storageKey)
    if (
      fileWrites.has(storageKey) ||
      (previous && previous.operationId !== op.operationId)
    )
      return
    let refreshFiles = false
    fileWrites.add(storageKey)
    setNotice('')
    setWriting(true)
    try {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(op))
      } catch {
        setNotice(t.store)
        return
      }
      setReceipt(op)
      setPreview(null)
      const result = await api.applyFileAction(op)
      if (result.state !== 'completed') throw Error('Unconfirmed action')
      sessionStorage.removeItem(storageKey)
      setReceipt(null)
      setNotice(t.sent)
      refreshFiles = true
    } catch (e) {
      if (forbidden(e)) {
        onDeny()
        return
      }
      if (
        e instanceof ApiError &&
        [400, 404, 409, 410, 422].includes(e.status)
      ) {
        sessionStorage.removeItem(storageKey)
        setReceipt(null)
        setNotice(t.conflict)
        refreshFiles = true
      } else setNotice(t.uncertain)
    } finally {
      fileWrites.delete(storageKey)
      setWriting(false)
      window.dispatchEvent(
        new CustomEvent<ReceiptChange>(receiptEvent, { detail: { storageKey, refreshFiles } }),
      )
    }
  }
  function action(file: HarnessFile, action: HarnessFileReceipt['action']) {
    if (receipt || fileWrites.has(storageKey)) return
    void mutate({
      id: file.id,
      action,
      expectedRevision: file.revision,
      operationId: crypto.randomUUID(),
    })
  }
  const downloadController = useRef<AbortController | null>(null)
  const [downloading, setDownloading] = useState(false)
  useEffect(() => {
    setDownloading(false)
    return () => {
      downloadController.current?.abort()
      downloadController.current = null
    }
  }, [detail])
  async function download(file: HarnessFile) {
    if (downloadController.current) return
    const controller = new AbortController()
    downloadController.current = controller
    setDownloading(true)
    setNotice('')
    try {
      const blob = await api.download(file, controller.signal)
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.name || 'attachment'
      document.body.append(link)
      try {
        link.click()
      } finally {
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 0)
      }
    } catch {
      if (!controller.signal.aborted) setNotice(t.downloadError)
    } finally {
      if (downloadController.current === controller) {
        downloadController.current = null
        setDownloading(false)
      }
    }
  }
  const fmt = (date: string) => new Date(date).toLocaleString(locale)
  return (
    <div className="line-file-main">
      <AdminSectionCard
        title={title}
        description={group ? t.groupFilter : undefined}
      >
        {folder && <FolderSource {...{ api, folder, t, onDeny }} />}
        <form
          className="line-file-filters"
          onSubmit={(e) => {
            e.preventDefault()
            setQuery(input.trim())
          }}
        >
          <TextField value={input} onChange={setInput}>
            <Label>{t.search}</Label>
            <Input maxLength={120} />
          </TextField>
          {!inbox && (
            <Select
              label={t.status}
              selectedKey={status || 'all'}
              items={[
                { id: 'all', label: t.any },
                ...statuses.map((id) => ({ id, label: t.states[id] })),
              ]}
              onSelectionChange={(key) =>
                setStatus(statuses.find((id) => id === key) ?? '')
              }
            />
          )}
          <Button type="submit" variant="outline">
            {t.apply}
          </Button>
        </form>
        {error && (
          <p role="alert">
            {error}{' '}
            <Button variant="ghost" onPress={() => setRevision((n) => n + 1)}>
              {t.reload}
            </Button>
          </p>
        )}
        {busy && <p role="status">{t.loading}</p>}
        {notice && <p role="status">{notice}</p>}
        {receipt && (
          <div role="status">
            {!notice && t.uncertain}{' '}
            <Button isDisabled={writing} onPress={() => void mutate(receipt)}>
              {t.recover}
            </Button>
          </div>
        )}
        {!busy && !error && !rows.length && <p>{t.none}</p>}
        {rows.length > 0 && (
          <div className="line-file-table-wrap">
            <table className="line-file-list">
              <thead>
                <tr>
                  {[t.name, t.source, t.received, t.status].map((label) => (
                    <th key={label} scope="col" data-sort-excluded="line-file-cursor-order">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((file) => (
                  <Fragment key={file.id}>
                    <tr>
                      <th scope="row" data-sort-excluded="detail">
                        <button
                          type="button"
                          aria-expanded={detail === file.id}
                          onClick={() => {
                            setPreview(null)
                            setDetail(detail === file.id ? null : file.id)
                          }}
                        >
                          {file.name}
                        </button>
                      </th>
                      <td>{file.groupName || t.unknownGroup}</td>
                      <td>
                        <time dateTime={file.receivedAt}>
                          {fmt(file.receivedAt)}
                        </time>
                      </td>
                      <td>
                        <span
                          className={`line-file-state state-${file.status}`}
                        >
                          {t.states[file.status]}
                        </span>
                        <FileIndexNotice file={file} t={t} />
                      </td>
                    </tr>
                    {detail === file.id && (
                      <tr className="line-file-detail-row">
                        <td colSpan={4}>
                          <section
                            className="line-file-detail"
                            aria-label={t.details}
                          >
                            <dl>
                              <dt>{t.folder}</dt>
                              <dd>
                                {destination.name ?? t.unknownFolder}
                                {destination.failed && (
                                  <Button
                                    variant="ghost"
                                    onPress={destination.retry}
                                  >
                                    {t.reload}
                                  </Button>
                                )}
                              </dd>
                              <dt>{t.expires}</dt>
                              <dd>{fmt(file.expiresAt)}</dd>
                              {file.reason && (
                                <>
                                  <dt>{t.reason}</dt>
                                  <dd>
                                    {t.reasons[
                                      file.reason as keyof typeof t.reasons
                                    ] ?? t.states[file.status]}
                                  </dd>
                                </>
                              )}
                            </dl>
                            <FileIndexNotice file={file} t={t} />
                            <Link
                              to={`?view=groups&group=${encodeURIComponent(file.groupId)}`}
                            >
                              {t.setup}
                            </Link>
                            {file.status === 'available' &&
                              file.itemId &&
                              file.collectionId && (
                                <Button
                                  variant="outline"
                                  isDisabled={downloading}
                                  onPress={() => void download(file)}
                                >
                                  {t.download}
                                </Button>
                              )}
                            {file.canRetry && (
                              <Button
                                isDisabled={writing || Boolean(receipt)}
                                onPress={() => action(file, 'retry')}
                              >
                                {t.retry}
                              </Button>
                            )}
                            {file.canRemove && !scopeVerified && (
                              <p>{t.removeUnavailable}</p>
                            )}
                            {file.canRemove && !preview && (
                              <Button
                                variant="outline"
                                isDisabled={
                                  !scopeVerified || writing || Boolean(receipt)
                                }
                                onPress={() => setPreview(file)}
                              >
                                {t.remove}
                              </Button>
                            )}
                            {preview?.id === file.id && (
                              <section aria-label={t.removeConfirm}>
                                <p>
                                  <strong>{file.name}</strong> ·{' '}
                                  {file.groupName || t.unknownGroup} ·{' '}
                                  {destination.name}
                                </p>
                                <p>{t.impact}</p>
                                <Button
                                  isDisabled={
                                    !scopeVerified ||
                                    writing ||
                                    Boolean(receipt)
                                  }
                                  onPress={() => action(preview, 'remove')}
                                >
                                  {t.removeConfirm}
                                </Button>
                                <Button
                                  variant="ghost"
                                  onPress={() => setPreview(null)}
                                >
                                  {t.cancel}
                                </Button>
                              </section>
                            )}
                          </section>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {cursor && (
          <Button
            isDisabled={busy}
            variant="outline"
            onPress={() => void more()}
          >
            {t.more}
          </Button>
        )}
      </AdminSectionCard>
    </div>
  )
}

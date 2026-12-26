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
import { ChevronRight, CircleAlert, CornerDownRight, Image as ImageIcon } from 'lucide-react'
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
import { LineSetupGuide, LineWorkspaceNav } from './LineWorkspaceNav'
import { fileCopy } from './line-file-copy'
import './line-files.css'

type Api = ReturnType<typeof createLineHarnessApi>
type Copy = typeof fileCopy.zh
type Folder = { id: string; name: string }
const allFolders = 'view:all' // Asset identifiers cannot contain a colon.
const statuses = Object.keys(fileCopy.en.states) as HarnessFileStatus[]
const forbidden = (error: unknown) =>
  error instanceof ApiError && [401, 403].includes(error.status)
const fileWrites = new Set<string>()
const receiptEvent = 'hhc-line-file-receipt-change'
type ReceiptChange = { storageKey: string; refreshFiles: boolean }
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

const imageExtension = /\.(?:jpe?g|png|gif|webp|heic|heif|avif)$/i
const receiptTime = new Intl.DateTimeFormat('zh-TW', {
  hourCycle: 'h23',
  timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})

function photoCode(name: string) {
  const stem = name.replace(imageExtension, '')
  return name !== stem && uuid.test(stem) ? stem.slice(-6).toUpperCase() : null
}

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
  const folder = inbox ? null : (params.get('folder') || null)
  const group = params.get('group')
  const deny = useCallback(() => setDenied(true), [])
  const { name, failed: labelFailed, retry: retryLabel } = useFolderName(
    api,
    denied || (folderBusy && !folders.length) ? null : folder,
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
    <section className="page-stack line-files-page">
      <AdminPageHeader
        title={t.title}
        actions={
          <Button variant="outline" onPress={reload}>
            {t.reload}
          </Button>
        }
      />
      <LineWorkspaceNav active={inbox ? 'inbox' : 'all'} />
      <div className="line-file-workspace">
        {!denied && !inbox && <LineSetupGuide />}
        {folderError && !denied && <p role="status">{t.unavailable}</p>}
        {denied ? (
          <p role="alert">{t.forbidden}</p>
        ) : folderBusy && !folders.length && !inbox ? (
          <p role="status">{t.loading}</p>
        ) : (
          <FileList
            key={JSON.stringify([folder, inbox, group, revision])}
            {...{ api, t, locale, actor, folder, folders, group, inbox }}
            folderFilter={!inbox && !group && (
              <div className="line-destination-filter">
                <Select
                  label={t.folders}
                  selectedKey={folder ?? allFolders}
                  items={[
                    { id: allFolders, label: t.everyFolder },
                    ...folderChoices.map(f => ({ id: f.id, label: f.name })),
                    ...(folder && !name ? [{ id: folder, label: labelFailed ? t.unknownFolder : t.loading }] : []),
                  ]}
                  onSelectionChange={key => {
                    if (key) setParams(key === allFolders ? {} : { folder: String(key) })
                  }}
                />
                {folderCursor && (
                  <Button isDisabled={folderBusy} variant="ghost" onPress={() => void moreFolders()}>
                    {t.moreFolders}
                  </Button>
                )}
                {labelFailed && <Button variant="ghost" onPress={retryLabel}>{t.reload}</Button>}
              </div>
            )}
            activeFolderName={name}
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
  const [checking, setChecking] = useState(true)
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
    setChecking(true)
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
      .finally(() => { if (scope.current === current) setChecking(false) })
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
      {checking && <p role="status">{t.loading}</p>}
      {!checking && !source && !error && <p>{t.missingSource}</p>}
      {source && (
        <>
          <Link to={`?view=groups&group=${encodeURIComponent(source.id)}`}>
            {t.source} · {source.display_name || t.unknownGroup}
          </Link>
          {source.state !== 'active' ? <span>{t.pausedSource}</span> :
            source.sharing_enabled === false && <span>{t.sharingOff}</span>}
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
  return <p className="line-issue">{file.status === 'available' ? t.indexFailedAvailable : t.indexFailed}</p>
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
  folderFilter,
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
  folderFilter: React.ReactNode
  activeFolderName?: string
  onDeny: () => void
}) {
  const [groupName, setGroupName] = useState('')
  useEffect(() => {
    if (!group) return
    let current = true
    void api.groups({ groupId: group }).then(page => {
      if (current) setGroupName(page.groups.find(g => g.id === group)?.display_name ?? '')
    }).catch(e => {
      if (current && forbidden(e)) onDeny()
    })
    return () => { current = false }
  }, [api, group, onDeny])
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
  const fmt = (date: string) => new Date(date).toLocaleString(locale, { timeZone: 'Asia/Taipei', hour12: false })
  const hasFailures = rows.some(file => file.status === 'failed' || file.indexStatus === 'failed')
  return (
    <div className="line-file-main">
      <AdminSectionCard
        title={folder ? activeFolderName ?? t.unknownFolder : undefined}
        description={inbox ? t.inboxHint : t.allHint}
      >
        {group && (
          <div className="line-file-source">
            <strong>{t.groupFilter} · {groupName || t.unknownGroup}</strong>
            <Link to={inbox ? '?inbox=1' : '/line-harness'}>{t.clearGroup}</Link>
          </div>
        )}
        {folder && <FolderSource {...{ api, folder, t, onDeny }} />}
        <form
          className="line-file-filters"
          onSubmit={(e) => {
            e.preventDefault()
            setQuery(input.trim().replace(/^#(?=[0-9a-f]{6}$)/i, ''))
          }}
        >
          {folderFilter}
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
          <div className="line-name-filter">
            <TextField value={input} onChange={setInput}>
              <Label>{t.search}</Label>
              <Input maxLength={120} placeholder={t.searchHint} />
            </TextField>
            <Button type="submit" variant="outline">
              {t.apply}
            </Button>
          </div>
          {(query || status) && (
            <Button variant="ghost" onPress={() => {
              setInput('')
              setQuery('')
              setStatus('')
            }}>{t.reset}</Button>
          )}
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
        {!busy && !error && !rows.length && (
          <p role="status">{query || status ? t.none : inbox ? t.noAttention : folder ? t.noFolderFiles : t.noFiles}</p>
        )}
        {hasFailures && !inbox && (
          <p className="line-attention" role="status">
            <CircleAlert size={17} aria-hidden="true" /> <span>{t.attention}</span>
            <Link to="?inbox=1">{t.inbox}</Link>
          </p>
        )}
        {rows.length > 0 && (
          <div className="line-file-table-wrap">
            <table className="line-file-list">
              <thead>
                <tr>
                  {[t.name, folder ? t.source : t.route, t.received, t.status].map((label) => (
                    <th key={label} scope="col" data-sort-excluded="line-file-cursor-order">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((file) => {
                  const code = photoCode(file.name)
                  const reason =
                    (file.reason === 'download_failed' || file.reason === 'download_window_closed') &&
                    /\.pptx$/i.test(file.name)
                      ? t.slides
                      : file.reason && t.reasons[file.reason as keyof typeof t.reasons]
                  return <Fragment key={file.id}>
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
                          <ChevronRight className="line-chevron" size={16} aria-hidden="true" />
                          {code && Number.isFinite(Date.parse(file.receivedAt)) ? (
                            <span className="line-photo">
                              <ImageIcon size={16} aria-hidden="true" />
                              {t.photo} {receiptTime.format(new Date(file.receivedAt)).replace(/\s+/, ' ')}
                              <code>#{code}</code>
                            </span>
                          ) : <span>{file.name}</span>}
                        </button>
                      </th>
                      <td>
                        <span aria-hidden="true" className="line-file-column">{folder ? t.source : t.route}</span>
                        {file.groupName || t.unknownGroup}
                        {!folder && file.collectionId && (
                          <small className="line-file-destination">
                            <CornerDownRight size={14} aria-hidden="true" />
                            {folders.find(f => f.id === file.collectionId)?.name ?? t.seeDetails}
                          </small>
                        )}
                      </td>
                      <td>
                        <span aria-hidden="true" className="line-file-column">{t.received}</span>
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
                        {reason && detail !== file.id && <small className="line-file-reason">{reason}</small>}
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
                              {code && <><dt>{t.original}</dt><dd>{file.name}</dd></>}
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
                                  <dd>{reason ?? t.states[file.status]}</dd>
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
                })}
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

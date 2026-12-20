import { useStaffCopy } from '../../preferences/staff-copy'
import {
  Button,
  DataTableFrame,
  Dialog,
  StatusBadge,
} from '@hallelujahhomechurch/ui'
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { AdminListPageLayout } from '../../components/patterns'
import './documents.css'

type Scope = { event: string; version: string }
type Selection = Scope & { selection: string }
type Person = { id: string; label: string } & (
  | { ticket: 'group'; status: 'missing' | 'verify' | 'eligible' }
  | { ticket: 'self'; status: 'missing' | 'complete' }
)
export type DocumentList = Selection & { rows: Person[]; expiresAt: number }
type Review = Selection & { ids: string[]; expiresAt: number }
type Refusal = 'forbidden' | 'stale'
// Only the minimum authorized status projection. No document values, file
// handles or delivery capabilities. The adapter adjusts server deadlines.
export interface DocumentSource {
  read(scope: Scope, signal: AbortSignal): Promise<DocumentList | Refusal>
  preview(input: Selection, signal: AbortSignal): Promise<Review | Refusal>
}
type Props = Scope & {
  title: string
  allowed: boolean
  canReview: boolean
  initialMissing?: boolean
  source: DocumentSource
}
const labels = {
  missing: '待補件',
  complete: '已補齊',
  eligible: '可核對',
  verify: '待查驗',
}
const errors = {
  forbidden: '無權查看補件狀態，請重新進入活動。',
  stale: '資料已變更或過期，請重新查詢。',
  failed: '暫時無法核對，請重新查詢。',
}
function valid(scope: Scope, list: DocumentList) {
  const ids = new Set<string>(),
    names = new Set<string>()
  if (
    !list.selection.trim() ||
    list.event !== scope.event ||
    list.version !== scope.version ||
    !fresh(list.expiresAt)
  )
    return false
  for (const row of list.rows) {
    if (
      !row.id.trim() ||
      !row.label.trim() ||
      ids.has(row.id) ||
      names.has(row.label.trim())
    )
      return false
    if (
      row.ticket === 'self'
        ? !['missing', 'complete'].includes(row.status)
        : row.ticket !== 'group' ||
          !['missing', 'verify', 'eligible'].includes(row.status)
    )
      return false
    ids.add(row.id)
    names.add(row.label.trim())
  }
  return true
}
function fresh(until: number) {
  return Number.isSafeInteger(until) && until > Date.now()
}
// Host rotates version on identity, grants, event or selection changes.
export function RegistrationDocuments(p: Props) {
  const tr = useStaffCopy()
  if (!p.allowed || !p.event || !p.version)
    return <p role="alert">{tr(errors.forbidden)}</p>
  return (
    <Documents
      key={JSON.stringify([p.event, p.version, p.canReview, p.initialMissing])}
      {...p}
    />
  )
}
function Documents({
  event,
  version,
  title,
  source,
  canReview,
  initialMissing = false,
}: Props) {
  const tr = useStaffCopy()

  const [query, reload] = useState(0)
  const [list, setList] = useState<DocumentList | null>(null)
  const [onlyMissing, filter] = useState(initialMissing)
  const [review, setReview] = useState<{
    expiresAt: number
    people: Pick<Person, 'id' | 'label'>[]
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<keyof typeof errors | null>(null)
  const work = useRef<AbortController | null>(null)
  const alert = useRef<HTMLParagraphElement>(null)
  const read = useEffectEvent((input: Scope, signal: AbortSignal) =>
    source.read(input, signal),
  )
  function clear(reason: keyof typeof errors) {
    work.current?.abort()
    work.current = null
    setReview(null)
    setList(null)
    setBusy(false)
    setError((old) => (old === 'forbidden' ? old : reason))
  }
  useLayoutEffect(() => {
    function hide() {
      if (document.hidden) clear('stale')
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      clear('stale')
    }
  }, [])
  useEffect(() => {
    const c = new AbortController()
    work.current = c
    setError((old) => (old === 'forbidden' ? old : null))
    const timeout = window.setTimeout(() => {
      if (!c.signal.aborted) clear('failed')
    }, 30000)
    async function get() {
      try {
        const input = { event, version }
        const result = await read(input, c.signal)
        if (c.signal.aborted) return
        if (typeof result === 'string') clear(result)
        else if (!valid(input, result)) clear('stale')
        else
          setList({
            event,
            version,
            selection: result.selection,
            expiresAt: result.expiresAt,
            rows: result.rows.map((row) => {
              const { id, label } = row
              if (row.ticket === 'self')
                return { id, label, ticket: 'self', status: row.status }
              return { id, label, ticket: 'group', status: row.status }
            }),
          })
      } catch {
        if (!c.signal.aborted) clear('failed')
      } finally {
        window.clearTimeout(timeout)
        if (work.current === c) work.current = null
      }
    }
    void get()
    return () => {
      c.abort()
      window.clearTimeout(timeout)
    }
  }, [event, version, query])
  useEffect(() => {
    if (error) alert.current?.focus()
  }, [error])
  const until = Math.min(
    list?.expiresAt ?? Infinity,
    review?.expiresAt ?? Infinity,
  )
  useLayoutEffect(() => {
    if (!Number.isFinite(until)) return
    let timer: number
    function tick() {
      if (!fresh(until)) clear('stale')
      else timer = window.setTimeout(tick, Math.min(30000, until - Date.now()))
    }
    tick()
    return () => window.clearTimeout(timer)
  }, [until])
  if (error)
    return (
      <>
        <p role="alert" ref={alert} tabIndex={-1}>
          {tr(errors[error])}
        </p>
        {error !== 'forbidden' && (
          <Button onPress={() => reload((n) => n + 1)}>{tr("重新查詢")}</Button>
        )}
      </>
    )
  if (!list) return <p role="status">{tr("正在確認補件狀態…")}</p>
  const people = list.rows.filter((p) => !onlyMissing || p.status === 'missing')
  const candidates = list.rows.filter(
    (p) => p.ticket === 'group' && p.status === 'eligible',
  )
  async function preview() {
    if (
      !list ||
      !canReview ||
      onlyMissing ||
      !candidates.length ||
      work.current
    )
      return
    if (!fresh(list.expiresAt)) return clear('stale')
    const input = { event, version, selection: list.selection }
    const c = new AbortController()
    work.current = c
    setBusy(true)
    const timer = window.setTimeout(() => {
      if (!c.signal.aborted) clear('failed')
    }, 30000)
    try {
      const result = await source.preview(input, c.signal)
      if (c.signal.aborted) return
      if (typeof result === 'string') return clear(result)
      if (
        !fresh(list.expiresAt) ||
        !fresh(result.expiresAt) ||
        result.event !== event ||
        result.version !== version ||
        result.selection !== list.selection ||
        result.ids.length !== candidates.length ||
        candidates.some((p, i) => p.id !== result.ids[i])
      )
        return clear('stale')
      setReview({
        expiresAt: result.expiresAt,
        people: candidates.map(({ id, label }) => ({ id, label })),
      })
    } catch {
      if (!c.signal.aborted) clear('failed')
    } finally {
      window.clearTimeout(timer)
      if (work.current === c) {
        work.current = null
        setBusy(false)
      }
    }
  }
  return (
    <AdminListPageLayout
      title={tr("訂票與補件")}
      className="registration-documents"
      description={title}
      countLabel={people.length + ' ' + tr("人")}
      toolbarLeft={
        <Button
          variant="secondary"
          isDisabled={busy}
          onPress={() => filter(!onlyMissing)}
        >
          {onlyMissing ? tr("顯示全部") : tr("只看待補件")}
        </Button>
      }
      toolbarActions={
        canReview && !onlyMissing ? (
          <Dialog
            title={tr("核對團體訂票範圍")}
            closeLabel={tr("關閉核對")}
            isOpen={!!review}
            onOpenChange={(open) => {
              if (open) void preview()
              else setReview(null)
            }}
            trigger={
              <Button isDisabled={busy || !candidates.length}>
                {busy
                  ? tr("正在核對…")
                  : tr("核對團體名單（") + candidates.length + ' ' + tr("人）")}
              </Button>
            }
          >
            {review && (
              <div className="registration-ticket-review">
                <p>{tr("{0}・團體訂票 {1} 人", title, review.people.length)}</p>
                <ul>
                  {review.people.map((p) => (
                    <li key={p.id}>{p.label}</li>
                  ))}
                </ul>
                <p>{tr("僅供核對，未產生檔案或交付旅行社。")}</p>
                <Button onPress={() => setReview(null)}>{tr("完成核對")}</Button>
              </div>
            )}
          </Dialog>
        ) : null
      }
      notices={
        <p>{tr("自購者也要補齊證件，團體訂票名單只包含查驗通過的團體旅客。")}</p>
      }
    >
      <DataTableFrame className="cms-list-frame">
        <table className="data-table" aria-label={tr("補件狀態")}>
          <thead>
            <tr>
              <th scope="col">{tr("姓名")}</th>
              <th scope="col">{tr("購票")}</th>
              <th scope="col">{tr("狀態")}</th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <th scope="row">{p.label}</th>
                <td>{p.ticket === 'self' ? tr("自購") : tr("團體")}</td>
                <td>
                  <StatusBadge>{tr(labels[p.status])}</StatusBadge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!people.length && (
          <p role="status">
            {onlyMissing ? tr("沒有人需要補件。") : tr("目前沒有報名資料。")}
          </p>
        )}
      </DataTableFrame>
    </AdminListPageLayout>
  )
}

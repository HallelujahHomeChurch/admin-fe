import { useStaffCopy } from '../../preferences/staff-copy'
import './registration.css'
import { RegistrationPayment, type PaymentSource } from './RegistrationPayment'
import {
  Button,
  DataTableFrame,
  Label,
  Input,
  TextField,
  PaginationBar,
} from '@hallelujahhomechurch/ui'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  AdminListPageLayout,
  AdminSectionCard,
} from '../../components/patterns'

type Filters = {
  search: string
  status: 'all' | 'settled' | 'outstanding'
  page: number
}
type Scope = { event: string; version: string }
type Page = {
  selection?: string
  template?: Template
  total: number
  rows: readonly { id: string; label: string; balance: number | null }[]
}
type Template = {
  id: string
  message: string
  channel: 'email' | 'push' | 'inbox'
  scheduledAt: number
}
type Draft = Scope & {
  selection: string
  template: Template
  operation: string
}
type Review = {
  id: string
  count: number
  expiresAt: number
  recipients: readonly string[]
}
type Submission = Draft & { preview: string }

// View models, never wire payloads. The adapter owns the opaque query context,
// server-clock adjustment and mapping to the versioned Operations client.
export interface RosterSource {
  query(
    input: Scope & Filters & { pageSize: number },
    signal: AbortSignal,
  ): Promise<Page>
  // Map authorization and stale/closed responses to terminal outcomes.
  // Only a genuinely unknown result is safe to retry with the original key.
  preview(
    input: Draft,
    signal: AbortSignal,
  ): Promise<Review | 'forbidden' | 'stale'>
  confirm(
    input: Submission,
    signal: AbortSignal,
  ): Promise<'queued' | 'stale' | 'forbidden'>
}
type Props = Scope & {
  title: string
  read: boolean
  finance: boolean
  queueOnly?: boolean
  reminderChannel?: {channel: 'email' | 'inbox'; changeChannel: (channel: 'email' | 'inbox') => void}
  notify: boolean
  template?: Template
  source: RosterSource
  personLabel?: '姓名' | '報名識別碼'
  onBack?: () => void
  fees?: (person: { id: string; label: string }) => void
  collection?: (rows: Page['rows']) => PaymentSource
  payments?: PaymentSource
}
const channels = { email: '電子郵件', push: '網頁推播', inbox: '站內通知' }
const pageSize = 10

// The host must replace version whenever identity, authority, activity or
// selection context changes, including on restoration of a suspended tab.
export function RegistrationRoster(props: Props) {
  const tr = useStaffCopy()

  if (!props.read || !props.event || !props.version)
    return <p role="alert">{tr("沒有查看報名名冊的權限。")}</p>
  return (
    <Roster
      key={JSON.stringify([
        props.event,
        props.version,
        props.finance,
        Boolean(props.payments),
        props.notify,
        props.template,
      ])}
      {...props}
    />
  )
}
function Roster({
  personLabel = '姓名',
  onBack,
  payments, fees, collection, queueOnly, reminderChannel,
  source,
  title,
  event,
  version,
  finance,
  notify,
  template: defaultTemplate,
}: Props) {
  const tr = useStaffCopy()

  const [filters, setFilters] = useState<Filters>({
    search: '',
    page: 1,
    status: finance && !fees ? 'outstanding' : 'all',
  })
  const canCollect = finance && (payments || (collection && filters.status === 'outstanding'))
  const [combined, combine] = useState<string[]>([])
  const [receipt, setReceipt] = useState('')
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<Page | null>(null)
  const template = result?.template ?? defaultTemplate
  const [stage, setStage] = useState<
    | 'loading'
    | 'list'
    | 'previewing'
    | 'retryPreview'
    | 'review'
    | 'submitting'
    | 'unknown'
    | 'stale'
    | 'failed'
    | 'queued'
    | 'forbidden'
  >('loading')
  const [pending, setPending] = useState<{
    review: Review
    submission: Submission
  } | null>(null)
  const work = useRef<AbortController | null>(null)
  const focus = useRef<HTMLHeadingElement>(null)
  const toolbar = useRef<HTMLDivElement>(null)
  const returning = useRef(false)
  const previewDraft = useRef<Draft | null>(null)
  const pageFocus = useRef(false)
  const table = useRef<HTMLTableElement>(null)
  const query = useEffectEvent(
    (input: Parameters<RosterSource['query']>[0], signal: AbortSignal) =>
      source.query(input, signal),
  )
  const update = (next: Filters, focusPage = false) => {
    setReceipt('')
    pageFocus.current = focusPage
    returning.current = false
    previewDraft.current = null
    work.current?.abort()
    work.current = null
    combine([])
    setFilters(next)
    setPending(null)
    setResult(null)
    setStage('loading')
  }
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const timer = window.setTimeout(() => {
      query(
        {
          ...filters,
          search: filters.search.trim(),
          pageSize,
          event,
          version,
        },
        signal,
      )
        .then((page) => {
          if (signal.aborted) return
          if (
            !Number.isSafeInteger(page.total) ||
            page.total < 0 ||
            page.rows.length > Math.min(page.total, pageSize)
          )
            throw Error()
          if (filters.page > 1 && (filters.page - 1) * pageSize >= page.total) {
            setFilters({ ...filters, page: 1 })
            return
          }
          if (page.total > 0 && !page.rows.length) throw Error()
          setResult(page)
          setStage('list')
        })
        .catch(() => {
          if (!signal.aborted) setStage('failed')
        })
    }, 180)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
      work.current?.abort()
    }
  }, [event, version, filters, retry])
  const invalidate = () => {
    setResult(null)
    setPending(null)
    setStage('stale')
  }
  useEffect(() => {
    if (pending && pending.review.recipients.length) {
      const timer = window.setTimeout(
        () => {
          if (stage === 'review') {
            invalidate()
            return
          }
          setResult(null)
          setPending((current) =>
            current
              ? { ...current, review: { ...current.review, recipients: [] } }
              : null,
          )
        },
        Math.max(0, pending.review.expiresAt - Date.now()),
      )
      return () => window.clearTimeout(timer)
    }
  }, [pending, stage])
  useEffect(() => {
    if (
      stage === 'review' ||
      stage === 'unknown' ||
      stage === 'queued' ||
      stage === 'stale'
    )
      focus.current?.focus()
    if (stage === 'list' && pageFocus.current) {
      pageFocus.current = false
      table.current?.focus()
    }
    if (stage === 'list' && returning.current) {
      returning.current = false
      toolbar.current?.querySelector('button')?.focus()
    }
  }, [stage])
  const preview = async () => {
    if (
      !finance ||
      !notify ||
      !template ||
      !result?.total ||
      !result.selection ||
      (stage !== 'list' && stage !== 'retryPreview') ||
      filters.status !== 'outstanding' ||
      work.current
    )
      return
    const controller = new AbortController()
    work.current = controller
    setStage('previewing')
    try {
      const draft = previewDraft.current ?? {
        event,
        version,
        selection: result.selection,
        template,
        operation: crypto.randomUUID(),
      }
      previewDraft.current = draft
      const review = await source.preview(draft, controller.signal)
      if (controller.signal.aborted) return
      if (review === 'forbidden' || review === 'stale') {
        previewDraft.current = null
        setResult(null)
        setPending(null)
        setStage(review)
        return
      }
      if (
        !review.id ||
        !Number.isFinite(review.expiresAt) ||
        Date.now() >= review.expiresAt ||
        !Number.isSafeInteger(review.count) ||
        review.count < 1 ||
        review.count > result.total ||
        review.count !== review.recipients.length
      ) {
        invalidate()
        return
      }
      previewDraft.current = null
      setPending({
        review,
        submission: {
          ...draft,
          operation: crypto.randomUUID(),
          preview: review.id,
        },
      })
      setStage('review')
    } catch {
      if (!controller.signal.aborted) setStage('retryPreview')
    } finally {
      if (work.current === controller) work.current = null
    }
  }
  const confirm = async () => {
    if (
      !pending ||
      !notify ||
      !template ||
      work.current ||
      (stage !== 'review' && stage !== 'unknown')
    )
      return
    if (stage === 'review' && Date.now() >= pending.review.expiresAt) {
      invalidate()
      return
    }
    const controller = new AbortController()
    work.current = controller
    setStage('submitting')
    try {
      const outcome = await source.confirm(
        pending.submission,
        controller.signal,
      )
      if (controller.signal.aborted) return
      setPending(null)
      setResult(null)
      setStage(
        outcome === 'queued'
          ? 'queued'
          : outcome === 'forbidden'
            ? 'forbidden'
            : 'stale',
      )
    } catch {
      if (!controller.signal.aborted) setStage('unknown')
    } finally {
      if (work.current === controller) work.current = null
    }
  }
  const reload = () => {
    update({ ...filters, page: 1 })
    setRetry((x) => x + 1)
  }
  if (stage === 'forbidden' && reminderChannel && onBack)
    return <section className="registration-roster page-stack">
      <p role="alert">{tr("無法核對權限、通知方式或完整收件範圍，請重新查詢。")}</p>
      <Button onPress={onBack}>{tr("返回活動總覽")}</Button>
    </section>
  if (stage === 'forbidden')
    return <p role="alert">{tr("權限已變更，請重新進入活動。")}</p>
  if (stage === 'queued' || stage === 'stale')
    return (
      <section className="registration-roster page-stack">
        <h2
          ref={focus}
          tabIndex={-1}
          role={stage === 'queued' ? 'status' : 'alert'}
        >
          {stage === 'queued'
            ? reminderChannel ? tr("已建立試辦排程，請另行核對投遞結果。") : queueOnly ? tr("已建立排程，投遞尚未啟用。") : tr("已建立排程，稍後可查看投遞結果。")
            : tr("名冊或預覽已失效，請重新查詢並核對收件人。")}
        </h2>
        <Button onPress={reload}>{tr("重新查詢名冊")}</Button>
      </section>
    )
  if (pending && template) {
    const { review } = pending
    return (
      <section className="registration-roster page-stack">
        <h2 ref={focus} tabIndex={-1}>
          {tr("核對收件範圍")}
        </h2>
        <AdminSectionCard
          title={title}
          description={
            !review.recipients.length
              ? tr("預覽已到期，已隱藏收件人。")
              : (filters.search.trim()
                  ? tr(personLabel) + tr("包含「") + filters.search.trim() + '」，'
                  : '') +
                tr("未繳清名單共") + ' ' +
                result?.total +
                ' ' + tr("人。實際收件") + ' ' +
                review.count +
                ' ' + tr("人。")
          }
        >
          <p>{tr("{0} · {1} （台灣時間）", tr(channels[template.channel]), new Date(template.scheduledAt).toLocaleString(tr.locale, {
              timeZone: 'Asia/Taipei',
            }))}</p>
          <p>{template.message}</p>
          {reminderChannel ? <p>{tr("僅供隔離試辦，確認後建立排程。請核對收件人與通知方式。")}</p> : queueOnly && <p>{tr("試辦僅建立排程，投遞尚未啟用。")}</p>}
          <ul>
            {review.recipients.map((name, i) => (
              <li key={i}>{name}</li>
            ))}
          </ul>
          {stage === 'unknown' && (
            <p role="alert">
              {tr("尚未收到排程結果。重試會沿用同一筆操作，若已排程就只取回結果。")}
            </p>
          )}
          <div className="toolbar-actions">
            {stage === 'review' && (
              <Button
                variant="secondary"
                onPress={() => {
                  returning.current = true
                  setPending(null)
                  setStage('list')
                }}
              >
                {tr("返回名冊")}
              </Button>
            )}
            <Button isDisabled={stage === 'submitting'} onPress={confirm}>
              {stage === 'submitting'
                ? tr("正在確認…")
                : stage === 'unknown'
                  ? tr("重試原排程")
                  : tr("確認排程（") + review.count + ' ' + tr("人）")}
            </Button>
          </div>
        </AdminSectionCard>
      </section>
    )
  }
  return (
    <AdminListPageLayout
      className="registration-roster"
      title={tr("報名名冊")}
      headerActions={onBack && <Button variant="ghost" onPress={onBack}>{tr("返回活動總覽")}</Button>}
      description={title}
      countLabel={result ? result.total + ' ' + tr("人") : undefined}
      toolbarLeft={
        <>
          <TextField
            value={filters.search}
            onChange={(search) => update({ ...filters, search, page: 1 })}
          >
            <Label>{tr("搜尋{0}", tr(personLabel))}</Label>
            <Input autoComplete="off" maxLength={100} />
          </TextField>
          {reminderChannel && notify && finance && filters.status === 'outstanding' && (
            <label>{tr("通知方式")}
              <select value={reminderChannel.channel} disabled={stage !== 'list'} onChange={e => {
                reminderChannel.changeChannel(e.target.value === 'email' ? 'email' : 'inbox')
                update({ ...filters, page: 1 })
              }}>
                <option value="inbox">{tr("站內通知")}</option>
                <option value="email">{tr("電子郵件")}</option>
              </select>
            </label>
          )}
          {finance && (
            <label>
              {tr("繳費狀態")}
              <select
                value={filters.status}
                onChange={(e) =>
                  update({
                    ...filters,
                    status: e.target.value as Filters['status'],
                    page: 1,
                  })
                }
              >
                <option value="all">{tr("全部")}</option>
                <option value="outstanding">{tr("未繳清")}</option>
                <option value="settled">{tr("已繳清")}</option>
              </select>
            </label>
          )}
        </>
      }
      toolbarActions={
        finance && notify && template && (!queueOnly || result?.selection) && filters.status === 'outstanding' ? (
          <div ref={toolbar}>
            <Button
              isDisabled={
                (stage !== 'list' && stage !== 'retryPreview') ||
                !result?.total ||
                !result.selection
              }
              onPress={preview}
            >
              {stage === 'retryPreview'
                ? tr("重試原預覽")
                : stage === 'previewing'
                  ? tr("正在核對…")
                  : tr("核對通知對象（") + (result?.total ?? 0) + ' ' + tr("人）")}
            </Button>
          </div>
        ) : null
      }
      notices={
        stage === 'list' &&
        finance &&
        notify &&
        filters.status === 'outstanding' &&
        !!result?.total &&
        !result.selection ? (
          <p role="status">{tr("無法核對完整收件範圍，暫時不能排程提醒。")}</p>
        ) : stage === 'retryPreview' ? (
          <p role="alert">{tr("沒有收到預覽，請重試或更改查詢條件。")}</p>
        ) : stage === 'failed' ? (
          <>
            <p role="alert">{tr("無法取得名冊，請稍後重試。")}</p>
            <Button onPress={reload}>{tr("重新查詢")}</Button>
          </>
        ) : collection && filters.status === 'all' ? (
          <p>{tr("要記錄收款，請將繳費狀態改為「未繳清」。")}</p>
        ) : collection && filters.status === 'outstanding' && result && result.rows.length > 1 ? (
          <p>{tr("合併收款時，先勾選同頁的同行者，再按主收款人的「收款」核對分攤。")}</p>
        ) : null
      }
    >
      {receipt && <p role="status">{receipt}</p>}
      {result ? (
        <DataTableFrame
          className="cms-list-frame"
          footer={
            result.total > pageSize ? (
              <PaginationBar
                page={filters.page}
                totalPages={Math.ceil(result.total / pageSize)}
                countLabel={result.total + ' ' + tr("人")}
                labels={{ previous: tr("上一頁"), next: tr("下一頁") }}
                onPageChange={(page) => {
                  update({ ...filters, page }, true)
                }}
              />
            ) : null
          }
        >
          <table
            ref={table}
            tabIndex={-1}
            aria-label={tr('報名名冊第 {0} 頁', filters.page)}
            className="data-table"
          >
            <thead>
              <tr>
                <th scope="col">{tr(personLabel)}</th>
                {finance && <th scope="col">{fees && filters.status === 'all' ? tr("費用") : tr("未收餘額")}</th>}
                {canCollect && <th scope="col">{tr("收款")}</th>}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.label}</td>
                  {finance && (
                    <td>
                      {fees && filters.status === 'all' ? null : row.balance === null
                        ? tr("待核費")
                        : row.balance === 0
                          ? tr("已繳清")
                          : 'NT$ ' + row.balance.toLocaleString('zh-TW')}
                      {fees && stage === 'list' && <Button variant="secondary"
                        aria-label={tr('核對{0}的費用', row.label)} onPress={() => fees(row)}>{tr("核對費用")}</Button>}
                    </td>
                  )}
                  {canCollect && (
                    <td>
                      {stage === 'list' &&
                        row.balance !== null &&
                        row.balance > 0 && (
                          <>
                          {collection && result.rows.length > 1 && <label>
                            <input type="checkbox" checked={combined.includes(row.id)}
                              onChange={e => combine(e.target.checked ? [...combined, row.id] : combined.filter(id => id !== row.id))}
                              aria-label={tr('可與{0}合併收款', row.label)} />{tr("可合併")}
                          </label>}
                          <RegistrationPayment
                            event={event}
                            version={version}
                            person={row.id}
                            name={row.label}
                            balance={row.balance}
                            source={collection ? collection(result.rows.filter(other => row === other || combined.includes(other.id))) : payments!}
                            done={(outcome) => {
                              if (outcome === 'forbidden') {
                                setResult(null)
                                setPending(null)
                                setReceipt('')
                                setStage('forbidden')
                                return
                              }
                              update({ ...filters }, true)
                              setReceipt(
                                outcome === 'recorded'
                                  ? '收款已入帳。'
                                  : '請核對最新帳目，再決定是否收款。',
                              )
                            }}
                          />
                          </>
                        )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!result.total && (
            <p role="status">{tr("沒有符合條件的報名者，請調整 {0}。", finance ? tr("搜尋或繳費狀態") : tr("搜尋條件"))}</p>
          )}
        </DataTableFrame>
      ) : stage === 'loading' ? (
        <p role="status">{tr("正在查詢名冊…")}</p>
      ) : null}
    </AdminListPageLayout>
  )
}

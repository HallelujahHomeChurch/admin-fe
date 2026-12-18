import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { AdminPageHeader, AdminSectionCard } from '../../components/patterns'
import type { OperationsApi } from '../../lib/operations-api'
import { registrationId } from './registration-receipts'
import { eventTitle } from './registration-time'

type Client = OperationsApi['registrations']
type EventRow = Awaited<ReturnType<Client['queryRegistrationEvents']>>['rows'][number]
type Page = Awaited<ReturnType<Client['queryRegistrationRoster']>>
type Row = Page['rows'][number]
type Request = NonNullable<Row['cancellation']> & { label: string }
type Decision = { request: Request; action: '核准取消' | '駁回取消' }
type Props = {
  event: EventRow
  client: Client
  back: () => void
  invalidate: (reason: unknown) => boolean
}
const pageSize = 10

function readPage(data: Page, page: number) {
  const expected = Math.min(pageSize, Math.max(0, data.total - (page - 1) * pageSize))
  if (!Number.isSafeInteger(data.total) || data.total < 0 || !Array.isArray(data.rows) ||
      expected !== data.rows.length) return null
  const rows: Request[] = []
  for (const row of data.rows) {
    const item = row?.cancellation
    if (!registrationId(row?.id) || !item || !registrationId(item.entryId) ||
        !registrationId(item.entryVersion) || !Number.isInteger(item.people) ||
        item.people < 1 || item.people > 100 ||
        row.label !== '申請 ' + item.entryId.slice(0, 8).toUpperCase() ||
        rows.some(other => other.label === row.label)) return null
    rows.push({ ...item, label: row.label })
  }
  return { total: data.total, rows }
}

export function CancellationReview(props: Props) {
  const [query, setQuery] = useState({ page: 1, revision: 0 })
  return <Queue {...props} key={JSON.stringify([props.event.eventId, props.event.eventVersion, query])}
    page={query.page} go={page => setQuery({ page, revision: query.revision + 1 })} />
}

function Queue({ event, client, back, invalidate, page, go }: Props & {
  page: number
  go: (page: number) => void
}) {
  const { eventId, eventVersion } = event
  const [data, setData] = useState<ReturnType<typeof readPage>>()
  const [decision, setDecision] = useState<Decision>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const operation = useRef<AbortController | null>(null)
  const focus = useRef<HTMLParagraphElement>(null)
  const firstPage = useEffectEvent(() => go(1))
  const failLookup = useEffectEvent((reason: unknown) => {
    if (!invalidate(reason)) setError('無法取得取消申請，請重新查詢。')
  })
  useLayoutEffect(() => { focus.current?.focus() }, [decision, done, error])
  useLayoutEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        const result = await client.queryRegistrationRoster(eventId, {
          eventVersion, status: 'cancel_pending', search: '', page, pageSize, contextVersion: crypto.randomUUID(),
        }, signal)
        if (signal.aborted) return
        const list = readPage(result, page)
        if (!list) setError('申請資料不完整，請重新查詢。')
        else if (page > 1 && !list.rows.length) firstPage()
        else setData(list)
      } catch (reason) {
        if (!signal.aborted) failLookup(reason)
      }
    }
    void load()
    return () => {
      controller.abort()
      operation.current?.abort()
    }
  }, [client, eventId, eventVersion, page])

  function unknown() {
    setDecision(undefined)
    setBusy(false)
    setError('尚未確認審核結果，請重新查詢並核對，勿直接重送。')
  }
  async function submit() {
    if (!decision || operation.current) return
    const controller = new AbortController()
    const { signal } = controller
    operation.current = controller
    const { request, action } = decision
    const approve = action === '核准取消'
    const timeout = window.setTimeout(() => {
      controller.abort()
      unknown()
    }, 15000)
    signal.addEventListener('abort', () => window.clearTimeout(timeout), { once: true })
    setBusy(true)
    try {
      const body = { eventVersion, entryVersion: request.entryVersion, operationId: crypto.randomUUID() }
      const receipt = approve
        ? await client.approveRegistration(eventId, request.entryId, body, signal)
        : await client.rejectRegistration(eventId, request.entryId, body, signal)
      if (signal.aborted) return
      if (receipt?.entryId !== request.entryId || !registrationId(receipt.entryVersion) ||
          receipt.entryVersion === request.entryVersion || typeof receipt.full !== 'boolean' ||
          typeof receipt.late !== 'boolean' || receipt.state !== (approve ? 'canceled' : 'confirmed')) {
        unknown()
        return
      }
      setBusy(false)
      setDecision(undefined)
      setDone('已' + action + '，共 ' + request.people + ' 人。')
    } catch (reason) {
      if (signal.aborted) return
      if (reason instanceof OperationsApiError && [401, 403, 409, 410].includes(reason.status) && invalidate(reason)) return
      unknown()
    } finally {
      window.clearTimeout(timeout)
    }
  }

  return <section className="page-stack registration-roster">
    <AdminPageHeader title="取消待審" description={eventTitle(event)}
      actions={<Button variant="ghost" isDisabled={busy} onPress={back}>返回活動總覽</Button>} />
    {error || done ? <>
      <p ref={focus} tabIndex={-1} role={error ? 'alert' : 'status'}>{error || done}</p>
      <Button onPress={() => go(1)}>重新查詢</Button>
    </> : decision ? <AdminSectionCard title={decision.request.label}>
      <p ref={focus} tabIndex={-1}>請核對場次與整筆 {decision.request.people} 人。
        {decision.action === '核准取消' ? '核准後會取消這筆報名。' : '駁回後保留原報名。'}</p>
      <p>若有人已報到，核准取消後，該報到紀錄會標示為待核對。</p>
      <div className="toolbar-actions">
        <Button isDisabled={busy} onPress={() => go(page)}>返回待審清單</Button>
        <Button isDisabled={busy} variant="primary" onPress={submit}>{busy ? '核對結果中…' : '確認' + decision.action}</Button>
      </div>
    </AdminSectionCard> : !data ? <p role="status">正在查詢取消申請…</p> : <>
      <p role="status">{data.total ? '共 ' + data.total + ' 筆，審核前保留原報名。' : '目前沒有待審的取消申請。'}</p>
      {data.rows.map(request => <AdminSectionCard key={request.entryId} title={request.label}>
        <p>整筆 {request.people} 人</p>
        <div className="toolbar-actions">
          {(['核准取消', '駁回取消'] as const).map(action => <Button key={action} variant="secondary"
            onPress={() => { setData(undefined); setDecision({ request, action }) }}>{action}</Button>)}
        </div>
      </AdminSectionCard>)}
      {data.total > pageSize && <PaginationBar page={page} totalPages={Math.ceil(data.total / pageSize)}
        labels={{ previous: '上一頁', next: '下一頁' }} onPageChange={go} countLabel={data.total + ' 筆'} />}
    </>}
  </section>
}

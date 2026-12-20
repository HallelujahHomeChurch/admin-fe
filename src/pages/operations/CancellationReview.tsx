import { useStaffCopy } from '../../preferences/staff-copy'
import { registrationFailureStatus } from './registration-receipts'
import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { AdminPageHeader, AdminSectionCard } from '../../components/patterns'
import type { OperationsApi } from '../../lib/operations-api'
import { registrationId } from './registration-receipts'
import { eventTitle } from './registration-time'

type Client = OperationsApi['registrations']
type EventRow = Awaited<ReturnType<Client['queryRegistrationEvents']>>['rows'][number]
type Page = Awaited<ReturnType<Client['queryRegistrationRoster']>>
type Row = Page['rows'][number]
type Request = NonNullable<Row['cancellation']> & { label: string; admission?: Row['admission'] }
const approvals = { verified_exception: '已核實例外資格', organizer_exception: '主辦已同意例外' }
const rejections = { capacity: '名額不足', deadline: '逾期無法受理', ineligible: '資格不符' }
function approval(code: string): code is keyof typeof approvals { return Object.hasOwn(approvals, code) }
function rejection(code: string): code is keyof typeof rejections { return Object.hasOwn(rejections, code) }
function PartySize({ request }: { request: Request }) {
  const tr = useStaffCopy()

  const a = request.admission
  if (!a) return <p>{tr("整筆 {0} 人", request.people)}</p>
  return <>
    <p>{tr("整筆 {0} 人 · 一般 {1} 席 · 額外 {2} 席", a.people, a.people - a.extra, a.extra)}</p>
    <p>{tr("申請時{0}。", [a.late && tr('已逾期'), a.full && tr('一般名額不足')].filter(Boolean).join('、'))}</p>
    {!a.canApprove && <p>{tr("超過可核准名額，請先核對其他申請或稍後重新查詢。")}</p>}
  </>
}
type Decision = { request: Request; action: '核准取消' | '駁回取消' | '核准整筆' | '駁回整筆' }
type Props = {
  admission: boolean
  event: EventRow
  client: Client
  back: () => void
  invalidate: (reason: unknown) => boolean
}
const pageSize = 10

function readPage(data: Page, page: number, admission: boolean) {
  const expected = Math.min(pageSize, Math.max(0, data.total - (page - 1) * pageSize))
  if (!Number.isSafeInteger(data.total) || data.total < 0 || !Array.isArray(data.rows) ||
      expected !== data.rows.length) return null
  const rows: Request[] = []
  for (const row of data.rows) {
    const a = row?.admission
    if (admission) {
      if (row?.cancellation || !a || row.id !== a.entryId || !Number.isInteger(a.extra) || a.extra < 0 ||
          a.extra > a.people || typeof a.late !== 'boolean' || typeof a.full !== 'boolean' ||
          (!a.full && !a.late) || typeof a.canApprove !== 'boolean') return null
    } else if (a) return null
    const item = admission ? a : row?.cancellation
    if (!registrationId(row?.id) || !item || !registrationId(item.entryId) ||
        !registrationId(item.entryVersion) || !Number.isInteger(item.people) ||
        item.people < 1 || item.people > 100 ||
        row.label !== '申請 ' + item.entryId.slice(0, 8).toUpperCase() ||
        rows.some(other => other.label === row.label)) return null
    rows.push({ ...item, admission: a, label: row.label })
  }
  return { total: data.total, rows }
}

export function PartyReview(props: Props) {
  const [query, setQuery] = useState({ page: 1, revision: 0 })
  return <Queue {...props} key={JSON.stringify([props.admission, props.event.eventId, props.event.eventVersion, query])}
    page={query.page} go={page => setQuery({ page, revision: query.revision + 1 })} />
}

function Queue({ admission, event, client, back, invalidate, page, go }: Props & {
  page: number
  go: (page: number) => void
}) {
  const tr = useStaffCopy()

  const { eventId, eventVersion } = event
  const [data, setData] = useState<ReturnType<typeof readPage>>()
  const [decision, setDecision] = useState<Decision>()
  const [reasonCode, setReasonCode] = useState('')
  const affirmative = decision?.action === '核准整筆' || decision?.action === '核准取消'
  const validReason = !admission || (affirmative ? approval(reasonCode) : rejection(reasonCode))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const operation = useRef<AbortController | null>(null)
  const focus = useRef<HTMLParagraphElement>(null)
  const firstPage = useEffectEvent(() => go(1))
  const failLookup = useEffectEvent((reason: unknown) => {
    if (!invalidate(reason)) setError(admission ? tr("無法取得待審申請，請重新查詢。") : tr("無法取得取消申請，請重新查詢。"))
  })
  useLayoutEffect(() => { focus.current?.focus() }, [decision, done, error])
  useLayoutEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        const result = await client.queryRegistrationRoster(eventId, {
          eventVersion, status: admission ? 'pending' : 'cancel_pending', search: '', page, pageSize, contextVersion: crypto.randomUUID(),
        }, signal)
        if (signal.aborted) return
        const list = readPage(result, page, admission)
        if (!list) setError("申請資料不完整，請重新查詢。")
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
  }, [admission, client, eventId, eventVersion, page])

  function unknown() {
    setDecision(undefined)
    setBusy(false)
    setError(tr("尚未確認審核結果，請重新查詢並核對，勿直接重送。"))
  }
  async function submit() {
    if (!decision || operation.current || !validReason || (admission && affirmative && !decision.request.admission?.canApprove)) return
    const controller = new AbortController()
    const { signal } = controller
    operation.current = controller
    const { request, action } = decision
    const approve = affirmative
    const timeout = window.setTimeout(() => {
      controller.abort()
      unknown()
    }, 15000)
    signal.addEventListener('abort', () => window.clearTimeout(timeout), { once: true })
    setBusy(true)
    try {
      const body = { eventVersion, entryVersion: request.entryVersion, operationId: crypto.randomUUID() }
      const expectedExtra = request.admission?.extra
      const receipt = approve
        ? await client.approveRegistration(eventId, request.entryId, expectedExtra !== undefined && approval(reasonCode)
          ? { ...body, reason: reasonCode, expectedExtra } : body, signal)
        : await client.rejectRegistration(eventId, request.entryId, expectedExtra !== undefined && rejection(reasonCode)
          ? { ...body, reason: reasonCode, expectedExtra } : body, signal)
      const expectedState = admission ? (approve ? 'confirmed' : 'rejected') : (approve ? 'canceled' : 'confirmed')
      if (signal.aborted) return
      if (receipt?.entryId !== request.entryId || !registrationId(receipt.entryVersion) ||
          receipt.entryVersion === request.entryVersion || typeof receipt.full !== 'boolean' ||
          typeof receipt.late !== 'boolean' || receipt.state !== expectedState ||
          (request.admission && (receipt.full !== request.admission.full || receipt.late !== request.admission.late))) {
        unknown()
        return
      }
      setBusy(false)
      setDecision(undefined)
      setDone(tr('已{0}，共 {1} 人。', tr(action), request.people))
    } catch (reason) {
      if (signal.aborted) return
      if ([401, 403, 409, 410].includes(registrationFailureStatus(reason)) && invalidate(reason)) return
      unknown()
    } finally {
      window.clearTimeout(timeout)
    }
  }

  return <section className="page-stack registration-roster">
    <AdminPageHeader title={admission ? tr("申請審核") : tr("取消待審")} description={eventTitle(event,tr)}
      actions={<Button variant="ghost" isDisabled={busy} onPress={back}>{tr("返回活動總覽")}</Button>} />
    {error || done ? <>
      <p ref={focus} tabIndex={-1} role={error ? 'alert' : 'status'}>{tr(error || done)}</p>
      <Button onPress={() => go(1)}>{tr("重新查詢")}</Button>
    </> : decision ? <AdminSectionCard title={decision.request.label}>
      <p ref={focus} tabIndex={-1}>{tr("請核對場次與整筆 {0} 人。 {1}", decision.request.people, admission ? (affirmative ? tr('核准後整筆占用名額。') : tr('駁回後整筆不成立。')) : decision.action === '核准取消' ? tr("核准後會取消這筆報名。") : tr("駁回後保留原報名。"))}</p>
      {admission ? <>
        <PartySize request={decision.request} />
        <label className="operations-field">{tr("審核理由")}<select required value={reasonCode}
          disabled={busy} onChange={e => setReasonCode(e.target.value)}>
          <option value="">{tr("請選擇理由")}</option>
          {Object.entries(affirmative ? approvals : rejections).map(([code, label]) =>
            <option key={code} value={code}>{tr(label)}</option>)}
        </select></label>
      </> : <p>{tr("若有人已報到，核准取消後，該報到紀錄會標示為待核對。")}</p>}
      <div className="toolbar-actions">
        <Button variant="secondary" isDisabled={busy} onPress={() => go(page)}>{tr("返回待審清單")}</Button>
        <Button isDisabled={busy || !validReason} variant="primary" onPress={submit}>{busy ? tr("核對結果中…") : tr('確認{0}', tr(decision.action))}</Button>
      </div>
    </AdminSectionCard> : !data ? <p role="status">{admission ? tr("正在查詢待審申請…") : tr("正在查詢取消申請…")}</p> : <>
      <p role="status">{admission ? (data.total ? tr("共") + ' ' + data.total + ' ' + tr("件，核准前不占名額。") : tr("目前沒有待審申請。")) : data.total ? tr("共") + ' ' + data.total + ' ' + tr("筆，審核前保留原報名。") : tr("目前沒有待審的取消申請。")}</p>
      {data.rows.map(request => <AdminSectionCard key={request.entryId} title={request.label}>
        <PartySize request={request} />
        <div className="toolbar-actions">
          {(admission ? ['核准整筆', '駁回整筆'] as const : ['核准取消', '駁回取消'] as const).map(action => action === '核准整筆' && !request.admission?.canApprove ? null : <Button key={action} variant="secondary"
            onPress={() => { setData(undefined); setDecision({ request, action }) }}>{tr(action)}</Button>)}
        </div>
      </AdminSectionCard>)}
      {data.total > pageSize && <PaginationBar page={page} totalPages={Math.ceil(data.total / pageSize)}
        labels={{ previous: tr("上一頁"), next: tr("下一頁") }} onPageChange={go} countLabel={data.total + ' ' + tr("筆")} />}
    </>}
  </section>
}

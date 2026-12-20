import { useStaffCopy } from '../../preferences/staff-copy'
import { Button } from '@hallelujahhomechurch/ui'
import { type Dispatch, type SetStateAction, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AdminSectionCard } from '../../components/patterns'
import type { Client, Scope } from './registration-finance'
import { registrationId } from './registration-receipts'
import { taipei } from './registration-time'

type Batch = Awaited<ReturnType<Client['registrationHandoff']>>
type Action = Parameters<Client['registrationHandoff']>[1]['action'] | 'download'
const stages = {
  ready: '可下載一次', downloaded: '已下載，尚未交付', invalid: '已失效',
  erasure_required: '請先銷毀下載副本', awaiting_individual_receipts: '待逐人核對回執', reconciled: '已完成逐人核對',
}

export type HandoffAttempts = [Record<string, string>, Dispatch<SetStateAction<Record<string, string>>>]

export function HandoffDesk({ client, scope, retries }: {client: Client; scope: Scope; retries: HandoffAttempts}) {
  const tr = useStaffCopy()

  const [open, expand] = useState(false)
  const [destinationId, destination] = useState('')
  const [proofId, proof] = useState('')
  const [batchId, batch] = useState('')
  const [evidenceId, evidence] = useState('')
  const [data, show] = useState<Batch>()
  const [busy, working] = useState(false)
  const [error, warn] = useState('')
  const [confirm, ask] = useState(false)
  const active = useRef<AbortController | null>(null)
  const [attempts, remember] = retries
  const retryKey = (personId?: string) => JSON.stringify([scope.event, scope.version, destinationId, batchId, personId])
  const valid = registrationId(destinationId) && registrationId(proofId)

  function clearReview() { show(undefined); ask(false); evidence(''); warn('') }
  // The registration workspace unmounts on pagehide and every visibility change.
  useLayoutEffect(() => () => { active.current?.abort() }, [])
  useEffect(() => {
    if (!data || !['ready','downloaded'].includes(data.state)) return
    const timer = setTimeout(() => { clearReview(); warn("核對時間已過，請重新查詢處理狀態。") }, Math.max(0, Date.parse(data.expiresAt)-Date.now()))
    return () => clearTimeout(timer)
  }, [data])
  async function run(action: Action, personId?: string, outcome?: 'accepted'|'rejected') {
    if (!valid || active.current || (action !== 'prepare' && !registrationId(batchId))) return
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)])
    active.current = controller
    working(true); clearReview()
    const base = { eventVersion:scope.version, destinationId, proofId, purpose:'group_booking' as const }
    try {
      if (action === 'download') {
        if (data?.state !== 'ready' || Date.parse(data.expiresAt) <= Date.now()) throw Error()
        const file = await client.registrationHandoffDownload(scope.event, {...base,batchId}, signal)
        signal.throwIfAborted()
        const url = URL.createObjectURL(file)
        try {
          const link = document.createElement('a')
          link.download = '團體訂票-' + batchId.slice(0,8) + '.xlsx'
          link.href = url
          link.click()
        } finally { setTimeout(() => URL.revokeObjectURL(url), 1000) }
        warn(tr("請在受控裝置確認下載結果，再查詢交接狀態。"))
        return
      }
      const create = action === 'prepare' || action === 'correct'
      const key = retryKey(personId)
      const operationId = create ? attempts[key] ?? crypto.randomUUID() : undefined
      if (operationId) remember(old => ({...old, [key]: operationId}))
      const result = await client.registrationHandoff(scope.event, {
        ...base, action, ...(action !== 'prepare' && {batchId}),
        ...(create && {operationId}), ...(personId && {personId}),
        ...((action === 'erase' || action === 'receipt') && {evidenceId}), ...(outcome && {outcome}),
      }, signal)
      signal.throwIfAborted()
      if (!registrationId(result.batchId) || !Object.hasOwn(stages,result.state) ||
        (!create && result.batchId !== batchId) || !Number.isFinite(Date.parse(result.expiresAt)) ||
        !Array.isArray(result.rows) || result.rows.some(r => !registrationId(r.personId))) throw Error()
      if (create) remember(old => {
        const next = {...old}
        delete next[key]
        return next
      })
      batch(result.batchId); show(result)
    } catch {
      if (!controller.signal.aborted) warn(tr("未能確認結果。請核對授權及交接狀態，切勿重複交付。"))
    } finally {
      if (active.current === controller) { active.current = null; working(false) }
    }
  }

  return <AdminSectionCard title={tr("旅行社交接")} description={tr("只處理已授權並核對完成的團體訂票。系統不會自動寄送或對外傳檔。")}>
    <Button variant="secondary" isDisabled={busy} onPress={() => { clearReview(); proof(''); expand(!open) }}>{open ? tr("收起交接作業") : tr("團體訂票交接")}</Button>
    {open && <div data-sentry-block data-sentry-mask>
      <p>{tr("檔案含護照英文姓、名、號碼、效期及國籍。請先核對用途、接收單位與核准文件。")}</p>
      <fieldset className="operations-form-grid" disabled={busy}>
        <label className="operations-field">{tr("核准的旅行社代碼")}<input autoComplete="off" maxLength={36} value={destinationId} onChange={e => {clearReview(); destination(e.target.value.trim()); batch('')}} /></label>
        <label className="operations-field">{tr("交接驗證碼")}<input type="password" autoComplete="off" maxLength={36} value={proofId} onChange={e => {clearReview(); proof(e.target.value.trim())}} /></label>
        <label className="operations-field">{tr("既有核對單編號（新建時留白）")}<input autoComplete="off" maxLength={36} value={batchId} onChange={e => {clearReview(); batch(e.target.value.trim())}} /></label>
      </fieldset>
      {batchId ? <Button isDisabled={busy || !valid || !registrationId(batchId)} onPress={() => run('status')}>{tr("查詢交接狀態")}</Button>
        : <Button isDisabled={busy || !valid} onPress={() => run('prepare')}>{attempts[retryKey()] ? tr("重試原核對單") : tr("建立核對單")}</Button>}
      {busy && <p role="status">{tr("正在核對授權與最新版本…")}</p>}
      {error && <p role="alert">{tr(error)}</p>}
      {data && <>
        <p role="status">{tr("{0} · 已核對 {1} 人", tr(stages[data.state]), data.rows.length)}</p>
        {['ready','downloaded'].includes(data.state) && <p>{tr("核對期限至 {0}", taipei(data.expiresAt,tr.locale))}</p>}
        {data.state==='ready' && <p>{tr("一份 Excel 檔案包含全部 {0} 人，請確認人數後再下載。", data.rows.length)}</p>}
        {data.state==='ready' && <Button onPress={() => run('download')}>{tr("下載一次訂票檔")}</Button>}
        {data.state==='downloaded' && (confirm
          ? <Button onPress={() => run('begin')}>{tr("確認開始交付並逐人追蹤")}</Button>
          : <Button onPress={() => ask(true)}>{tr("已核對檔案與接收單位")}</Button>)}
        {['erasure_required','awaiting_individual_receipts'].includes(data.state) &&
          <label className="operations-field">{data.state==='erasure_required' ? tr("銷毀證明編號"):tr("個人回執編號")}<input autoComplete="off" value={evidenceId} maxLength={36} onChange={e => evidence(e.target.value.trim())}/></label>}
        {data.state==='erasure_required' && <Button isDisabled={!registrationId(evidenceId)} onPress={() => run('erase')}>{tr("驗證銷毀證明")}</Button>}
        <ul>{data.rows.map(r => <li key={r.personId}>{tr("報名識別碼")} {r.personId.slice(0,8)}
          {r.outcome && <span>{r.outcome==='accepted' ? ' ' + tr("已受理") : ' ' + tr("未受理")}</span>}
          {data.state==='awaiting_individual_receipts' && !r.outcome && <>
            <Button isDisabled={!registrationId(evidenceId)} onPress={() => run('receipt', r.personId, 'accepted')}>{tr("核對受理回執")}</Button>
            <Button isDisabled={!registrationId(evidenceId)} onPress={() => run('receipt', r.personId, 'rejected')}>{tr("核對退回回執")}</Button>
          </>}
          {r.outcome && <Button onPress={() => run('correct',r.personId)}>
            {attempts[retryKey(r.personId)] ? tr("重查原更正結果") : tr("建立更正核對單")}
          </Button>}
        </li>)}</ul>
      </>}
    </div>}
  </AdminSectionCard>
}

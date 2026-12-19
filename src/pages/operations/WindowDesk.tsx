import { WindowOfficeTables, type OfficeApi } from './WindowOfficeTables'
import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import type { RegistrationWindowDeskRow as Row, RegistrationWindowSummary as Summary, RegistrationWindowMode } from '@hallelujahhomechurch/operations-client'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import type { WindowProps } from './RegistrationWindows'
import { phaseLabel, lastSecond, taipei } from './registration-time'
import { registrationId } from './registration-receipts'

type Action = { row: Row; decision: 'approve' | 'reject' } | 'reset' | 'intake'
const state = { pending: '待審查', confirmed: '已核准', rejected: '已拒絕', cancel_pending: '取消待審', canceled: '已取消' }
const size = 10
const modes = { live: '正式', trial: '試報' }

export function WindowDesk({ api, event, back, grants, assigned }: {
  assigned?: boolean
  api: WindowProps['api'] & OfficeApi; grants: WindowProps['grants']; event: Summary & { officeTables?: boolean }; back: (message?: string) => void
}) {
  const [mode, setMode] = useState<RegistrationWindowMode>('live')
  const [page, go] = useState(1)
  const [data, load] = useState<Awaited<ReturnType<typeof api.desk>>>()
  const [error, fail] = useState('')
  const [message, notify] = useState('')
  const [action, confirm] = useState<Action>()
  const [busy, setBusy] = useState(false)
  const [version, refresh] = useState(0)
  const request = useRef<AbortController | null>(null)
  const { eventId, eventVersion } = event
  const intakeLabel = event.paused ? '恢復原排程' : '暫停收件'
  const canChange = event.controlVersion && (!assigned || !event.paused) && typeof api.pause === 'function'
  useEffect(() => {
    const c = new AbortController()
    request.current = c
    api.desk({ eventId, mode, page, size }, c.signal).then(result => {
      if (c.signal.aborted) return
      if (result.rows.some(row => row.mode !== mode || !registrationId(row.entryId) || !registrationId(row.entryVersion))) throw Error()
      if (page > 1 && !result.rows.length) go(1)
      else load(result)
    }).catch(() => { if (!c.signal.aborted) fail('無法核對名單，請返回排程後重新載入。') })
    return () => c.abort()
  }, [api, eventId, mode, page, version])

  async function submit() {
    const signal = request.current?.signal
    if (busy || !action || !signal || signal.aborted) return
    setBusy(true)
    try {
      if (action === 'intake') {
        if (!canChange || !event.controlVersion) return
        const receipt = await api.pause({ eventId, controlVersion:event.controlVersion, paused:!event.paused },signal)
        if (receipt.eventId !== eventId || receipt.paused !== !event.paused) throw Error()
        if (!signal.aborted) back(event.title + ' · 已' + intakeLabel)
        return
      }
      if (action === 'reset') {
        if (mode !== 'trial' || !event.trialVersion) return
        const { removed } = await api.reset({ eventId, eventVersion: event.trialVersion }, signal)
        if (!Number.isSafeInteger(removed) || removed < 0) throw Error()
        if (!signal.aborted) back('已清除 ' + removed + ' 筆試報資料。')
        return
      }
      const { row: { entryId, entryVersion }, decision } = action
      const receipt = await api.decide({ eventId, entryId, entryVersion, mode, decision }, signal)
      if (signal.aborted) return
      if (receipt.entryId !== entryId || receipt.mode !== mode || receipt.state !== (decision === 'approve' ? 'confirmed' : 'rejected')) throw Error()
      notify(modes[mode] + '申請' + state[receipt.state] + '。')
      load(undefined); refresh(v => v + 1)
    } catch {
      if (!signal.aborted) fail('無法確認處理結果，請先返回排程核對最新名單，避免重複操作。')
    } finally {
      if (!signal.aborted) { setBusy(false); confirm(undefined) }
    }
  }
  return <AdminEditorPageLayout className="registration-roster" title={event.title + ' · ' + modes[mode] + '名單'}
    description={phaseLabel[event.phase] + " · 台灣時間 " + taipei(event.opensAt) + " 至 " + lastSecond(event.closesAt)}
    actions={<>
      {canChange && !action && <Button isDisabled={busy} onPress={() => confirm('intake')}>{intakeLabel}</Button>}
      <Button isDisabled={busy} onPress={() => back()}>返回排程</Button>
    </>}>
    {error ? <p role="alert">{error}</p> : action === 'intake' ? <AdminSectionCard title={intakeLabel+'「'+event.title+'」？'}>
      <p>{event.paused ? '僅依原本的開放與截止時間收件。' : '立即停止本場試報和正式報名，已送出的紀錄會保留。'}</p>
      <div className="toolbar-actions">
        <Button isDisabled={busy} onPress={() => confirm(undefined)}>取消</Button>
        <Button variant={event.paused ? 'primary':'danger'} isDisabled={busy} onPress={submit}>確認{intakeLabel}</Button>
      </div>
    </AdminSectionCard> : action ? <AdminSectionCard
      tone={action === 'reset' || action.decision === 'reject' ? 'danger' : 'default'}
      title={action === 'reset' ? '重置「' + event.title + '」的全部試報（目前 ' + data?.total + ' 筆）？' : (action.decision === 'approve' ? '核准' : '拒絕') + action.row.name + '的' + modes[mode] + '申請？'}>
      <p>{action === 'reset' ? '將清除所有頁面的試報，無法復原。若有新試報，請重新載入再確認。正式報名不受影響。'
        : '送出時間 ' + taipei(action.row.submittedAt) + ' · ' + action.row.entryId.slice(0, 8)}</p>
      <div className="toolbar-actions">
        <Button isDisabled={busy} onPress={() => confirm(undefined)}>返回核對</Button>
        <Button variant={action !== 'reset' && action.decision === 'approve' ? 'primary' : 'danger'} isDisabled={busy} onPress={submit}>
          {action === 'reset' ? '確認重置試報' : action.decision === 'approve' ? '確認核准' : '確認拒絕'}
        </Button>
      </div>
    </AdminSectionCard> : <>
      <div className="toolbar-actions">{(['live', 'trial'] as const).map(value =>
        <Button key={value} isDisabled={mode === value} onPress={() => { load(undefined); go(1); notify(''); setMode(value) }}>
          {modes[value]}名單
        </Button>)}</div>
      {message && <p role="status">{message}</p>}
      {!data ? <p role="status">讀取名單中…</p> : <>
        {mode === 'live' && event.officeTables === true && !event.paused && data.total > 0 && grants.logistics && typeof api.officeView === "function" &&
          <WindowOfficeTables key={[eventId, eventVersion, grants.documents, grants.export].join('/')}
            api={api} eventId={eventId} eventVersion={eventVersion} grants={grants} />}
        <p>{modes[mode]}共 {data.total} 筆</p>
        {data.rows.map(row => <AdminSectionCard key={row.entryId} title={row.name}
          description={state[row.state] + ' · ' + taipei(row.submittedAt) + ' · ' + row.entryId.slice(0, 8)}>
          {row.answers.map(({ label, value }, i) => <p key={i}><strong>{label}</strong>　{value}</p>)}
          {row.state === 'pending' && <div className="toolbar-actions">
            <Button onPress={() => confirm({ row, decision: 'approve' })}>核准</Button>
            <Button variant="danger" onPress={() => confirm({ row, decision: 'reject' })}>拒絕</Button>
          </div>}
        </AdminSectionCard>)}
        {data.total > size && <PaginationBar page={page} totalPages={Math.ceil(data.total / size)} countLabel={data.total + ' 筆'}
          labels={{ previous: '上一頁', next: '下一頁' }} onPageChange={v => { load(undefined); go(v) }} />}
        {mode === 'trial' && event.trialVersion && data.total > 0 && <AdminSectionCard tone="danger" title="清除試報資料">
          <Button variant="danger" onPress={() => confirm('reset')}>重置試報</Button>
        </AdminSectionCard>}
      </>}
    </>}
  </AdminEditorPageLayout>
}

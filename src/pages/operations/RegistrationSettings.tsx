import { pilotRetention, pilotRetentionWarning } from './registration-pilot'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { matchesEventReceipt } from './registration-receipts'
import { eventTitle, taipei } from './registration-time'
import { Button } from '@hallelujahhomechurch/ui'
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { AdminPageHeader, AdminSectionCard } from '../../components/patterns'
import type { OperationsApi } from '../../lib/operations-api'

type Client = OperationsApi['registrations']
type Events = Awaited<ReturnType<Client['queryRegistrationEvents']>>
type EventRow = Events['rows'][number]
type Action = Parameters<Client['changeRegistrationEvent']>[1]
const titles = {
  create: '建立草稿', publish: '發布活動', unpublish: '取消發布',
  open: '開放收件', close: '停止收件', archive: '封存活動', restore: '解除封存',
}
const reasons = { correction: '更正資料', reconciliation: '核對帳務', support: '協助報名者' }

export type NewEventDraft = { id: string; capacity: string; ends: string; archive: string; purge: string; purgeEdited: boolean }

export function RegistrationSettings({ client, data, event, reload, invalidate, draft, saveDraft }: {
  draft?: NewEventDraft
  saveDraft: (draft?: NewEventDraft) => void
  client: Client
  data: Events
  event?: EventRow
  reload: () => void
  invalidate: (reason: unknown) => boolean
}) {
  const [eventId] = useState(() => event?.eventId ?? draft?.id ?? crypto.randomUUID())
  const [command, setCommand] = useState<Action>()
  const [stage, setStage] = useState<'edit' | 'saving' | 'unknown' | 'saved'>('edit')
  const [error, setError] = useState('')
  const [policyChanged, setPolicyChanged] = useState(false)
  const [edited, setEdited] = useState(!!draft)
  const { dialog, confirmDiscard } = useUnsavedChanges(
    stage !== 'saved' && (edited || !!command), stage === 'saving',
  )
  const running = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => running.current?.abort(), [])
  const enabled = data.intakeEnabled && data.maxRetentionDays > 0
  const policy = pilotRetention(data.maxRetentionDays)
  const pilot = !event && policy === 'ready'
  const blocked = !event && (policyChanged || policy === 'blocked')
  const purgeInput = useRef<HTMLInputElement>(null)
  function edit(e: FormEvent<HTMLFormElement>) {
    setEdited(true)
    if (event) return
    const purge = purgeInput.current
    const purgeEdited = draft?.purgeEdited === true || e.target === purge
    if (pilot && !purgeEdited && purge && e.target instanceof HTMLInputElement && e.target.name === 'ends') {
      // datetime-local exposes wall time as UTC milliseconds, independent of the device zone.
      const ends = e.target.valueAsNumber
      purge.value = Number.isFinite(ends) ? new Date(ends + 30 * 86400000).toISOString().slice(0, 16) : ''
    }
    const form = new FormData(e.currentTarget)
    saveDraft({
      id: eventId, purgeEdited, capacity: String(form.get('capacity')), ends: String(form.get('ends')),
      archive: String(form.get('archive')), purge: String(form.get('purge')),
    })
  }
  function prepare(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (blocked) return
    const fields = new FormData(e.currentTarget)
    const readTime = (name: string) => Date.parse(fields.get(name) + ':00+08:00')
    const archive = readTime('archive')
    const operationId = crypto.randomUUID()
    setError('')
    if (event) {
      const reason = fields.get('reason')
      if (reason !== 'support' && reason !== 'correction' && reason !== 'reconciliation') return
      if (!(archive > Date.now() && archive < Date.parse(event.purgeAt))) {
        setError('新封存時間必須晚於現在且早於清除時間。')
        return
      }
      setCommand({ action: 'restore', operationId, reason, eventVersion: event.eventVersion, archiveAt: new Date(archive).toISOString() })
      return
    }
    const ends = readTime('ends')
    const purge = readTime('purge')
    if (!(ends > Date.now() && ends <= archive && archive < purge && purge <= ends + data.maxRetentionDays * 86400000)) {
      setError('請依序填寫未來的結束、封存與清除時間，清除時間不可超過核准期限。')
      return
    }
    setCommand({
      action: 'create', operationId, capacity: Number(fields.get('capacity')),
      endsAt: new Date(ends).toISOString(), archiveAt: new Date(archive).toISOString(), purgeAt: new Date(purge).toISOString(),
      extra: 0, unlimitedExtra: false, latePolicy: 0, fullPolicy: 0,
    })
  }
  async function submit() {
    if (blocked || !command || running.current || stage === 'saved') return
    const controller = new AbortController()
    running.current = controller
    setStage('saving')
    try {
      if (pilot && command.action === 'create') {
        // The operator may have kept the confirmation open across a policy change.
        const latest = await client.queryRegistrationEvents({ page: 1, pageSize: 1 }, controller.signal)
        if (controller.signal.aborted) return
        if (pilotRetention(latest.maxRetentionDays) !== 'ready') {
          setStage('edit')
          setPolicyChanged(true)
          return
        }
      }
      saveDraft(undefined)
      const receipt = await client.changeRegistrationEvent(eventId, command, controller.signal)
      if (!controller.signal.aborted) setStage(matchesEventReceipt(command, receipt, event) ? 'saved' : 'unknown')
    } catch (reason) {
      if (!controller.signal.aborted && !invalidate(reason)) setStage('unknown')
    } finally {
      running.current = null
    }
  }
  if (blocked || data.maxRetentionDays <= 0) return <AdminSectionCard title="活動設定">
    {dialog}
    {blocked ? <p role="alert">{pilotRetentionWarning}</p> : <p>保存期限尚未核准，目前僅供查看。</p>}
    <Button onPress={() => confirmDiscard(reload)}>返回活動總覽</Button>
  </AdminSectionCard>
  return <section className="page-stack registration-roster">
    {dialog}
    <AdminPageHeader title={event ? '活動設定' : '建立活動草稿'}
      description={'活動代碼 ' + eventId + '。時間均為台灣時間。'}
      actions={<Button isDisabled={stage === 'saving'} onPress={() => confirmDiscard(reload)}>返回活動總覽</Button>} />
    {event && <p>{eventTitle(event)} · 清除 {taipei(event.purgeAt)}</p>}
    <div hidden={!!command}>
      {!event || event.archived ? <AdminSectionCard title={event ? '解除封存' : '名額與保存期限'}
        description={event ? '解除後仍不發布、不收件。' : '額滿即停止，無增額名額。活動結束後最長保存 ' + data.maxRetentionDays + ' 天。'}>
        {pilot && <p>隔離試辦會先填入活動結束後 30 天的清除時間，手動修改後不再自動調整。</p>}
        <form className="operations-form-grid" onChange={edit} onSubmit={prepare}>
          {!event ? <>
            <label className="operations-field">名額（0 表示不限）<input type="number" required name="capacity" defaultValue={draft?.capacity} min="0" max="2147483647" /></label>
            <label className="operations-field">活動結束時間<input type="datetime-local" required name="ends" defaultValue={draft?.ends} /></label>
          </> : <label className="operations-field">解除原因<select name="reason" required defaultValue="">
            <option value="">請選擇</option>
            {Object.entries(reasons).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select></label>}
          <label className="operations-field">封存時間<input type="datetime-local" required name="archive" defaultValue={draft?.archive} /></label>
          {!event && <label className="operations-field">清除時間<input type="datetime-local" required ref={purgeInput} name="purge" defaultValue={draft?.purge} /></label>}
          <Button type="submit" variant="primary">核對設定</Button>
        </form>
        {error && <p role="alert">{error}</p>}
      </AdminSectionCard> : <AdminSectionCard title="發布與收件"
        description={enabled ? '發布後才能開放收件。封存會停止收件並限制名冊查閱。' : policy === 'ready'
          ? '收件維持關閉。請從「公開資訊」核對活動設定並排程刊登。取消發布會讓舊網址和 QR Code 失效。'
          : '尚未啟用發布與收件，仍能停止收件或封存。'}>
        <div className="toolbar-actions">
          {(['publish', 'open', 'close', 'unpublish', 'archive'] as const).map(action => {
            const allowed = {
              publish: enabled && !event.published && !event.open,
              open: enabled && event.published && !event.open && Date.parse(event.endsAt) > Date.now(),
              close: event.open, unpublish: event.published && !event.open, archive: true,
            }
            return allowed[action] && <Button key={action} onPress={() => setCommand({
              action, operationId: crypto.randomUUID(), eventVersion: event.eventVersion,
            })}>{titles[action]}</Button>
          })}
        </div>
      </AdminSectionCard>}
    </div>
    {stage === 'saved' ? <p role="status">已完成{command && titles[command.action]}，請返回總覽核對最新狀態。</p>
      : command && <AdminSectionCard title={'確認' + titles[command.action]} tone={command.action === 'archive' ? 'danger' : 'default'}>
        {command.action === 'create' && <p>名額 {command.capacity || '不限'} · 結束 {taipei(command.endsAt)} · 封存 {taipei(command.archiveAt)} · 清除 {taipei(command.purgeAt)}。草稿不會開放收件。</p>}
        {policy === 'ready' && (command.action === 'archive' || command.action === 'unpublish') &&
          <p>試辦官網的活動介紹將立即下架，舊網址和 QR Code 會失效。</p>}
        {command.action === 'restore' && <p>{reasons[command.reason]} · 封存 {taipei(command.archiveAt)}</p>}
        {stage === 'unknown' && <p role="alert">尚未確認結果，請用原操作重試或返回總覽核對。</p>}
        <div className="toolbar-actions">
          {stage === 'edit' && <Button onPress={() => setCommand(undefined)}>返回修改</Button>}
          <Button isDisabled={stage === 'saving'} variant="primary" onPress={submit}>
            {stage === 'unknown' ? '重試原操作' : '確認' + titles[command.action]}
          </Button>
        </div>
      </AdminSectionCard>}
  </section>
}

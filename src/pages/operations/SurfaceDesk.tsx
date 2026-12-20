import { useStaffCopy } from '../../preferences/staff-copy'
import { AlertDialog, Button } from '@hallelujahhomechurch/ui'
import { QRCodeSVG } from 'qrcode.react'
import { useLayoutEffect, useRef, useState } from 'react'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import type { Client } from './registration-finance'
import { layouts, type Program } from './registration-program'
import { matchesEventReceipt, registrationId } from './registration-receipts'
import { eventTitle, taipei } from './registration-time'
import { pilotRetention } from './registration-pilot'
import { checkChange, checkSurface, placement, placements, wallTime, type Command, type EventRow, type State } from './registration-surface'
import type { EditorMemory } from './RegistrationsPage'

type Props = { editor: EditorMemory; client: Client; event: EventRow; back: () => void }
type Intent = 'publish' | 'schedule' | 'rotate' | 'withdraw'
const actions = { publish: '發布活動設定', schedule: '刊登排程', rotate: '更新網址', withdraw: '撤回刊登' }
const notices = {
  publish: '只發布設定，尚未刊登。請回總覽重新選擇「公開資訊」設定排程。',
  schedule: '已儲存刊登排程。請依台灣時間核對顯示位置和網址。',
  rotate: '已更新網址，舊網址和 QR Code 已失效。',
  withdraw: '已撤回刊登，舊網址和 QR Code 已失效。',
}

function LocalLink({ link }: { link: string }) {
  const tr = useStaffCopy()

  const [status, inform] = useState('')
  const url = 'http://127.0.0.1:56543/registrations/zh-Hant#' + link
  async function copy() {
    try { await navigator.clipboard.writeText(url); inform(tr("已複製本機網址。")) }
    catch { inform(tr("無法自動複製，請選取上方網址手動複製。")) }
  }
  return <AdminSectionCard title={tr("本機試辦網址")} description={tr("只限這台電腦的試辦官網。其他裝置掃碼無法開啟，請勿對外發送。")}>
    <p>{url}</p>
    <div className="toolbar-actions">
      <QRCodeSVG role="img" aria-label={tr("試辦活動網址 QR Code")} value={url} size={164} marginSize={4} />
      <Button variant="secondary" onPress={copy}>{tr("複製網址")}</Button>
    </div>
    {status && <p role="status">{status}</p>}
  </AdminSectionCard>
}

export function SurfaceDesk({ editor, client, event, back }: Props) {
  const tr = useStaffCopy()

  const { eventId, eventVersion } = event
  const [data, load] = useState<{ state: State; program: Program }>()
  const [error, fail] = useState('')
  const [message, inform] = useState('')
  const [busy, setBusy] = useState(false)
  const [dirty, edit] = useState(false)
  const [checked, check] = useState(false)
  const [intent, confirm] = useState<Intent>()
  const [position, place] = useState<keyof typeof placements>('hidden')
  const [start, setStart] = useState(() => wallTime(Date.now()))
  const [end, setEnd] = useState(() => wallTime(Date.parse(event.endsAt)))
  const [now, tick] = useState(Date.now)
  const work = useRef<AbortController | null>(null)
  const sending = useRef(false)
  const { dialog, confirmDiscard } = useUnsavedChanges(dirty && !error, busy)
  useLayoutEffect(() => {
    const c = new AbortController()
    work.current = c
    const query = { action: 'query', eventVersion } as const
    Promise.all([client.manageRegistrationSurface(eventId, query, c.signal),
      client.manageRegistrationProgram(eventId, query, c.signal)]).then(([state, program]) => {
      if (c.signal.aborted) return
      checkSurface(event, state, program)
      if (state.enabled) {
        place(placement(state))
        setStart(wallTime(Date.parse(state.from!)))
        setEnd(wallTime(Date.parse(state.until!)))
      }
      const pending = editor.current
      if (pending?.tab === '公開資訊' && pending.event === eventId && pending.version === eventVersion) {
        if (pending.program === state.programRevision && pending.revision === state.revision &&
          state.programRevision && Date.parse(event.endsAt) > Date.now()) {
          place(pending.position)
          setStart(pending.start)
          setEnd(pending.end)
          edit(true)
          inform("已還原未送出的排程，請重新核對內容與時間。")
        } else inform("排程或設定版本已變更，未還原暫存的排程。")
      }
      load({ state, program })
    }).catch(() => { if (!c.signal.aborted) { editor.current = undefined; fail("無法核對活動與公開資訊版本，請返回總覽重新查詢。") } })
    return () => c.abort()
  }, [client, event, eventId, eventVersion, editor])

  const { state, program } = data ?? {}
  useLayoutEffect(() => {
    if (!state) return
    editor.current = dirty && !busy && !error
      ? { tab: '公開資訊', event: eventId, version: eventVersion, program: state.programRevision,
        revision: state.revision, start, end, position }
      : undefined
  }, [editor, eventId, eventVersion, state, dirty, busy, error, start, end, position])
  const blocks = program?.draft?.settings.Layout
  const eligible = program?.reviewed === true && registrationId(program.revision) && program.draft?.modules.includes('page') &&
    !!blocks?.length && blocks.length <= 40 && blocks.every(b => Object.hasOwn(layouts, b.Kind) && b.Text?.trim() && [...b.Text].length <= 2000)
  const expires = Date.parse(event.endsAt)
  const until = Date.parse(state?.until ?? '')
  const from = Date.parse(state?.from ?? '')
  useLayoutEffect(() => {
    const next = Math.min(...[from, until, expires].filter(t => t > now))
    if (!Number.isFinite(next)) return
    const timer = window.setTimeout(() => tick(Date.now()), Math.min(2147483647, Math.max(1, next - Date.now())))
    return () => window.clearTimeout(timer)
  }, [now, from, until, expires])
  const active = state?.enabled && until > now
  const canSchedule = eligible && state?.programRevision && expires > now
  const begin = Date.parse(start + ':00+08:00')
  const finish = Date.parse(end + ':00+08:00')
  const valid = begin < finish && finish > now && finish <= expires
  const summary = valid ? tr('{0} · {1} 至 {2}', tr(placements[position]), taipei(new Date(begin).toISOString(), tr.locale), taipei(new Date(finish).toISOString(), tr.locale)) : ''
  const oldLinkWarning = tr('原網址和 QR Code 將立即失效。')
  const impact = {
    publish: '只更新活動狀態。返回總覽後，還需另外排程才會顯示在試辦官網。',
    schedule: summary + (active ? (tr.locale === 'en' ? '. ' : '。') + oldLinkWarning : ''),
    rotate: tr('排程與顯示位置不變。{0}', oldLinkWarning),
    withdraw: tr('立即取消排程並下架。{0}', oldLinkWarning),
  }

  async function submit() {
    const signal = work.current?.signal
    if (!intent || !state || !program || !signal || signal.aborted || sending.current || error) return
    sending.current = true
    confirm(undefined)
    setBusy(true)
    try {
      const timeout = AbortSignal.any([signal, AbortSignal.timeout(30000)])
      const policy = await client.queryRegistrationEvents({ page: 1, pageSize: 1 }, timeout)
      timeout.throwIfAborted()
      if (policy.intakeEnabled !== false || pilotRetention(policy.maxRetentionDays) !== 'ready') throw Error()
      if (intent === 'publish') {
        if (!checked || !eligible || event.open || event.published || expires <= Date.now()) throw Error()
        const latest = await client.manageRegistrationProgram(eventId, { action: 'query', eventVersion }, timeout)
        timeout.throwIfAborted()
        if (!latest.reviewed || latest.eventVersion !== eventVersion || latest.revision !== program.revision) throw Error()
        const command = { action: 'publish', programRevision: latest.revision, eventVersion, operationId: crypto.randomUUID() } as const
        const receipt = await client.changeRegistrationEvent(eventId, command, timeout)
        if (!matchesEventReceipt(command, receipt, event) || receipt.open) throw Error()
        if (!signal.aborted) load(undefined)
      } else {
        const command: Command = { action: intent, eventVersion, revision: state.revision }
        if (intent === 'schedule') {
          if (!canSchedule || !checked || !valid || finish <= Date.now()) throw Error()
          Object.assign(command, { programRevision: state.programRevision, listed: position !== 'hidden', featured: position === 'home',
            from: new Date(begin).toISOString(), until: new Date(finish).toISOString() })
        } else if (!active || until <= Date.now()) throw Error()
        const result = await client.manageRegistrationSurface(eventId, command, timeout)
        checkSurface(event, result, program)
        checkChange(command, state, result)
        if (!signal.aborted) load({ program, state: result })
      }
      if (!signal.aborted) {
        inform(notices[intent])
        if (intent === 'schedule' || intent === 'publish') edit(false)
        check(false)
        tick(Date.now())
      }
    } catch {
      if (!signal.aborted) fail(tr("無法確認結果、權限或版本，請返回總覽重查，勿重複送出。"))
    } finally { sending.current = false; if (!signal.aborted) setBusy(false) }
  }

  return <AdminEditorPageLayout title={tr("公開資訊")} className="registration-roster" description={eventTitle(event,tr)}
    actions={<Button variant="ghost" isDisabled={busy} onPress={() => confirmDiscard(back)}>{tr("返回活動總覽")}</Button>}>
    {dialog}
    <p>{tr("隔離試辦 · 僅刊登活動介紹，不開放報名。時間均為台灣時間。")}</p>
    {dirty && !busy && !error && <p>{tr("未送出的排程僅暫存於此分頁。重新整理或關閉後會清除。")}</p>}
    {message && !error && !busy && <p role="status">{tr(message)}</p>}
    {error ? <p role="alert">{tr(error)}</p> : busy || (!data && !message) ? <p role="status">{tr("正在核對版本…")}</p> : state && <>
      <AdminSectionCard title={active ? now < from ? tr("已排程，尚未刊登") : tr("刊登中") : state.enabled ? tr("已下架") : tr("未刊登")}
        description={tr("活動代碼") + ' ' + eventId}>
        {active && <p>{tr("{0} · {1} 至 {2}", tr(placements[placement(state)]), taipei(state.from!,tr.locale), taipei(state.until!,tr.locale))}</p>}
        {active && now < from && <p>{tr("開始前無法開啟網址。")}</p>}
        {!active && state.revision && <p>{tr("先前的網址與 QR Code 已失效。")}</p>}
      </AdminSectionCard>
      {active && state.link && <LocalLink key={state.link} link={state.link} />}
      {expires <= now ? <p>{tr("活動已結束，無法再刊登。")}</p> : !eligible || event.open || (event.published && !state.programRevision)
        ? <p>{tr("請先在「表單與年度複製」加入頁面區塊並核對設定。只使用純文字，移除個資、聯絡方式與連結。已發布的活動須先取消發布才能修改。")}</p>
        : <>
          <AdminSectionCard title={tr("核對活動介紹")} description={tr("請核對活動、時間和地點。任何取得網址的人都可能看見內容。")}>
            {blocks?.map(b => b.Kind === 'heading' ? <h2 key={b.ID}>{b.Text}</h2> :
              <p key={b.ID} style={{ whiteSpace: 'pre-wrap' }}>{b.Kind === 'schedule' ? tr("時間 ·") + ' ' : b.Kind === 'location' ? tr("地點 ·") + ' ' : ''}{b.Text}</p>)}
            <label><input type="checkbox" checked={checked} onChange={e => check(e.target.checked)} /> {tr("我已核對活動與文字，確認可公開且不含個資。")}</label>
          </AdminSectionCard>
          {!event.published ? <AdminSectionCard title={tr("發布活動設定")} description={tr("發布設定後，還需回到這裡排程刊登。")}>
            <Button variant="primary" isDisabled={!checked} onPress={() => confirm('publish')}>{tr("發布活動設定")}</Button>
          </AdminSectionCard> : <AdminSectionCard title={tr("刊登排程")} description={tr("開始時間已過會立即刊登。下架時間不可晚於活動結束。")}>
            <div className="operations-form-grid">
              <label className="operations-field">{tr("顯示位置")}<select value={position} onChange={e => { place(e.target.value as keyof typeof placements); edit(true) }}>
                {Object.entries(placements).map(([k, v]) => <option key={k} value={k}>{tr(v)}</option>)}
              </select></label>
              <label className="operations-field">{tr("開始刊登")}<input type="datetime-local" value={start} onChange={e => { setStart(e.target.value); edit(true) }} /></label>
              <label className="operations-field">{tr("自動下架")}<input type="datetime-local" value={end} onChange={e => { setEnd(e.target.value); edit(true) }} /></label>
            </div>
            {position === 'hidden' && <p>{tr("不列在首頁或活動列表，持有網址仍可瀏覽。")}</p>}
            {!valid && <p role="alert">{tr("下架時間須晚於現在與開始時間，且不得超過活動結束時間。")}</p>}
            {active && <p>{tr("重新排程會更換網址，舊 QR Code 也會失效。")}</p>}
            <Button variant="primary" isDisabled={!checked || !valid} onPress={() => confirm('schedule')}>{tr("核對刊登排程")}</Button>
          </AdminSectionCard>}
        </>}
      {active && <AdminSectionCard title={tr("網址與下架")} tone="danger" description={oldLinkWarning}>
        <div className="toolbar-actions">
          <Button variant="secondary" onPress={() => confirm('rotate')}>{tr("更新網址")}</Button>
          <Button variant="danger" onPress={() => confirm('withdraw')}>{tr("撤回刊登")}</Button>
        </div>
      </AdminSectionCard>}
      {intent && <AlertDialog isOpen onOpenChange={open => { if (!open) confirm(undefined) }}
        title={tr('確認{0}', tr(actions[intent]))} description={<>{eventTitle(event,tr)}<br />{tr(impact[intent])}<br />{tr("本次操作不會開放報名。")}</>}
        confirmLabel={tr('確認{0}', tr(actions[intent]))} cancelLabel={tr("返回修改")} confirmVariant={intent === 'withdraw' ? 'danger' : 'primary'} onConfirm={submit} />}
    </>}
  </AdminEditorPageLayout>
}

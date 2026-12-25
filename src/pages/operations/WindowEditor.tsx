import { useStaffCopy } from '../../preferences/staff-copy'
import { Button, Field } from '@hallelujahhomechurch/ui'
import { useLayoutEffect, useRef, useState } from 'react'
import type { RegistrationWindowPreview } from '@hallelujahhomechurch/operations-client'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { registrationFailureStatus, registrationId } from './registration-receipts'
import { eventTitle, lastSecond, taipei, phaseLabel, windowTimes } from './registration-time'
import { ProgramDetails } from './ProgramDesk'
import { denied, directoryMessage, label } from './window-names'
import { changedMessage, importProgram, matches, preset, readWindow, rememberWindow, SourceChanged,
  validIds, visibleAccounts, type WindowMemory, type WindowState } from './window-draft'
import { WindowPeople } from './WindowPeople'
import type { WindowProps } from './RegistrationWindows'
import { useDeskAccess } from './useOfficeAccess'
import annual from './annual.json'


function wall(value: string) {
  return value && new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16)
}
const times = { opensAt: '全面開放時間', closesAt: '截止時間（不含此時刻）', startsAt: '活動開始時間', endsAt: '活動結束時間' }
function same(a: string[], b: string[]) {
  return a.length === b.length && new Set(a).size === a.length && a.every(id => b.includes(id))
}

export function WindowEditor({ api, client, events, loadImports, state, memory, verify, restored, interrupted, names: initialNames, done }: WindowProps & {
  state: WindowState; memory: WindowMemory; verify: NonNullable<WindowProps['verify']>
  restored?: boolean; interrupted?: boolean; names: Record<string, string>
  done: (message?: string, focus?: string) => void
}) {
  const tr = useStaffCopy()

  const [active, setActive] = useState(state)
  const { form, base, source, copyFrom } = active
  const editing = source.kind === 'edit'
  // The overview is only an optional source of choices. Fetch it independently
  // of the restored form and only once the operator has returned to creation.
  const reloadChoices = restored && !editing && !copyFrom ? loadImports : undefined
  const [choices, setChoices] = useState(reloadChoices ? undefined : events)
  const [importsFailed, failImports] = useState(false)
  const [attempt, retry] = useState(0)
  useLayoutEffect(() => {
    if (!reloadChoices) return
    const controller = new AbortController()
    const { signal } = controller
    reloadChoices(signal).then(result => {
      if (!signal.aborted) setChoices(result.rows)
    }).catch(() => {
      if (!signal.aborted) failImports(true)
    })
    return () => controller.abort()
  }, [reloadChoices, attempt])
  const [names, setNames] = useState(initialNames)
  const [preview, setPreview] = useState<Pick<RegistrationWindowPreview, 'phase' | 'liveCount'>>()
  const [error, fail] = useState(interrupted ? '上次匯入中斷，已保留原本的設定。如需匯入，請重新選擇活動。' : '')
  const [dirty, mark] = useState(!!restored)
  const [notice, show] = useState(restored && !interrupted && visibleAccounts(form).every(id => names[id])
    ? '已恢復未儲存的修改' : '')
  const [busy, setBusy] = useState(false)
  const { dialog, confirmDiscard } = useUnsavedChanges(dirty, busy)
  const running = useRef<AbortController | null>(null)
  const access = useDeskAccess(api, copyFrom, hidden => {
    running.current?.abort()
    if (!hidden) done(changedMessage, memory.pending.has(form.eventId) ? form.eventId : undefined)
  })
  useLayoutEffect(() => () => running.current?.abort(), [])
  function update(patch: Partial<WindowState['form']>, next = active) {
    const changed = { ...next, form: { ...next.form, ...patch } }
    memory.draft = rememberWindow(changed)
    setActive(changed); setPreview(undefined); mark(true); fail(''); show('')
  }
  async function run(origin?: WindowProps['events'][number]) {
    if (running.current || document.hidden || memory.pending.has(form.eventId)) return
    const c = new AbortController()
    running.current = c
    memory.draft = rememberWindow(active, !!origin)
    setBusy(true); mark(true); fail(''); show('')
    const signal = AbortSignal.any([c.signal, AbortSignal.timeout(30000)])
    let sent = false
    try {
      if (origin) {
        const next = await importProgram(client, form.eventId, origin, signal)
        signal.throwIfAborted()
        update({ testerIds: next.form.draft.annual ? form.testerIds : [], managerIds: next.form.draft.annual ? [] : form.managerIds }, next)
        return
      }
      if (!await verify(signal, visibleAccounts(form).length > 0)) return
      signal.throwIfAborted()
      if (source.kind !== 'preset') {
        const current = await readWindow(api, client, source, form.eventId, signal)
        signal.throwIfAborted()
        if (!same(base.testerIds, current.base.testerIds) || !same(base.managerIds, current.base.managerIds)) throw new SourceChanged()
      }
      if (document.hidden) return
      if (!preview) {
        const result = await api.preview(form, signal)
        signal.throwIfAborted()
        const item = result.window
        if (!matches(form, item) || item.eventVersion !== form.eventVersion || item.draft.annual !== form.draft.annual ||
          (!editing && result.liveCount !== 0) || (copyFrom && item.eventId === copyFrom.eventId) ||
          !same(form.managerIds, item.managerIds) || !same(form.testerIds, item.testerIds)) throw Error()
        setPreview({phase: result.phase, liveCount: result.liveCount})
      } else {
        // Crossing this boundary consumes the only submittable draft. Aborting
        // the request later cannot prove whether the server committed it.
        access.cancel()
        memory.clearDraft()
        memory.pending.set(form.eventId, form.eventVersion)
        sent = true
        const receipt = await api.save(form, signal)
        signal.throwIfAborted()
        if (!matches(form, receipt) || !registrationId(receipt.eventVersion) || receipt.eventVersion === form.eventVersion) throw Error()
        if (copyFrom && (receipt.liveCount !== 0 || receipt.eventVersion === copyFrom.eventVersion)) throw Error()
        memory.pending.delete(form.eventId)
        done(copyFrom ? tr('已另建「{0}」，目前暫停收件。新場次編號 {1}，版本 {2}。', receipt.title, receipt.eventId, receipt.eventVersion)
          : tr('已套用「{0}」排程。', receipt.title))
      }
    } catch (reason) {
      if (c.signal.aborted) return
      const status = registrationFailureStatus(reason)
      if (sent) {
        if ([400, 401, 403, 404, 409, 410, 422].includes(status)) {
          memory.pending.delete(form.eventId)
          done(denied(reason) ? '身分或權限已變更，無法套用。請重新核對權限。'
            : status === 409 || status === 410 ? '排程版本或報名資格已變更，無法套用。請核對最新排程及人員。'
            : '排程未套用，請重新核對表單、時間與人員。')
        } else done('', form.eventId)
      } else if (denied(reason)) done(changedMessage)
      else if (origin) {
        memory.draft = rememberWindow(active)
        fail(tr("找不到可匯入的表單草稿。已保留原本設定，請重新選擇。"))
      } else if (reason instanceof SourceChanged || [404, 410].includes(status)) done(changedMessage)
      else {
        setPreview(undefined)
        fail(reason instanceof DOMException && reason.name === 'TimeoutError'
          ? tr("核對逾時，尚未送出排程。請重新預覽。")
          : [400, 409, 422].includes(status)
          ? tr("預覽失敗。請確認會員資格、表單與時間。若他人已更新排程，請返回重新載入。")
          : tr("無法預覽，請核對設定及人員後再試。"))
      }
    } finally {
      running.current = null
      if (!c.signal.aborted) setBusy(false)
    }
  }
  const questions = form.draft.form?.Pages.flatMap(page => page.Questions) ?? []
  const issue = !questions.some(q => q.Kind === 'member') || questions.some(q => !['member', 'single', 'multi', 'dropdown'].includes(q.Kind))
    ? '請匯入含會員資料欄位的表單，其他題目限單選、複選或下拉選單。'
    : !form.title.trim() ? '請填寫活動名稱。'
    : (form.startsAt || base.startsAt || form.draft.annual && !editing) && !(Date.parse(form.startsAt??'') < Date.parse(form.endsAt))
      ? '請填寫早於活動結束的開始時間。'
    : !(Date.parse(form.opensAt) < Date.parse(form.closesAt) && Date.parse(form.closesAt) < Date.parse(form.endsAt))
      ? '請依序填寫開放、截止及活動結束時間。'
      : !validIds(form.testerIds) || !validIds(form.managerIds) ? '請核對人員，每組限 100 人且不可重複。'
      : visibleAccounts(form).some(id => !names[id]) ? '請移除無法辨識的帳號，再重新選擇。' : ''
  const current = form
  const pausedOnCreate = !editing && form.draft.annual
  return <AdminEditorPageLayout className="registration-roster" title={preview ? tr("核對排程") : copyFrom ? tr("另建新場次") : editing ? tr("更改排程與人員") : tr("建立排程")}
    actions={<Button isDisabled={busy} onPress={() => confirmDiscard(() => done())}>{tr("返回排程")}</Button>}>
    {dialog}
    {notice && <p role="status">{tr(notice)}</p>}
    {error && <p role="alert">{tr(error)}</p>}
    {busy ? <p role="status">{tr("處理中…")}</p> : <>
      {copyFrom && <p>{tr("沿用「{0}」的時間與提前報名名單，使用最新年會範本。新場次不帶入原有報名，單場管理員須另行指派。原場次維持不變。", copyFrom.title)}</p>}
      {!editing && !copyFrom && !preview && <AdminSectionCard title={tr("報名表單")} description={source.kind === 'program' ? tr("已匯入活動草稿，請確認時間與人員。") : tr("已帶入宣教年會設定。也可從活動總覽目前這一頁的草稿匯入表單，另設時間與人員。")}>
        <div className="toolbar-actions">
          <Button onPress={() => update({ testerIds: form.testerIds, managerIds: [] }, preset())}>{tr("載入年會預設")}</Button>
          {importsFailed ? <><p role="alert">{tr("無法讀取可匯入的活動，已保留目前設定。")}</p>
            <Button onPress={() => { failImports(false); retry(value => value + 1) }}>{tr("重新讀取可匯入的活動")}</Button></>
            : !choices && <p role="status">{tr("正在讀取可匯入的活動…")}</p>}
          {choices?.filter(e => !e.archived).map(e => <Button key={e.eventId} onPress={() => run(e)}>{tr("匯入 {0}", eventTitle(e,tr))}</Button>)}
        </div>
      </AdminSectionCard>}
      {preview ? <AdminSectionCard title={current.title + ' · ' + phaseLabel[preview.phase]}>
        <p>{windowTimes(current,tr)}。</p>
        {current.startsAt&&<p>{tr('活動開始時間')} · {taipei(current.startsAt,tr.locale)}</p>}
        <p>{tr("活動結束 {0} · 正式 {1} 筆", lastSecond(current.endsAt,tr.locale), preview.liveCount)}</p>
        <p>{tr("{0}已開啟表單的會員須重新載入。", current.paused ? tr("套用後暫停收件。") : tr("套用後依排程收件。"))}</p>
      </AdminSectionCard> : <AdminSectionCard title={tr("報名時間（台灣）")} description={tr("截止時間與活動結束時間請填下一分鐘的起點。例如收件到 12/30 全天，請填 12/31 00:00。建立後，活動名稱、表單與結束時間無法更改。")}>
        <Field label={tr("活動名稱")} maxLength={120} value={form.title} isDisabled={editing} onChange={title => update({ title })} />
        <div className="operations-form-grid">
          {(Object.keys(times) as (keyof typeof times)[]).map(key => <label className="operations-field" key={key}>
            {tr(times[key])}<input type="datetime-local" disabled={editing && key === 'endsAt'} value={wall(form[key]??'')}
              onChange={e => update({ [key]: e.target.value ? e.target.value + ':00+08:00' : key==='startsAt'?undefined:'' })} />
          </label>)}
        </div>
        {Number.isFinite(Date.parse(form.closesAt)) && <p>{tr("最後可報名時間 {0}（台灣時間）", lastSecond(form.closesAt,tr.locale))}</p>}
        <label><input type="checkbox" disabled={pausedOnCreate || base.paused} checked={form.paused} onChange={e => update({ paused: e.target.checked })} /> {tr("暫停收件")}{editing && base.paused && tr("（請到名單頁恢復原排程）")}</label>
        {pausedOnCreate && <p>{tr("請在建場時確認提前報名名單。年會建立後先暫停收件。完成場次版本綁定後，請到名單頁選擇「恢復原排程」。")}</p>}
      </AdminSectionCard>}
      {current.draft.form?.ID === annual.form.ID && !!Date.parse(current.endsAt) &&
        <p>{tr("活動結束後保留 30 天，預計於台灣時間 {0} 清理。離線檔需自行刪除。", taipei(new Date(Date.parse(current.endsAt)+30*86400000).toISOString()))}</p>}
      {(['testerIds', 'managerIds'] as const).filter(key => key === (form.draft.annual ? 'testerIds' : 'managerIds')).map(key => <WindowPeople key={key} names={names} revoke={() => done(directoryMessage)} ids={current[key]}
        title={key === 'testerIds' ? tr("提前報名名單") : tr("一般審核人員")}
        description={key === 'testerIds' ? tr("限有效會員。恢復收件後，名單內的會員可在全面開放前正式報名。開放後沿用原單，不用重新報名。") : tr("保留既有一般審核範圍。完整名冊權限請由全域管理員到本場名單的「活動設定 · 管理員」指派。")}
        change={preview ? undefined : (ids, user) => { if (user) setNames(old => ({ ...old, [user.id]: label(user) })); update({ [key]: ids }) }} />)}
      <details open={!!preview}><summary>{tr("查看表單與活動內容")}</summary><ProgramDetails draft={current.draft} annualFlightId={current.draft.form?.ID === annual.form.ID ? annual.form.Pages[0].Questions[3].ID : undefined} /></details>
      {issue && <p role="status">{tr(issue)}</p>}
      <div className="toolbar-actions">
        {preview && <Button onPress={() => setPreview(undefined)}>{tr("返回修改")}</Button>}
        <Button variant="primary" isDisabled={!!issue} onPress={() => run()}>
          {preview ? copyFrom ? tr("確認建立新場次") : tr("確認套用排程") : tr("預覽排程")}
        </Button>
      </div>
    </>}
  </AdminEditorPageLayout>
}

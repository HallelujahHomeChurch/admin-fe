import { Button, Field } from '@hallelujahhomechurch/ui'
import { useLayoutEffect, useRef, useState } from 'react'
import { OperationsApiError, type RegistrationWindow as Schedule, type RegistrationWindowPreview, type RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { registrationId } from './registration-receipts'
import { eventTitle, lastSecond, taipei, phaseLabel, windowTimes } from './registration-time'
import { ProgramDetails } from './ProgramDesk'
import { useWindowNames } from './window-names'
import { WindowPeople } from './WindowPeople'
import type { WindowProps } from './RegistrationWindows'
import { useDeskAccess } from './useOfficeAccess'
import annual from './annual.json'


function preset(): Schedule {
  return {
    eventId: crypto.randomUUID(), title: '2027 馬來西亞宣教年會',
    opensAt: '2026-12-20T12:00:00+08:00', closesAt: '2026-12-31T00:00:00+08:00',
    endsAt: '2027-04-09T00:00:00+08:00', paused: true, testerIds: [], managerIds: [],
    draft: annual as Schedule['draft'],
  }
}
// Copy scheduling fields explicitly. The reviewed annual template and new ID
// must never come from the old window, even if it includes extra properties.
function newAnnual(source: Schedule): Schedule {
  const {title, opensAt, closesAt, endsAt, testerIds, managerIds} = source
  return { ...preset(), title, opensAt, closesAt, endsAt, testerIds:[...testerIds], managerIds:[...managerIds] }
}
function wall(value: string) {
  return value && new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16)
}
const times = { opensAt: '全面開放時間', closesAt: '截止時間（不含此時刻）', endsAt: '活動結束時間' }
function matches(input: Schedule, result: Omit<Schedule, 'testerIds' | 'managerIds' | 'draft'>) {
  return input.eventId === result.eventId && input.title === result.title && input.paused === result.paused &&
    Date.parse(input.opensAt) === Date.parse(result.opensAt) && Date.parse(input.closesAt) === Date.parse(result.closesAt) &&
    Date.parse(input.endsAt) === Date.parse(result.endsAt)
}
function visibleAccounts(form: Schedule) {
  return form.draft.annual ? [...form.testerIds, ...form.managerIds] : form.managerIds
}
function same(a: string[], b: string[]) {
  return a.length === b.length && new Set(a).size === a.length && a.every(id => b.includes(id))
}

export function WindowEditor({ api, client, events, initial, copyFrom, done }: WindowProps & {
  initial?: Schedule; copyFrom?: RegistrationWindowSummary; done: (message?: string) => void
}) {
  const [form, setForm] = useState<Schedule>(() => initial ? copyFrom ? newAnnual(initial) : initial : preset())
  const editing = !!initial && !copyFrom
  const [original] = useState(() => visibleAccounts(form))
  const { names, remember } = useWindowNames(original)
  const [preview, setPreview] = useState<RegistrationWindowPreview>()
  const [error, fail] = useState('')
  const [unknown, lock] = useState(false)
  const [dirty, mark] = useState(false)
  const [busy, setBusy] = useState(false)
  const { dialog, confirmDiscard } = useUnsavedChanges(dirty && !unknown, busy)
  const running = useRef<AbortController | null>(null)
  const access = useDeskAccess(api, copyFrom, () => {
    running.current?.abort()
    done('來源場次或權限無法確認，已清除帶入資料。請核對排程後再操作。')
  })
  useLayoutEffect(() => () => running.current?.abort(), [])
  function update(patch: Partial<Schedule>) {
    setForm({ ...form, ...patch }); mark(true); fail('')
  }
  async function run(source?: WindowProps['events'][number]) {
    if (running.current || unknown) return
    const c = new AbortController()
    running.current = c
    setBusy(true); fail('')
    const signal = AbortSignal.any([c.signal, AbortSignal.timeout(30000)])
    try {
      if (source) {
        const program = await client.manageRegistrationProgram(source.eventId, { action: 'query', eventVersion: source.eventVersion }, signal)
        signal.throwIfAborted()
        if (program.eventVersion !== source.eventVersion || !registrationId(program.revision) || !program.draft) throw Error()
        update({ draft: program.draft, title: program.draft.settings.Layout?.find(row => row.Kind === 'heading')?.Text ?? '',
          opensAt: '', closesAt: '', endsAt: '', paused: program.draft.annual,
          testerIds: program.draft.annual ? form.testerIds : [] })
      } else if (!preview) {
        const result = await api.preview(form, signal)
        signal.throwIfAborted()
        const item = result.window
        if (!matches(form, item) || item.eventVersion !== form.eventVersion || item.draft.annual !== form.draft.annual ||
          (copyFrom && (result.liveCount !== 0 || item.eventId === copyFrom.eventId)) ||
          !same(form.managerIds, item.managerIds) || !same(form.testerIds, item.testerIds)) throw Error()
        setPreview(result)
      } else {
        const receipt = await api.save(form, signal)
        signal.throwIfAborted()
        if (!matches(form, receipt) || !registrationId(receipt.eventVersion) || receipt.eventVersion === form.eventVersion) throw Error()
        if (copyFrom && (receipt.liveCount !== 0 || receipt.eventVersion === copyFrom.eventVersion)) throw Error()
        done(copyFrom ? '已另建「' + receipt.title + '」，目前暫停收件。新場次編號 ' + receipt.eventId + '，版本 ' + receipt.eventVersion + '。'
          : '已套用「' + receipt.title + '」排程。')
      }
    } catch (reason) {
      if (c.signal.aborted) return
      if (!preview && !source && reason instanceof OperationsApiError && [400, 409, 422].includes(reason.status)) {
        fail('預覽失敗。請確認會員資格、表單與時間。若他人已更新排程，請返回重新載入。')
      } else if (reason instanceof OperationsApiError && [401, 403, 409, 410].includes(reason.status)) {
        lock(true); fail('權限或排程已變更，請返回排程重新核對。')
      } else if (preview) {
        lock(true); fail('無法確認套用結果，請返回排程核對，避免重複建立。')
      } else fail(source ? '找不到可匯入的表單草稿。' : '無法預覽，請核對設定及人員後再試。')
    } finally {
      running.current = null
      if (!c.signal.aborted) setBusy(false)
    }
  }
  const questions = form.draft.form?.Pages.flatMap(page => page.Questions) ?? []
  const issue = !questions.some(q => q.Kind === 'member') || questions.some(q => !['member', 'single', 'multi', 'dropdown'].includes(q.Kind))
    ? '請匯入含會員資料欄位的表單，其他題目限單選、複選或下拉選單。'
    : !form.title.trim() ? '請填寫活動名稱。'
    : !(Date.parse(form.opensAt) < Date.parse(form.closesAt) && Date.parse(form.closesAt) < Date.parse(form.endsAt))
      ? '請依序填寫開放、截止及活動結束時間。'
      : visibleAccounts(form).some(id => !names[id]) ? '請先核對所有帳號。無法辨識時請確認會員目錄權限。' : ''
  const current = preview?.window ?? form
  const pausedOnCreate = !editing && form.draft.annual
  function proceed() {
    if (!copyFrom) return run()
    if (busy || document.hidden) return
    setBusy(true)
    access.verify(() => run())
  }
  return <AdminEditorPageLayout className="registration-roster" title={preview ? '核對排程' : copyFrom ? '另建新場次' : editing ? '更改排程與人員' : '建立排程'}
    actions={<Button isDisabled={busy} onPress={() => confirmDiscard(() => done())}>返回排程</Button>}>
    {dialog}
    {error && <p role="alert">{error}</p>}
    {busy ? <p role="status">處理中…</p> : !unknown && <>
      {copyFrom && <p>沿用「{copyFrom.title}」的時間、提前報名名單與一般審核人員，使用最新年會範本。新場次不帶入原有報名，單場管理員須另行指派。原場次維持不變。</p>}
      {!initial && !preview && <AdminSectionCard title="報名表單" description="已帶入宣教年會設定。也可從活動總覽目前這一頁的草稿匯入表單，另設時間與人員。">
        <div className="toolbar-actions">
          <Button onPress={() => update({ ...preset(), testerIds: form.testerIds, managerIds: form.managerIds })}>載入年會預設</Button>
          {events.filter(e => !e.archived).map(e => <Button key={e.eventId} onPress={() => run(e)}>匯入 {eventTitle(e)}</Button>)}
        </div>
      </AdminSectionCard>}
      {preview ? <AdminSectionCard title={current.title + ' · ' + phaseLabel[preview.phase]}>
        <p>{windowTimes(current)}。</p>
        <p>活動結束 {lastSecond(current.endsAt)} · 正式 {preview.liveCount} 筆</p>
        <p>{current.paused ? '套用後暫停收件。' : '套用後依排程收件。'}已開啟表單的會員須重新載入。</p>
      </AdminSectionCard> : <AdminSectionCard title="報名時間（台灣）" description="截止時間與活動結束時間請填下一分鐘的起點。例如收件到 12/30 全天，請填 12/31 00:00。建立後，活動名稱、表單與結束時間無法更改。">
        <Field label="活動名稱" maxLength={120} value={form.title} isDisabled={editing} onChange={title => update({ title })} />
        <div className="operations-form-grid">
          {(Object.keys(times) as (keyof typeof times)[]).map(key => <label className="operations-field" key={key}>
            {times[key]}<input type="datetime-local" disabled={editing && key === 'endsAt'} value={wall(form[key])}
              onChange={e => update({ [key]: e.target.value && e.target.value + ':00+08:00' })} />
          </label>)}
        </div>
        {Number.isFinite(Date.parse(form.closesAt)) && <p>最後可報名時間 {lastSecond(form.closesAt)}（台灣時間）</p>}
        <label><input type="checkbox" disabled={pausedOnCreate || initial?.paused} checked={form.paused} onChange={e => update({ paused: e.target.checked })} /> 暫停收件{editing && initial.paused && '（請到名單頁恢復原排程）'}</label>
        {pausedOnCreate && <p>請在建場時確認提前報名名單。年會建立後先暫停收件。完成場次版本綁定後，請到名單頁選擇「恢復原排程」。</p>}
      </AdminSectionCard>}
      {current.draft.form?.ID === annual.form.ID && !!Date.parse(current.endsAt) &&
        <p>活動結束後保留 30 天，預計於台灣時間 {taipei(new Date(Date.parse(current.endsAt)+30*86400000).toISOString())} 清理。離線檔需自行刪除。</p>}
      {(['testerIds', 'managerIds'] as const).filter(key => key === 'managerIds' || form.draft.annual).map(key => <WindowPeople key={key} names={names} ids={current[key]}
        title={key === 'testerIds' ? '提前報名名單' : '一般審核人員'}
        description={key === 'testerIds' ? '限有效會員。恢復收件後，名單內的會員可在全面開放前正式報名。開放後沿用原單，不用重新報名。' : '保留既有一般審核範圍。完整名冊權限請由全域管理員到本場名單的「活動設定 · 管理員」指派。'}
        change={preview ? undefined : (ids, user) => { if (user) remember(user); update({ [key]: ids }) }} />)}
      <details open={!!preview}><summary>查看表單與活動內容</summary><ProgramDetails draft={current.draft} annualFlightId={current.draft.form?.ID === annual.form.ID ? annual.form.Pages[0].Questions[3].ID : undefined} /></details>
      {issue && <p role="status">{issue}</p>}
      <div className="toolbar-actions">
        {preview && <Button onPress={() => setPreview(undefined)}>返回修改</Button>}
        <Button variant="primary" isDisabled={!!issue} onPress={proceed}>
          {preview ? copyFrom ? '確認建立新場次' : '確認套用排程' : '預覽排程'}
        </Button>
      </div>
    </>}
  </AdminEditorPageLayout>
}

import { useStaffCopy } from '../../preferences/staff-copy'
import { Button } from '@hallelujahhomechurch/ui'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useLayoutEffect, useRef, useState } from 'react'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import type { Client, Scope } from './registration-finance'
import { registrationId } from './registration-receipts'
import { fields, formProblem, kinds, modules, page, settingsIssue, formats, charts, typeLabel, groupTypes, layouts, reference, type Command, type Draft, type Program } from './registration-program'
import { ProgramCopy } from './ProgramCopy'
import { ProgramModules } from './ProgramModules'
import { ProgramForm } from './ProgramForm'
import type { EditorMemory } from './RegistrationsPage'

type Props = { editor: EditorMemory; client: Client; scope: Scope; editable: boolean; back: () => void }
const audiences = ['未設定', '限會員', '開放訪客', '限已驗證訪客']

export function ProgramDetails({ draft, annualFlightId }: { draft: Draft; annualFlightId?: string }) {
  const tr = useStaffCopy()

  // Keep the original versioned form and its saved answers intact.
  function preview(text: string) {
    if (!draft.annual) return text
    switch (text) {
      case '待補件（申辦或換發中），可先報名，暫不訂票':
        return tr('待補件（申辦或換發中）')
      case '每位參加者都須提供護照資料。委託辦公室訂票者請在基本資料期限前補齊，海外及特殊狀況者請依護照補件期限完成。申辦或換發中可先報名，補齊並經同工核對後才能訂票。':
      case '自行購票者請自行確認旅行證件。委託辦公室訂票請帶入或填寫護照英文姓名、號碼及效期。申辦或換發中可先報名，補齊並經同工核對後才能訂票。':
        return tr('護照申辦或換發中，可先報名、購票，護照資料可後補。若場次規定照片必填，請在報名時提供。教會代訂請在基本資料期限前補齊，海外及特殊狀況請依護照補件期限辦理。')
      default:
        return text
    }
  }
  const s = draft.settings
  const questions = draft.form?.Pages.flatMap(p => p.Questions) ?? []
  function related(id?: string, option?: string) {
    if (!reference(id)) return ''
    const prompt = questions.find(q => q.ID === id)
    const selected = prompt?.Options?.find(o => o.ID === option)
    return ' · ' + (prompt?.Label ?? '找不到題目') + (reference(option) ? ' / ' + (selected?.Label ?? '找不到選項') : '')
  }
  return <AdminSectionCard title={draft.annual ? tr("年會設定") : tr("一般活動設定")}>
    <p>{draft.modules.map(id => modules[id]).join('、')}</p>
    {s.Rules && <p>{tr("{0} · 額滿{1} · 逾期{2}", tr(audiences[s.Rules.Audience]), s.Rules.ReviewFull ? tr("送審") : tr("截止"), s.Rules.ReviewLate ? tr("送審") : tr("截止"))}</p>}
    {s.Layout?.map(row => <p key={row.ID}>{tr(typeLabel(layouts, row.Kind))} · {preview(row.Text)}</p>)}
    {draft.form?.Pages.map(p => <section key={p.ID}>
      <h3>{p.Title}</h3>
      <ol>{p.Questions.map(q => <li key={q.ID}>
        {q.Label} · {tr(kinds[q.Kind])} {q.Required ? tr("必填") : tr("選填")} {q.Individual ? tr("逐人") : tr("整筆")}
        {q.Field && fields[q.Field as keyof typeof fields]}
        {annualFlightId && annualFlightId === q.ID
          ? <p>{tr("機票預設「教會協助」，也可選「海外」或「特殊狀況」。")}</p>
          : !!q.Options?.length && <p>{tr("選項為 {0}", q.Options.map(o => preview(o.Label)).join('、'))}</p>}
        {q.When?.map(c => {
          const parent = questions.find(item => item.ID === c.Parent)
          return <p key={c.Parent}>{tr("須符合「{0}」選擇「{1}」", parent?.Label, parent?.Options?.find(o => o.ID === c.Option)?.Label)}</p>
        })}
      </li>)}</ol>
    </section>)}
    {s.Fees?.map(row => <p key={row.ID}>{row.Label} · {row.Currency} {row.Amount ?? tr("待定")}{related(row.Question, row.Option)}</p>)}
    {s.Rooms?.map(row => <p key={row.ID}>{tr("{0} · {1} 床", row.Label, row.Beds)}</p>)}
    {s.Groups?.map(row => <p key={row.ID}>{tr(typeLabel(groupTypes, row.Kind))} · {row.Label}{related(row.Question)}</p>)}
    {s.Notices?.map(row => <p key={row.ID}>{tr("通知內容 {0} {1}", row.Body, reference(row.Group) && ' · ' + (s.Groups?.find(g => g.ID === row.Group)?.Label ?? '找不到分組'))}</p>)}
    {s.Exports?.map(row => <p key={row.ID}>{tr("匯出格式 {0}{1}", tr(typeLabel(formats, row.Kind)), row.Questions?.map(id => related(id)))}</p>)}
    {s.Charts?.map(row => <p key={row.ID}>{tr("統計 {0}{1} {2}", tr(typeLabel(charts, row.Kind)), related(row.Question), reference(row.Fee) && ' · ' + (s.Fees?.find(f => f.ID === row.Fee)?.Label ?? '找不到費項'))}</p>)}
  </AdminSectionCard>
}

export function ProgramDesk({ editor, client, scope, editable, back }: Props) {
  const tr = useStaffCopy()

  const [saved, load] = useState<Program>()
  const [draft, edit] = useState<Draft>()
  const [copy, copying] = useState(false)
  const [review, confirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [locked, lock] = useState(false)
  const [message, inform] = useState('')
  const { dialog, confirmDiscard } = useUnsavedChanges(!!draft || copy, busy)
  const work = useRef<AbortController | null>(null)
  const sending = useRef(false)
  const { event, version: eventVersion } = scope
  useLayoutEffect(() => {
    const c = new AbortController()
    work.current = c
    client.manageRegistrationProgram(event, { action: 'query', eventVersion }, c.signal).then(result => {
      if (result.eventVersion !== eventVersion || !!result.draft !== registrationId(result.revision) ||
          (!result.draft && result.reviewed)) throw Error()
      if (c.signal.aborted) return
      const pending = editor.current
      if (pending?.tab === '表單與年度複製' && pending.event === event && pending.version === eventVersion) {
        if (editable && pending.program === result.revision) {
          edit(pending.draft)
          inform("已還原未儲存的表單，請核對後儲存。")
        } else inform("設定版本已變更，未還原暫存的表單。")
      }
      load(result)
    }).catch(() => { if (!c.signal.aborted) { editor.current = undefined; fail("無法讀取設定，請返回重新確認權限。") } })
    return () => c.abort()
  }, [client, event, eventVersion, editable, editor])
  useLayoutEffect(() => {
    if (!saved) return
    editor.current = draft && !busy && !locked
      ? { tab: '表單與年度複製', event, version: eventVersion, program: saved.revision, draft }
      : undefined
  }, [editor, event, eventVersion, saved, draft, busy, locked])

  async function submit(command: Command) {
    const signal = work.current?.signal
    if (!signal || signal.aborted || sending.current || !editable || locked || command.action === 'query') return
    sending.current = true
    setBusy(true)
    fail('')
    try {
      const result = await client.manageRegistrationProgram(event, command, AbortSignal.any([signal, AbortSignal.timeout(30000)]))
      if (signal.aborted) return
      if (result.eventVersion !== eventVersion || !result.draft || !registrationId(result.revision) ||
          result.revision === saved?.revision || result.reviewed !== (command.action === 'review')) throw Error()
      if (command.action === 'copy' && (result.sourceEventId !== command.sourceEventId || result.sourceRevision !== command.sourceRevision ||
          result.draft.modules.length !== command.modules.length || command.modules.some(m => !result.draft?.modules.includes(m)))) throw Error()
      load(result)
      confirm(false)
      edit(undefined)
      copying(false)
      inform(command.action === 'review' ? tr("已核對此版本。活動仍未發布。") :
        command.action === 'save' ? tr("已儲存草稿。") : tr("已複製為草稿，請檢查舊日期與個資。"))
    } catch (reason) {
      if (signal.aborted) return
      if (reason instanceof OperationsApiError && [400, 409, 422].includes(reason.status))
        fail(tr("設定或來源版本有異動，請核對所需頁面及相依模組。若版本已變更，請返回重查。"))
      else {
        lock(true)
        fail(tr("無法確認操作結果或權限，請返回重新查詢，勿重複送出。"))
      }
    } finally { sending.current = false; setBusy(false) }
  }

  function start(annual: boolean) {
    inform('')
    edit({ annual, modules: ['form', 'rules'], form: { ID: crypto.randomUUID(), Pages: [page()] }, settings: { Rules: { Audience: 1 } } })
  }
  const rules = draft?.settings.Rules
  const problem = draft && formProblem(draft.form?.Pages ?? [])
  const issue = draft && (problem?.message || settingsIssue(draft.settings, draft.form?.Pages ?? []))
  return <AdminEditorPageLayout title={tr("表單與年度複製")} description={scope.title} className="registration-roster"
    actions={<Button variant="ghost" isDisabled={busy} onPress={() => confirmDiscard(back)}>{tr("返回活動總覽")}</Button>}>
    {dialog}
    {error && <p role="alert">{tr(error)}</p>}
    {message && <p role="status">{tr(message)}</p>}
    {draft && !busy && !locked && <p>{tr("未儲存的表單僅暫存於此分頁。重新整理或關閉前，請先儲存草稿。")}</p>}
    {locked ? null : busy ? <p role="status">{tr("正在核對版本…")}</p> : !saved ? !error && <p role="status">{tr("正在查詢…")}</p>
      : copy ? <ProgramCopy scope={scope} client={client} submit={submit} />
      : draft ? <>
        <AdminSectionCard title={draft.annual ? tr("年會 · 限會員") : tr("一般活動")}>
          <p>{tr("請用會員欄位引用受控資料，不要在自訂題索取證件或個資。顯示條件須全部符合。")}</p>
          {!rules && <Button variant="secondary" onPress={() => edit({ ...draft, modules: [...draft.modules, 'rules'],
            settings: { ...draft.settings, Rules: { Audience: 1 } } })}>{tr("加入報名規則")}</Button>}
          {rules && <div className="operations-form-grid">
            {!draft.annual && <label className="operations-field">{tr("報名對象")}<select value={rules.Audience} onChange={e => edit({ ...draft,
              settings: { ...draft.settings, Rules: { ...rules, Audience: Number(e.target.value) as 1 | 2 | 3 } } })}>
              {audiences.slice(1).map((a, i) => <option key={i} value={i + 1}>{tr(a)}</option>)}
            </select></label>}
            {(['ReviewFull', 'ReviewLate'] as const).map(k => <label key={k}><input type="checkbox" checked={!!rules[k]}
              onChange={e => edit({ ...draft, settings: { ...draft.settings, Rules: { ...rules, [k]: e.target.checked } } })} />
              {k === 'ReviewFull' ? tr("額滿後送審") : tr("截止後送審")}</label>)}
          </div>}
        </AdminSectionCard>
        <ProgramForm problem={problem} pages={draft.form?.Pages ?? []} edit={Pages => edit({ ...draft,
          modules: draft.modules.includes('form') ? draft.modules : [...draft.modules, 'form'],
          form: { ID: draft.form?.ID ?? crypto.randomUUID(), Pages },
        })} />
        <ProgramModules draft={draft} edit={edit} />
        {issue && <div className="toolbar-actions"><p role="status">{problem?.position} {tr(issue)}</p>
          {problem?.target && <Button variant="ghost" onPress={() => {
            const target = document.getElementById('program-form-problem')
            target?.focus()
            target?.scrollIntoView?.({block:'center'})
          }}>{tr("前往修正")}</Button>}
        </div>}
        <div className="toolbar-actions">
          <Button variant="secondary" onPress={() => confirmDiscard(() => { inform(''); edit(undefined) })}>{tr("取消編輯")}</Button>
          <Button isDisabled={!!issue} onPress={() => submit({ action: 'save', eventVersion, revision: saved.revision, draft })}>{tr("儲存草稿")}</Button>
        </div>
      </> : saved.draft ? <>
        {saved.sourceEventId && <p>{tr("複製來源 {0} · 來源版本 {1}", saved.sourceEventId, saved.sourceRevision)}</p>}
        <ProgramDetails draft={saved.draft} />
        {editable && <div className="toolbar-actions">
          {review ? <>
            <p>{tr("確認題目、顯示條件與各項設定正確，不含過期日期、舊名單或不當個資要求。")}</p>
            <Button variant="secondary" onPress={() => confirm(false)}>{tr("返回修改")}</Button>
            <Button onPress={() => submit({ action: 'review', eventVersion, revision: saved.revision! })}>{tr("確認核對此版本")}</Button>
          </> : <>
            <Button variant="secondary" onPress={() => { inform(''); edit(saved.draft) }}>{tr("編輯表單")}</Button>
            {!saved.reviewed && <Button onPress={() => confirm(true)}>{tr("核對設定")}</Button>}
          </>}
        </div>}
        {saved.reviewed && <p>{tr("此版本已核對。")}</p>}
      </> : !editable ? <p>{tr("此活動沒有表單設定。")}</p> :
      <AdminSectionCard title={tr("建立設定草稿")} description={tr("僅限未發布、未開放且沒有報名紀錄的活動。儲存後不能變更活動類型。")}>
        <div className="toolbar-actions">
          <Button onPress={() => start(true)}>{tr("建立年會表單")}</Button>
          <Button variant="secondary" onPress={() => start(false)}>{tr("建立一般活動表單")}</Button>
          <Button variant="secondary" onPress={() => copying(true)}>{tr("從其他活動複製")}</Button>
        </div>
      </AdminSectionCard>}
  </AdminEditorPageLayout>
}

import { useStaffCopy } from '../../preferences/staff-copy'
import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { useLayoutEffect, useRef, useState } from 'react'
import { AdminSectionCard } from '../../components/patterns'
import type { Client, Scope } from './registration-finance'
import { formIssue, modules, settingsIssue, type Command, type Module, type Program } from './registration-program'
import { registrationId } from './registration-receipts'
import { eventTitle } from './registration-time'

type Events = Awaited<ReturnType<Client['queryRegistrationEvents']>>
type Row = Events['rows'][number]
type Props = { client: Client; scope: Scope; submit: (command: Command) => void }
const size = 10
export function ProgramCopy({ client, scope, submit }: Props) {
  const tr = useStaffCopy()

  const [page, go] = useState(1)
  const [events, load] = useState<Events>()
  const [source, choose] = useState<{ event: Row; program: Program }>()
  const [chosen, select] = useState<Module[]>([])
  const [pages, pick] = useState<string[]>([])
  const [review, confirm] = useState(false)
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const work = useRef<AbortController | null>(null)
  useLayoutEffect(() => {
    const c = new AbortController()
    work.current = c
    load(undefined)
    client.queryRegistrationEvents({ page, pageSize: size }, c.signal).then(result => {
      if (result.maxRetentionDays !== 180 || !Array.isArray(result.rows)) throw Error()
      if (!c.signal.aborted) load(result)
    }).catch(() => { if (!c.signal.aborted) fail("無法核對來源活動。") })
    return () => c.abort()
  }, [client, page])
  async function query(event: Row) {
    const signal = work.current?.signal
    if (busy || !signal || signal.aborted) return
    setBusy(true)
    fail('')
    try {
      const program = await client.manageRegistrationProgram(event.eventId, { action: 'query', eventVersion: event.eventVersion }, signal)
      if (signal.aborted) return
      if (program.eventVersion !== event.eventVersion || !registrationId(program.revision) || !program.draft || !program.reviewed) throw Error()
      choose({ event, program })
      select([])
      pick([])
    } catch { if (!signal.aborted) fail(tr("請選擇已完成設定核對的來源活動。")) }
    finally { if (!signal.aborted) setBusy(false) }
  }
  const draft = source?.program.draft
  const copyForm = chosen.includes('form')
  const selectedPages = draft?.form?.Pages.filter(p => pages.includes(p.ID)) ?? []
  const s = draft?.settings
  const issue = (copyForm && (selectedPages.length ? formIssue(selectedPages) : '請至少勾選一頁表單。')) ||
    settingsIssue({
      Fees: chosen.includes('fees') ? s?.Fees : undefined,
      Groups: chosen.includes('groups') ? s?.Groups : undefined,
      Notices: chosen.includes('notices') ? s?.Notices : undefined,
      Exports: chosen.includes('exports') ? s?.Exports : undefined,
      Charts: chosen.includes('dashboard') ? s?.Charts : undefined,
    }, copyForm ? selectedPages : [])
  if (!source || !draft) return <AdminSectionCard title={tr("選擇已核對的來源")}>
    {error && <p role="alert">{tr(error)}</p>}
    {events?.rows.filter(event => !event.archived && event.eventId !== scope.event).map(event =>
      <p key={event.eventId}>{eventTitle(event,tr)} <Button variant="secondary" isDisabled={busy} onPress={() => query(event)}>{tr("選取來源")}</Button></p>)}
    {events && !events.rows.some(row => !row.archived && row.eventId !== scope.event) && <p>{tr("本頁沒有其他可選活動。")}</p>}
    {!busy && events && events.total > size && <PaginationBar page={page} totalPages={Math.ceil(events.total / size)}
      labels={{ previous: tr("上一頁"), next: tr("下一頁") }} onPageChange={go} countLabel={events.total + ' ' + tr("場")} />}
  </AdminSectionCard>

  return <AdminSectionCard title={tr("來源") + ' ' + eventTitle(source.event,tr)}
    description={tr("僅複製勾選的設定。報名資料、收款、收件名單及發布狀態不會一併複製。")}>
    {review ? <>
      <p>{tr("複製到 {0}，建立{1}設定草稿。", scope.title, draft.annual ? tr("年會") : tr("一般活動"))}</p>
      <ul>{chosen.map(id => <li key={id}>{tr(modules[id])}</li>)}</ul>
      {copyForm && <p>{tr("選取頁面為 {0}", selectedPages.map(p => p.Title).join('、'))}</p>}
      <p>{tr("複製後請逐一核對舊日期、文案與個資。")}</p>
      <div className="toolbar-actions">
        <Button variant="secondary" onPress={() => confirm(false)}>{tr("返回修改")}</Button>
        <Button onPress={() => submit({ action: 'copy', eventVersion: scope.version, sourceEventId: source.event.eventId,
          sourceEventVersion: source.event.eventVersion, sourceRevision: source.program.revision!, modules: chosen,
          ...(copyForm && { pages: selectedPages.map(p => p.ID) }) })}>{tr("確認複製")}</Button>
      </div>
    </> : <>
      <div className="operations-form-grid">
        {draft.modules.map(id => <label key={id}><input type="checkbox" checked={chosen.includes(id)}
          onChange={e => select(e.target.checked ? [...chosen, id] : chosen.filter(m => m !== id))} />{tr(modules[id])}</label>)}
      </div>
      {copyForm && <fieldset className="operations-form-grid"><legend>{tr("選擇頁面，含顯示條件所需的前頁")}</legend>
        {draft.form?.Pages.map(p => <label key={p.ID}><input type="checkbox" checked={pages.includes(p.ID)}
          onChange={e => pick(e.target.checked ? [...pages, p.ID] : pages.filter(id => id !== p.ID))} />{p.Title}</label>)}
      </fieldset>}
      {issue && <p role="status">{tr(issue)}</p>}
      <div className="toolbar-actions">
        <Button variant="secondary" onPress={() => choose(undefined)}>{tr("改選來源")}</Button>
        <Button isDisabled={!chosen.length || !!issue} onPress={() => confirm(true)}>{tr("核對複製範圍")}</Button>
      </div>
    </>}
  </AdminSectionCard>
}

import { useStaffCopy } from '../../preferences/staff-copy'
import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { useLayoutEffect, useRef, useState } from 'react'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import type { Client, Scope } from './registration-finance'
import { registrationId } from './registration-receipts'

type Props = { pilot?: boolean; client: Client; scope: Scope; existing: string[]; back: () => void }
type Input = Parameters<Client['createRegistrationGroups']>[1]
type Page = Awaited<ReturnType<Client['queryRegistrationRoster']>>
const kinds = { group: '活動小組', room: '住宿', shuttle_out: '去程接駁', shuttle_back: '回程接駁', flight_out: '去程航班', flight_back: '回程航班' }
const newGroup = () => ({ name: '', details: '', capacity: '' })
const size = 20

export function GroupSetup({ pilot, client, scope, existing, back }: Props) {
  const tr = useStaffCopy()

  const [kind, choose] = useState<keyof typeof kinds>('group')
  const [date, setDate] = useState('')
  const [name, rename] = useState('')
  const [groups, edit] = useState([newGroup()])
  const [selected, select] = useState(new Map<string, string>())
  const [page, go] = useState(1)
  const [data, load] = useState<Pick<Page, 'total' | 'rows'>>()
  const flight = kind.startsWith('flight_')
  const [review, prepare] = useState<Input>()
  const [state, setState] = useState<'edit' | 'failed' | 'saving' | 'done' | 'unknown'>('edit')
  const busy = useRef(false)
  const { event, version: eventVersion } = scope
  const lifetime = useRef<AbortController | null>(null)
  useLayoutEffect(() => {
    const request = new AbortController()
    lifetime.current = request
    load(undefined)
    const query = flight && pilot
      ? client.manageRegistrationTravel(event, { eventVersion, action: 'list' }, request.signal).then(result => {
        const rows = result.enabled ? result.rows.filter(row => row.ticket === 'group' && row.pending === undefined)
          .map(row => ({ id: row.personId, label: row.label })) : []
        return { total: rows.length, rows: rows.slice((page - 1) * size, page * size) }
      })
      : client.queryRegistrationRoster(event, {
      eventVersion, contextVersion: crypto.randomUUID(), status: 'all', search: '', page, pageSize: size,
    }, request.signal)
    query.then(result => {
      if (!Number.isSafeInteger(result.total) || result.total < 0 ||
          result.rows.length !== Math.min(size, Math.max(0, result.total - (page - 1) * size)) ||
          result.rows.some(row => !registrationId(row.id) || !row.label.trim())) throw Error()
      if (!request.signal.aborted) load(result)
    }).catch(() => { if (!request.signal.aborted) setState('failed') })
    return () => request.abort()
  }, [client, event, eventVersion, page, flight, pilot])

  const key = kind === 'room' ? 'room:' + date : kind
  const category = kind === 'group' ? name.trim() : kinds[kind]
  const duplicate = existing.includes(key)
  const valid = category && !duplicate && (kind !== 'room' || /^\d{4}-\d\d-\d\d$/.test(date)) &&
    new Set(groups.map(g => g.name.trim())).size === groups.length &&
    groups.every(g => g.name.trim() && /^[1-9]\d*$/.test(g.capacity) && Number(g.capacity) <= 2147483647) &&
    data && selected.size > 0 && selected.size <= 200

  async function submit() {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || !review || busy.current) return
    busy.current = true
    setState('saving')
    try {
      const receipt = await client.createRegistrationGroups(event, review, AbortSignal.any([signal, AbortSignal.timeout(30000)]))
      if (!registrationId(receipt?.plan)) throw Error()
      if (!signal.aborted) setState('done')
    } catch { if (!signal.aborted) setState('unknown') }
  }
  return <AdminEditorPageLayout title={tr("新增安排")} description={scope.title} className="registration-roster"
    actions={<Button variant="ghost" isDisabled={state === 'saving'} onPress={back}>{tr("返回活動總覽")}</Button>}>
    {state === 'failed' ? <p role="alert">{tr("名冊無法核對，請返回重新查詢。")}</p>
      : state === 'unknown' ? <p role="alert">{tr("無法確認結果，請返回重新查詢安排，勿重複新增。")}</p>
      : state === 'saving' ? <p role="status">{tr("正在建立安排…")}</p>
      : state === 'done' ? <p role="status">{tr("已建立安排。請至分房與分組安排成員，確認後再公布。")}</p>
      : review ? <AdminSectionCard title={tr("核對") + category + ' ' + (kind === 'room' ? date : '')}>
        <ul>{review.groups.map(g => <li key={g.name}>{tr("{0} · 名額 {1} · {2}", g.name, g.capacity, g.details)}</li>)}</ul>
        <p>{tr("參加者 {0} 人", selected.size)}</p>
        <ul>{Array.from(selected, ([id, label]) => <li key={id}>{label}</li>)}</ul>
        <div className="toolbar-actions">
          <Button variant="secondary" onPress={() => prepare(undefined)}>{tr("返回修改")}</Button>
          <Button onPress={submit}>{tr("確認建立安排")}</Button>
        </div>
      </AdminSectionCard> : <>
        <AdminSectionCard title={tr("安排項目")}>
          <label className="operations-field">{tr("類型")}<select value={kind} onChange={e => { choose(e.target.value as keyof typeof kinds); go(1); select(new Map()) }}>
            {Object.entries(kinds).filter(([key]) => pilot || !key.startsWith('flight_')).map(([id, label]) => <option key={id} value={id}>{tr(label)}</option>)}
          </select></label>
          {kind === 'group' && <label className="operations-field">{tr("類別名稱")}<input value={name} maxLength={40} onChange={e => rename(e.target.value)} /></label>}
          {kind === 'room' && <label className="operations-field">{tr("住宿日期")}<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>}
          {flight && <p>{tr("僅列已核准團體票、沒有待審變更的人員。請先至交通審核確認。")}</p>}
          {duplicate && <p role="alert">{tr("這項安排已存在，請返回查看。")}</p>}
        </AdminSectionCard>
        <AdminSectionCard title={tr("各組名額")} description={tr("每組名稱需不同，名額請填正整數。最多 20 組。")}>
          {groups.map((group, i) => {
            function update(changes: Partial<typeof group>) {
              edit(groups.map(g => g === group ? { ...group, ...changes } : g))
            }
            return <div className="operations-form-grid" key={i}>
              <label className="operations-field">{tr("第")} {i + 1} {tr("組名稱")}<input value={group.name} maxLength={40} onChange={e => update({ name: e.target.value })} /></label>
              <label className="operations-field">{tr("第")} {i + 1} {tr("組名額")}<input inputMode="numeric" value={group.capacity} onChange={e => update({ capacity: e.target.value })} /></label>
              <label className="operations-field">{tr("第")} {i + 1} {tr("組說明")}<input value={group.details} maxLength={120} onChange={e => update({ details: e.target.value })} /></label>
              {groups.length > 1 && <Button variant="ghost" onPress={() => edit(groups.filter(g => g !== group))}>{tr("移除第 {0} 組", i + 1)}</Button>}
            </div>
          })}
          <Button variant="secondary" isDisabled={groups.length >= 20} onPress={() => edit([...groups, newGroup()])}>{tr("再加一組")}</Button>
        </AdminSectionCard>
        <AdminSectionCard title={tr("已選") + ' ' + selected.size + ' ' + tr("人")} description={tr("依報名識別碼勾選參加者，最多 200 人。")}>
          {!data ? <p role="status">{tr("正在查詢名冊…")}</p> : !data.total ? <p>{tr("目前沒有參加者。")}</p> : <>
            <div className="operations-form-grid">{data.rows.map(({ id, label }) => <label key={id}>
              <input type="checkbox" checked={selected.has(id)} disabled={selected.size >= 200 && !selected.has(id)}
                onChange={e => {
                  const next = new Map(selected)
                  if (e.target.checked) next.set(id, label)
                  else next.delete(id)
                  select(next)
                }} />{label}
            </label>)}</div>
            {data.total > size && <PaginationBar page={page} totalPages={Math.ceil(data.total / size)}
              labels={{ previous: tr("上一頁"), next: tr("下一頁") }} onPageChange={go} countLabel={data.total + ' ' + tr("人")} />}
          </>}
        </AdminSectionCard>
        <Button isDisabled={!valid} onPress={() => prepare({
          eventVersion, scope: kind === 'group' ? 'group:' + crypto.randomUUID() : key, name: category,
          groups: groups.map(g => ({ name: g.name.trim(), details: g.details.trim(), capacity: Number(g.capacity) })),
          participants: Array.from(selected.keys()),
        })}>{tr("核對安排")}</Button>
      </>}
  </AdminEditorPageLayout>
}

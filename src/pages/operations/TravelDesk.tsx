import { useStaffCopy } from '../../preferences/staff-copy'
import { Button } from '@hallelujahhomechurch/ui'
import { useLayoutEffect, useRef, useState } from 'react'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import type { Client, Scope } from './registration-finance'
import { registrationId } from './registration-receipts'

type Page = Awaited<ReturnType<Client['manageRegistrationTravel']>>
type Row = Page['rows'][number]
type Choice = { action: 'enable' } | { action: 'approve' | 'reject'; row: Row }
const actions = { enable: '啟用試辦交通', approve: '核准', reject: '駁回' }
const tickets = { self: '自行購票', group: '團體機票' }

function validate(page: Page) {
  if (typeof page.enabled !== 'boolean' || !Array.isArray(page.rows) || (!page.enabled && page.rows.length) ||
      new Set(page.rows.map(row => row.personId)).size !== page.rows.length ||
      page.rows.some(row => !registrationId(row.personId) || !registrationId(row.revision) || !row.label.trim() ||
        (row.ticket !== undefined && !Object.hasOwn(tickets, row.ticket)) ||
        (row.pending !== undefined && !Object.hasOwn(tickets, row.pending)))) throw Error()
  return page
}

export function TravelDesk({ scope, client, back }: { scope: Scope; client: Client; back: () => void }) {
  const tr = useStaffCopy()

  const [data, setData] = useState<Page>()
  const [choice, choose] = useState<Choice>()
  const [message, setMessage] = useState('')
  const [failed, fail] = useState(false)
  const [saving, save] = useState(false)
  const busy = useRef(false)
  const lifetime = useRef<AbortController | null>(null)
  const { event, version: eventVersion } = scope
  useLayoutEffect(() => {
    const request = new AbortController()
    lifetime.current = request
    client.manageRegistrationTravel(event, { action: 'list', eventVersion }, request.signal)
      .then(validate).then(page => { if (!request.signal.aborted) setData(page) })
      .catch(() => { if (!request.signal.aborted) fail(true) })
    return () => request.abort()
  }, [client, event, eventVersion])

  async function submit() {
    const signal = lifetime.current?.signal
    if (!choice || !signal || signal.aborted || busy.current) return
    const { action } = choice
    const row = 'row' in choice ? choice.row : undefined
    if (row && (!row.pending || row.canReview !== true)) return
    busy.current = true
    save(true)
    try {
      const result = validate(await client.manageRegistrationTravel(event, {
        eventVersion, action, ...(row && { personId: row.personId, revision: row.revision }),
      }, AbortSignal.any([signal, AbortSignal.timeout(30000)])))
      if (signal.aborted) return
      const current = result.rows.find(person => person.personId === row?.personId)
      const expected = action === 'approve' ? row?.pending : row?.ticket
      if (!result.enabled || (row && (current?.revision === row.revision || current?.pending || current?.ticket !== expected))) throw Error()
      setData(result)
      setMessage(tr("已") + actions[action] + '。')
      choose(undefined)
    } catch { if (!signal.aborted) fail(true) }
    finally { busy.current = false; save(false) }
  }
  return <AdminEditorPageLayout className="registration-roster" title={tr("交通審核")} description={scope.title + tr("。變更機票前，請先在分房與分組解除草稿及已公布的航班座位。")}
    actions={<Button variant="ghost" isDisabled={saving} onPress={back}>{tr("返回活動總覽")}</Button>}>
    {failed ? <p role="alert">{tr("無法確認目前狀態。請返回重新查詢，勿重複送出。")}</p>
      : !data ? <p role="status">{tr("正在查詢…")}</p>
      : choice ? <AdminSectionCard title={tr("確認") + actions[choice.action]}>
        {'row' in choice && choice.row.pending
          ? <p>{tr("{0} 申請改為{1}。核准後將以新選擇安排航班。", choice.row.label, tr(tickets[choice.row.pending]))}</p>
          : <p>{tr("開放本活動的會員提出購票選擇，這項操作不會開放報名或代為購票。")}</p>}
        <div className="toolbar-actions">
          <Button variant="secondary" isDisabled={saving} onPress={() => choose(undefined)}>{tr("取消")}</Button>
          <Button isDisabled={saving} onPress={submit}>{tr("確認{0}", tr(actions[choice.action]))}</Button>
        </div>
      </AdminSectionCard> : <>
        {message && <p role="status">{tr(message)}</p>}
        {!data.enabled ? <Button onPress={() => choose({ action: 'enable' })}>{tr("啟用試辦交通")}</Button>
          : !data.rows.length ? <p>{tr("目前沒有購票選擇。")}</p>
          : data.rows.map(row => <AdminSectionCard key={row.personId} title={row.label}>
            <p>{tr("目前{0}{1}", row.ticket ? tr(tickets[row.ticket]) : tr("尚未核准"), row.pending && tr("· 待審") + tr(tickets[row.pending]))}</p>
            {row.pending && (row.canReview === true ? <div className="toolbar-actions">
              <Button onPress={() => choose({ action: 'approve', row })}>{tr("核准")}</Button>
              <Button variant="secondary" onPress={() => choose({ action: 'reject', row })}>{tr("駁回")}</Button>
            </div> : <p>{tr("請由其他同工審核。")}</p>)}
          </AdminSectionCard>)}
      </>}
  </AdminEditorPageLayout>
}

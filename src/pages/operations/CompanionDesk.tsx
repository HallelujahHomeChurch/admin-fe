import { useStaffCopy } from '../../preferences/staff-copy'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { Button } from '@hallelujahhomechurch/ui'
import { useLayoutEffect, useRef, useState } from 'react'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import type { Client, Scope } from './registration-finance'
import { registrationId } from './registration-receipts'

type Page = Awaited<ReturnType<Client['manageRegistrationCompanions']>>
type Group = { labels: string[]; pairs: string[] }

// Keep only the public-to-staff projection in React state. Ignore one-way,
// self and cross-group preferences even if a stale producer includes them.
function companionGroups(page: Page) {
  if (!registrationId(page.policyRevision) || typeof page.enabled !== 'boolean' || !Array.isArray(page.rows)) throw Error()
  const people = new Map(page.rows.map(row => [row.personId, row]))
  if (people.size !== page.rows.length) throw Error()
  const groups = new Map<string, Group>()
  const paired = new Set<string>()
  for (const { personId, groupId, label, roommateId } of page.rows) {
    if (!registrationId(personId) || !registrationId(groupId) || !label.trim()) throw Error()
    const group: Group = groups.get(groupId) ?? { labels: [], pairs: [] }
    groups.set(groupId, group)
    group.labels.push(label)
    if (!page.enabled || !roommateId || roommateId === personId || paired.has(personId)) continue
    const other = people.get(roommateId)
    if (other?.groupId === groupId && other.roommateId === personId) {
      group.pairs.push(label + '、' + other.label)
      paired.add(roommateId)
    }
  }
  return { enabled: page.enabled, policyRevision: page.policyRevision, groups }
}

export function CompanionDesk({ scope, client, back }: { scope: Scope; client: Client; back: () => void }) {
  const tr = useStaffCopy()

  const [data, show] = useState<ReturnType<typeof companionGroups>>()
  const [confirming, confirm] = useState(false)
  const [saving, save] = useState(false)
  const [conflict, setConflict] = useState<string>()
  const [retired, retire] = useState<string>()
  const [failed, fail] = useState(false)
  const busy = useRef(false)
  const lifetime = useRef<AbortController | null>(null)
  const { event, version: eventVersion } = scope
  useLayoutEffect(() => {
    const request = new AbortController()
    lifetime.current = request
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30000)])
    client.manageRegistrationCompanions(event, { eventVersion, action: 'list' }, signal)
      .then(companionGroups).then(result => {
        signal.throwIfAborted()
        if (result.policyRevision === retired) throw Error()
        show(result)
      })
      .catch(() => { if (!request.signal.aborted) fail(true) })
    return () => request.abort()
  }, [client, event, eventVersion, retired])

  const verb = data?.enabled ? '停用' : '啟用'
  async function submit() {
    const request = lifetime.current
    if (!data || !confirming || busy.current || !request || request.signal.aborted) return
    busy.current = true
    save(true)
    try {
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30000)])
      const result = companionGroups(await client.manageRegistrationCompanions(event,
        { eventVersion, policyRevision: data.policyRevision, action: data.enabled ? 'disable' : 'enable' }, signal))
      signal.throwIfAborted()
      if (result.enabled === data.enabled || result.policyRevision === data.policyRevision) throw Error()
      show(result)
      confirm(false)
    } catch (error) {
      if (request.signal.aborted) return
      show(undefined)
      confirm(false)
      if (error instanceof OperationsApiError && error.status === 409) setConflict(data.policyRevision)
      else fail(true)
    } finally { busy.current = false; save(false) }
  }

  return <AdminEditorPageLayout title={tr("同行與室友")} description={scope.title} className="registration-roster"
    actions={<Button variant="ghost" isDisabled={saving} onPress={back}>{tr("返回活動總覽")}</Button>}>
    {failed ? <p role="alert">{tr("無法確認目前狀態，請返回活動總覽重新查詢，勿重複送出。")}</p>
      : conflict ? <AdminSectionCard title={tr("請重新核對")}>
        <p role="alert">{tr("活動或室友互選設定已變更。請重新查詢同行清單並核對。若無法讀取，請返回活動總覽重查。")}</p>
        <Button onPress={() => { retire(conflict); setConflict(undefined) }}>{tr("重新查詢同行清單")}</Button>
      </AdminSectionCard> : !data ? <p role="status">{tr("正在查詢同行組別…")}</p>
      : confirming ? <AdminSectionCard title={tr("確認") + verb + tr("室友互選")} tone={data.enabled ? 'danger' : 'default'}>
        <p>{data.enabled ? tr("停用會清除所有人的室友選擇，包含尚未互選的意願。重新啟用後須重新選擇。同行組別和邀請功能會保留。") : tr("啟用後，同組的同行者可互選室友。互選僅供同工分房參考，系統不會自動分房。")}</p>
        <div className="toolbar-actions">
          <Button variant="secondary" isDisabled={saving} onPress={() => confirm(false)}>{tr("取消")}</Button>
          <Button variant={data.enabled ? 'danger' : 'primary'} isDisabled={saving} onPress={submit}>{tr("確認{0}", tr(verb))}</Button>
        </div>
      </AdminSectionCard> : <>
        <AdminSectionCard title={data.enabled ? tr("已啟用室友互選") : tr("尚未啟用室友互選")}
          description={data.enabled ? tr("只顯示同組雙方互選的室友。請至「分房與分組」安排房間。") : tr("同行者仍可互相邀請加入同一組。")}>
          <Button variant="secondary" onPress={() => confirm(true)}>{tr("{0}室友互選", tr(verb))}</Button>
        </AdminSectionCard>
        {!data.groups.size && <p>{tr("目前沒有同行組別。")}</p>}
        {Array.from(data.groups, ([id, group], index) =>
          <AdminSectionCard key={id} title={tr("同行第") + ' ' + (index + 1) + ' ' + tr("組 ·") + ' ' + group.labels.length + ' ' + tr("人")}>
            <p>{group.labels.join('、')}</p>
            {group.pairs.map((pair, i) => <p key={i}>{tr("{0}已互選室友", pair)}</p>)}
          </AdminSectionCard>)}
      </>}
  </AdminEditorPageLayout>
}

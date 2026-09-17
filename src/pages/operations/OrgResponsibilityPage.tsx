import { AlertDialog, Button, DataTableFrame, StatusBadge } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-context'
import { AdminUserPicker } from '../../components/AdminUserPicker'
import { hasPermission } from '../../lib/access-control'
import type { ChurchUnit, OrgRoleAssignment, OrgRoleAssignmentInput } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const roles = ['meeting_manager', 'resource_manager', 'reservation_approver', 'pastor', 'family_leader', 'small_group_leader'] as const
const copy = {
  'zh-Hant': { title: '組織責任', add: '指派責任', save: '儲存責任', cancel: '取消', person: '人員', selectPerson: '選擇人員', unit: '組織單位', role: '責任', from: '生效日', to: '到期日（選填）', scope: '權限套用於所選單位及其下層單位；實際範圍由伺服器判定。', confirm: '確認指派組織責任？', revokeConfirm: '確認撤銷組織責任？', recorded: '變更已儲存並記錄於稽核紀錄。', revoke: '撤銷', status: '狀態' },
  'zh-Hans': { title: '组织责任', add: '指派责任', save: '保存责任', cancel: '取消', person: '人员', selectPerson: '选择人员', unit: '组织单位', role: '责任', from: '生效日', to: '到期日（选填）', scope: '权限适用于所选单位及其下层单位；实际范围由服务器判定。', confirm: '确认指派组织责任？', revokeConfirm: '确认撤销组织责任？', recorded: '变更已保存并记录于审核记录。', revoke: '撤销', status: '状态' },
  en: { title: 'Organization responsibilities', add: 'Assign responsibility', save: 'Save responsibility', cancel: 'Cancel', person: 'Person', selectPerson: 'Select person', unit: 'Organization unit', role: 'Responsibility', from: 'Effective date', to: 'Expiry date (optional)', scope: 'Access applies to the selected unit and its descendants; the server resolves the authoritative scope.', confirm: 'Assign this organization responsibility?', revokeConfirm: 'Revoke this organization responsibility?', recorded: 'The change was saved and recorded in the audit log.', revoke: 'Revoke', status: 'Status' },
  ja: { title: '組織の責任', add: '責任を割り当てる', save: '責任を保存', cancel: 'キャンセル', person: '担当者', selectPerson: '担当者を選択', unit: '組織単位', role: '責任', from: '開始日', to: '終了日（任意）', scope: 'アクセスは選択した単位と配下に適用され、実際の範囲はサーバーが判定します。', confirm: 'この組織責任を割り当てますか？', revokeConfirm: 'この組織責任を取り消しますか？', recorded: '変更は保存され、監査ログに記録されました。', revoke: '取り消す', status: '状態' },
  ko: { title: '조직 책임', add: '책임 할당', save: '책임 저장', cancel: '취소', person: '담당자', selectPerson: '담당자 선택', unit: '조직 단위', role: '책임', from: '시작일', to: '종료일(선택)', scope: '접근은 선택한 단위와 하위 단위에 적용되며 실제 범위는 서버가 결정합니다.', confirm: '이 조직 책임을 할당할까요?', revokeConfirm: '이 조직 책임을 철회할까요?', recorded: '변경 사항이 저장되고 감사 로그에 기록되었습니다.', revoke: '철회', status: '상태' },
} as const

export function OrgResponsibilityPage() {
  const { operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const [assignments, setAssignments] = useState<OrgRoleAssignment[]>([])
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [creating, setCreating] = useState(false)
  const [result, setResult] = useState('')
  const [draft, setDraft] = useState({ userId: '', orgUnitId: '', role: 'meeting_manager' as OrgRoleAssignmentInput['role'], validFrom: new Date().toISOString().slice(0, 10), validTo: '' })
  const canManage = hasPermission(profile, 'memberships:manage')
  const load = useCallback(() => Promise.all([operationsApi.listOrgRoleAssignments(), operationsApi.listChurchUnits()]).then(([nextAssignments, nextUnits]) => { setAssignments(nextAssignments); setUnits(nextUnits) }), [operationsApi])
  useEffect(() => { void load() }, [load])

  async function submit() {
    if (!canManage || !draft.userId || !draft.orgUnitId || !draft.validFrom) return
    await operationsApi.createOrgRoleAssignment({ ...draft, validFrom: `${draft.validFrom}T00:00:00.000Z`, ...(draft.validTo ? { validTo: `${draft.validTo}T23:59:59.999Z` } : {}) }, crypto.randomUUID())
    setCreating(false); await load(); setResult(labels.recorded)
  }
  async function revoke(item: OrgRoleAssignment) { await operationsApi.revokeOrgRoleAssignment(item.id, item.version); await load(); setResult(labels.recorded) }
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]))

  return <section className="page-stack cms-list-page"><div className="list-toolbar"><h1>{labels.title}</h1>{canManage ? <Button onPress={() => setCreating(true)}>{labels.add}</Button> : null}</div>
    {creating ? <form className="operations-form-grid" onSubmit={(event) => event.preventDefault()}><AdminUserPicker label={labels.person} placeholder={labels.selectPerson} value={draft.userId} onChange={(userId) => setDraft({ ...draft, userId })} /><label>{labels.unit}<select aria-label={labels.unit} value={draft.orgUnitId} onChange={(event) => setDraft({ ...draft, orgUnitId: event.target.value })}><option value="" />{units.filter((unit) => unit.status === 'active').map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label><label>{labels.role}<select aria-label={labels.role} value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value as OrgRoleAssignmentInput['role'] })}><optgroup label="Operations">{roles.slice(0, 3).map((role) => <option key={role} value={role}>{role.replaceAll('_', ' ')}</option>)}</optgroup><optgroup label="Pastoral">{roles.slice(3).map((role) => <option key={role} value={role}>{role.replaceAll('_', ' ')}</option>)}</optgroup></select></label><label>{labels.from}<input aria-label={labels.from} type="date" value={draft.validFrom} onChange={(event) => setDraft({ ...draft, validFrom: event.target.value })} /></label><label>{labels.to}<input aria-label={labels.to} type="date" value={draft.validTo} onChange={(event) => setDraft({ ...draft, validTo: event.target.value })} /></label><p>{labels.scope}</p><div><Button type="button" variant="secondary" onPress={() => setCreating(false)}>{labels.cancel}</Button> <AlertDialog trigger={<Button type="button" isDisabled={!draft.userId || !draft.orgUnitId || !draft.validFrom}>{labels.save}</Button>} title={labels.confirm} description={`${draft.userId} · ${unitNames.get(draft.orgUnitId) ?? draft.orgUnitId} · ${draft.role.replaceAll('_', ' ')} · ${draft.validFrom}${draft.validTo ? ` – ${draft.validTo}` : ''}. ${labels.scope}`} confirmLabel={labels.save} cancelLabel={labels.cancel} onConfirm={submit} /></div></form> : null}
    {result ? <p role="status">{result}</p> : null}
    <DataTableFrame><table className="data-table"><thead><tr><th>{labels.person}</th><th>{labels.unit}</th><th>{labels.role}</th><th>{labels.from}</th><th>{labels.to}</th><th>{labels.status}</th><th /></tr></thead><tbody>{assignments.map((item) => <tr key={item.id}><td>{item.userId}</td><td>{unitNames.get(item.orgUnitId) ?? item.orgUnitId}</td><td>{item.role.replaceAll('_', ' ')}</td><td>{new Date(item.validFrom).toLocaleDateString(locale)}</td><td>{item.validTo ? new Date(item.validTo).toLocaleDateString(locale) : '—'}</td><td><StatusBadge tone={item.status === 'active' ? 'success' : 'neutral'}>{item.status}</StatusBadge></td><td>{canManage && item.status === 'active' ? <AlertDialog trigger={<Button size="sm" variant="danger">{labels.revoke}</Button>} title={labels.revokeConfirm} description={labels.scope} confirmLabel={labels.revoke} cancelLabel={labels.cancel} confirmVariant="danger" onConfirm={() => revoke(item)} /> : null}</td></tr>)}</tbody></table></DataTableFrame>
  </section>
}

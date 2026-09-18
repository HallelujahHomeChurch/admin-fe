import { AlertDialog, Button, DataTableFrame, StatusBadge } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { AdminUserPicker } from '../../components/AdminUserPicker'
import { hasPermission } from '../../lib/access-control'
import type { ChurchUnit, Membership } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const copy = {
  'zh-Hant': { title: '會員管理', add: '新增會員歸屬', save: '儲存會員歸屬', cancel: '取消', person: '會員', select: '選擇會員', unit: '家園／組織單位', primary: '主要歸屬', from: '生效日', to: '到期日（選填）', status: '狀態', confirm: '確認新增會員歸屬？', recorded: '變更已儲存並記錄於稽核紀錄。' },
  'zh-Hans': { title: '会员管理', add: '新增会员归属', save: '保存会员归属', cancel: '取消', person: '会员', select: '选择会员', unit: '家园／组织单位', primary: '主要归属', from: '生效日', to: '到期日（选填）', status: '状态', confirm: '确认新增会员归属？', recorded: '变更已保存并记录于审核记录。' },
  en: { title: 'Memberships', add: 'Add membership', save: 'Save membership', cancel: 'Cancel', person: 'Member', select: 'Select member', unit: 'Home / organization unit', primary: 'Primary membership', from: 'Effective date', to: 'Expiry date (optional)', status: 'Status', confirm: 'Add this membership?', recorded: 'The change was saved and recorded in the audit log.' },
  ja: { title: '会員管理', add: '会員所属を追加', save: '会員所属を保存', cancel: 'キャンセル', person: '会員', select: '会員を選択', unit: 'ホーム／組織単位', primary: '主所属', from: '開始日', to: '終了日（任意）', status: '状態', confirm: 'この会員所属を追加しますか？', recorded: '変更は保存され、監査ログに記録されました。' },
  ko: { title: '회원 관리', add: '회원 소속 추가', save: '회원 소속 저장', cancel: '취소', person: '회원', select: '회원 선택', unit: '가정／조직 단위', primary: '주 소속', from: '시작일', to: '종료일(선택)', status: '상태', confirm: '이 회원 소속을 추가할까요?', recorded: '변경 사항이 저장되고 감사 로그에 기록되었습니다.' },
} as const

export function MembershipListPage() {
  const { api, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const [memberships, setMemberships] = useState<Membership[]>([])
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [users, setUsers] = useState<Record<string, string>>({})
  const [creating, setCreating] = useState(false)
  const [result, setResult] = useState('')
  const [draft, setDraft] = useState({ userId: '', orgUnitId: '', isPrimary: false, validFrom: new Date().toISOString().slice(0, 10), validTo: '' })
  const canManage = hasPermission(profile, 'memberships:manage')

  const load = useCallback(async () => {
    const [nextMemberships, nextUnits] = await Promise.all([operationsApi.listMemberships(), operationsApi.listChurchUnits()])
    setMemberships(nextMemberships); setUnits(nextUnits)
    const identities = await Promise.all([...new Set(nextMemberships.map((item) => item.userId))].map(async (id) => [id, (await api.getMembershipDirectoryUser(id)).email] as const).map((request) => request.catch(() => null)))
    setUsers(Object.fromEntries(identities.filter((item): item is readonly [string, string] => item !== null)))
  }, [api, operationsApi])
  useEffect(() => { void load() }, [load])

  async function submit() {
    if (!canManage || !draft.userId || !draft.orgUnitId || !draft.validFrom) return
    await operationsApi.createMembership({ userId: draft.userId, orgUnitId: draft.orgUnitId, status: 'active', isPrimary: draft.isPrimary, validFrom: `${draft.validFrom}T00:00:00.000Z`, ...(draft.validTo ? { validTo: `${draft.validTo}T23:59:59.999Z` } : {}) }, crypto.randomUUID())
    setCreating(false); await load(); setResult(labels.recorded)
  }
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]))
  return <section className="page-stack cms-list-page"><div className="list-toolbar"><h1>{labels.title}</h1>{canManage ? <Button onPress={() => setCreating(true)}>{labels.add}</Button> : null}</div>
    {creating ? <form className="operations-form-grid" onSubmit={(event) => event.preventDefault()}><AdminUserPicker label={labels.person} placeholder={labels.select} value={draft.userId} onChange={(userId) => setDraft({ ...draft, userId })} /><label>{labels.unit}<select aria-label={labels.unit} value={draft.orgUnitId} onChange={(event) => setDraft({ ...draft, orgUnitId: event.target.value })}><option value="" />{units.filter((unit) => unit.status === 'active').map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label><label><input checked={draft.isPrimary} type="checkbox" onChange={(event) => setDraft({ ...draft, isPrimary: event.target.checked })} /> {labels.primary}</label><label>{labels.from}<input aria-label={labels.from} type="date" value={draft.validFrom} onChange={(event) => setDraft({ ...draft, validFrom: event.target.value })} /></label><label>{labels.to}<input aria-label={labels.to} type="date" value={draft.validTo} onChange={(event) => setDraft({ ...draft, validTo: event.target.value })} /></label><div><Button type="button" variant="secondary" onPress={() => setCreating(false)}>{labels.cancel}</Button> <AlertDialog trigger={<Button type="button" isDisabled={!draft.userId || !draft.orgUnitId || !draft.validFrom}>{labels.save}</Button>} title={labels.confirm} description={`${draft.userId} · ${unitNames.get(draft.orgUnitId) ?? draft.orgUnitId}`} confirmLabel={labels.save} cancelLabel={labels.cancel} onConfirm={submit} /></div></form> : null}
    {result ? <p role="status">{result}</p> : null}
    <DataTableFrame><table className="data-table"><thead><tr><th>{labels.person}</th><th>{labels.unit}</th><th>{labels.primary}</th><th>{labels.from}</th><th>{labels.to}</th><th>{labels.status}</th></tr></thead><tbody>{memberships.map((item) => <tr key={item.id}><td><Link to={`/memberships/${encodeURIComponent(item.userId)}`}>{users[item.userId] ?? item.userId}</Link></td><td>{unitNames.get(item.orgUnitId) ?? item.orgUnitId}</td><td>{item.isPrimary ? '✓' : '—'}</td><td>{new Date(item.validFrom).toLocaleDateString(locale)}</td><td>{item.validTo ? new Date(item.validTo).toLocaleDateString(locale) : '—'}</td><td><StatusBadge tone={item.status === 'active' ? 'success' : 'neutral'}>{item.status}</StatusBadge></td></tr>)}</tbody></table></DataTableFrame>
  </section>
}

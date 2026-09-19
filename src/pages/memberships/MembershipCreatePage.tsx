import { Button, Select } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Plus, Save, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { ChurchUnit, MemberBatchResult } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const copy = {
  'zh-Hant': { title: '建立會員', back: '返回', church: '所屬教會', account: 'HHC Account 電子郵件', affiliation: '初始歸屬', none: '暫不設定', add: '新增一列', save: '儲存', remove: '移除', result: '建立結果', completed: '已完成', failed: '失敗', accountNotFound: '找不到可用的 HHC Account', error: '無法建立會員。', chooseChurch: '請先選擇教會', chooseAffiliation: '負責人新增會員時必須選擇所管理的歸屬。' },
  'zh-Hans': { title: '建立会员', back: '返回', church: '所属教会', account: 'HHC Account 电子邮件', affiliation: '初始归属', none: '暂不设置', add: '新增一列', save: '保存', remove: '移除', result: '建立结果', completed: '已完成', failed: '失败', accountNotFound: '找不到可用的 HHC Account', error: '无法建立会员。', chooseChurch: '请先选择教会', chooseAffiliation: '负责人新增会员时必须选择所管理的归属。' },
  en: { title: 'Create members', back: 'Back', church: 'Church', account: 'HHC Account email', affiliation: 'Initial affiliation', none: 'Not now', add: 'Add row', save: 'Save', remove: 'Remove', result: 'Results', completed: 'Completed', failed: 'Failed', accountNotFound: 'No active HHC Account found', error: 'Unable to create members.', chooseChurch: 'Choose a church first', chooseAffiliation: 'Scoped leaders must choose a managed affiliation.' },
  ja: { title: '会員を作成', back: '戻る', church: '所属教会', account: 'HHC Account メール', affiliation: '初期所属', none: '設定しない', add: '行を追加', save: '保存', remove: '削除', result: '作成結果', completed: '完了', failed: '失敗', accountNotFound: '有効な HHC Account が見つかりません', error: '会員を作成できません。', chooseChurch: '先に教会を選択してください', chooseAffiliation: '担当者は管理する所属先を選択してください。' },
  ko: { title: '회원 만들기', back: '뒤로', church: '소속 교회', account: 'HHC Account 이메일', affiliation: '초기 소속', none: '설정 안 함', add: '행 추가', save: '저장', remove: '제거', result: '생성 결과', completed: '완료', failed: '실패', accountNotFound: '활성 HHC Account를 찾을 수 없습니다', error: '회원을 만들 수 없습니다.', chooseChurch: '먼저 교회를 선택하세요', chooseAffiliation: '범위 관리자는 관리 중인 소속을 선택해야 합니다.' },
} as const

type Row = { id: string; email: string; orgUnitId: string }

export function MembershipCreatePage() {
  const { operationsAccess, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const navigate = useNavigate()
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [churchId, setChurchId] = useState('')
  const [rows, setRows] = useState<Row[]>([newRow()])
  const [results, setResults] = useState<MemberBatchResult[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { operationsApi.listChurchUnits().then(setUnits).catch(() => setError(labels.error)) }, [labels.error, operationsApi])
  const scopedChurch = operationsAccess.status === 'available' ? operationsAccess.snapshot.churchMembership?.church : undefined
  const churches = useMemo(() => uniqueBy([...units.filter((unit) => unit.kind === 'church' && unit.status === 'active'), ...(scopedChurch ? [scopedChurch] : [])], (unit) => unit.id), [scopedChurch, units])
  useEffect(() => { if (!churchId && churches.length === 1) setChurchId(churches[0].id) }, [churchId, churches])
  const affiliations = useMemo(() => units.filter((unit) => unit.kind !== 'church' && unit.status === 'active' && belongsToChurch(unit, churchId, units)), [churchId, units])
  const canCreateDirectly = hasPermission(profile, 'memberships:manage') || (operationsAccess.status === 'available' && operationsAccess.snapshot.orgRoles.some((item) => item.role === 'church_membership_manager' && item.orgUnit.id === churchId))
  const missingRequiredAffiliation = !canCreateDirectly && rows.some((row) => row.email.trim() && !row.orgUnitId)

  function update(id: string, patch: Partial<Row>) { setRows((current) => current.map((row) => row.id === id ? { ...row, ...patch } : row)) }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const valid = rows.filter((row) => row.email.trim())
    if (!churchId || !valid.length || missingRequiredAffiliation) { if (missingRequiredAffiliation) setError(labels.chooseAffiliation); return }
    setSaving(true)
    setError('')
    try {
      const next = canCreateDirectly
        ? await operationsApi.createMemberBatch({ churchOrgUnitId: churchId, members: valid.map((row) => ({ email: row.email.trim(), ...(row.orgUnitId ? { initialOrgUnitIds: [row.orgUnitId] } : {}) })) }, crypto.randomUUID())
        : (await Promise.all(valid.map((row) => operationsApi.createMembershipRequest(row.email.trim(), churchId, row.orgUnitId || churchId, crypto.randomUUID())))).flat()
      setResults(next)
      if (next.every((item) => item.status === 'completed')) navigate('/memberships', { replace: true })
    } catch { setError(labels.error) } finally { setSaving(false) }
  }

  return <section className="page-stack member-create-page">
    <header className="editor-page-header"><Link aria-label={labels.back} className="hhc-button hhc-button--ghost hhc-button--md mobile-icon-action" to="/memberships"><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{labels.back}</span></Link><h1 className="sr-only">{labels.title}</h1><div className="editor-header-actions"><Button aria-label={labels.save} className="mobile-icon-action" form="member-create-form" isDisabled={saving || !churchId || rows.every((row) => !row.email.trim()) || missingRequiredAffiliation} type="submit"><Save size={16} aria-hidden="true" /><span className="mobile-action-label">{labels.save}</span></Button></div></header>
    {error ? <p className="error-notice" role="alert">{error}</p> : null}
    <form className="operations-editor-card" id="member-create-form" onSubmit={(event) => void submit(event)}>
      <Select label={labels.church} items={churches.map((unit) => ({ id: unit.id, label: unit.name }))} selectedKey={churchId} onSelectionChange={(key) => { setChurchId(String(key)); setRows((current) => current.map((row) => ({ ...row, orgUnitId: '' }))) }} />
      <div className="member-batch-rows">{rows.map((row, index) => <div className="member-batch-row" key={row.id}><label className="operations-field"><span>{labels.account}</span><input autoFocus={index === 0} required type="email" value={row.email} onChange={(event) => update(row.id, { email: event.currentTarget.value })} /></label><Select isDisabled={!churchId} label={labels.affiliation} items={[{ id: '', label: labels.none }, ...affiliations.map((unit) => ({ id: unit.id, label: unit.name }))]} selectedKey={row.orgUnitId} onSelectionChange={(key) => update(row.id, { orgUnitId: String(key) })} /><Button aria-label={labels.remove} isDisabled={rows.length === 1} type="button" variant="danger" onPress={() => setRows((current) => current.filter((item) => item.id !== row.id))}><X size={16} aria-hidden="true" />{labels.remove}</Button></div>)}</div>
      <Button type="button" variant="outline" onPress={() => setRows((current) => [...current, newRow()])}><Plus size={16} aria-hidden="true" />{labels.add}</Button>
    </form>
    {results.some((item) => item.status === 'failed') ? <section className="operations-editor-card"><h2>{labels.result}</h2><ul>{results.map((item) => <li key={item.index}>{rows[item.index]?.email}: {item.status === 'completed' ? labels.completed : item.error === 'account_not_found' ? labels.accountNotFound : labels.failed}</li>)}</ul></section> : null}
  </section>
}

function newRow(): Row { return { id: crypto.randomUUID(), email: '', orgUnitId: '' } }

function belongsToChurch(unit: ChurchUnit, churchId: string, units: ChurchUnit[]) {
  const byId = new Map(units.map((item) => [item.id, item]))
  let current: ChurchUnit | undefined = unit
  while (current?.parentId) {
    if (current.parentId === churchId) return true
    current = byId.get(current.parentId)
  }
  return false
}

function uniqueBy<T>(items: T[], key: (item: T) => string) { return [...new Map(items.map((item) => [key(item), item])).values()] }

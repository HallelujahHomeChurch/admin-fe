import { Button, Field, Select } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Plus, Save, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { ChurchUnit, OrgUnitBatchInput } from '../../lib/operations-api'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'

const kinds = ['church', 'family', 'small_group', 'fellowship'] as const
const copy = {
  'zh-Hant': { title: '建立單位', back: '返回', name: '名稱', kind: '類型', parent: '上層單位', church: '教會', family: '家族', small_group: '小家', fellowship: '團契', none: '無', add: '新增一列', save: '儲存', remove: '移除', error: '無法建立組織單位。' },
  'zh-Hans': { title: '建立单位', back: '返回', name: '名称', kind: '类型', parent: '上层单位', church: '教会', family: '家族', small_group: '小家', fellowship: '团契', none: '无', add: '新增一列', save: '保存', remove: '移除', error: '无法建立组织单位。' },
  en: { title: 'Create units', back: 'Back', name: 'Name', kind: 'Kind', parent: 'Parent', church: 'Church', family: 'Family', small_group: 'Small group', fellowship: 'Fellowship', none: 'None', add: 'Add row', save: 'Save', remove: 'Remove', error: 'Unable to create organization units.' },
  ja: { title: '組織を作成', back: '戻る', name: '名前', kind: '種類', parent: '上位組織', church: '教会', family: '家族', small_group: '小グループ', fellowship: '団契', none: 'なし', add: '行を追加', save: '保存', remove: '削除', error: '組織単位を作成できません。' },
  ko: { title: '조직 만들기', back: '뒤로', name: '이름', kind: '유형', parent: '상위 조직', church: '교회', family: '가족', small_group: '소그룹', fellowship: '교제 모임', none: '없음', add: '행 추가', save: '저장', remove: '제거', error: '조직 단위를 만들 수 없습니다.' },
} as const
type Row = { id: string; name: string; email: string; kind: ChurchUnit['kind']; parent: string }
const emailLabel = 'Email'

export function OrgUnitCreatePage() {
  const { operationsAccess, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const fixedParentId = searchParams.get('parentId') ?? ''
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const canCreateChurch = hasPermission(profile, '*')
  const allowedKinds = canCreateChurch ? kinds : kinds.filter((kind) => kind !== 'church')
  const [rows, setRows] = useState<Row[]>([newRow(canCreateChurch)])
  const [initialRows, setInitialRows] = useState(rows)
  const unsaved = useUnsavedChanges(JSON.stringify(rows.map(({ name, email, kind, parent }) => ({ name, email, kind, parent }))) !== JSON.stringify(initialRows.map(({ name, email, kind, parent }) => ({ name, email, kind, parent }))))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const canCreate = hasPermission(profile, 'memberships:manage') || operationsAccess.status === 'available' && operationsAccess.snapshot.orgRoles.some((item) => item.role === 'church_membership_manager')
  const fixedParent = units.find((unit) => unit.id === fixedParentId && unit.status === 'active')
  const contextualKinds: ChurchUnit['kind'][] = fixedParent?.kind === 'church' ? ['family', 'small_group', 'fellowship'] : fixedParent?.kind === 'family' ? ['small_group'] : []
  const createKinds = fixedParentId ? contextualKinds : allowedKinds
  useEffect(() => {
    if (fixedParent) { const initial = [newRow(false, fixedParent.kind === 'family' ? 'small_group' : 'family', `unit:${fixedParent.id}`)]; setRows(initial); setInitialRows(initial) }
  }, [fixedParent])

  useEffect(() => { operationsApi.listChurchUnits().then(setUnits).catch(() => setError(true)) }, [operationsApi])
  function update(id: string, patch: Partial<Row>) { setRows((current) => current.map((row) => row.id === id ? { ...row, ...patch } : row)) }
  function addRow() { setRows((current) => [...current, fixedParent ? newRow(false, fixedParent.kind === 'family' ? 'small_group' : 'family', `unit:${fixedParent.id}`) : newRow(canCreateChurch)]) }
  function parentItems(row: Row, index: number) {
    if (row.kind === 'church') return [{ id: '', label: labels.none }]
    const allowed = row.kind === 'family' || row.kind === 'fellowship' ? ['church'] : ['church', 'family']
    return [
      ...units.filter((unit) => unit.status === 'active' && allowed.includes(unit.kind)).map((unit) => ({ id: `unit:${unit.id}`, label: unit.name })),
      ...rows.slice(0, index).map((candidate, candidateIndex) => ({ candidate, candidateIndex })).filter(({ candidate }) => allowed.includes(candidate.kind) && candidate.name.trim()).map(({ candidate, candidateIndex }) => ({ id: `row:${candidateIndex}`, label: candidate.name.trim() })),
    ]
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if ((fixedParentId && !fixedParent) || rows.some((row, index) => !row.name.trim() || (row.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email.trim())) || !createKinds.includes(row.kind) || (fixedParentId ? row.parent !== `unit:${fixedParentId}` : row.kind !== 'church' && !parentItems(row, index).some((item) => item.id === row.parent)))) return
    setSaving(true); setError(false)
    const items: OrgUnitBatchInput['items'] = rows.map((row) => {
      const parentIndex = row.parent.startsWith('row:') ? Number(row.parent.slice(4)) : undefined
      const parentId = row.parent.startsWith('unit:') ? row.parent.slice(5) : undefined
      return { name: row.name.trim(), ...(row.email.trim() ? { email: row.email.trim() } : {}), kind: row.kind, ...(parentId ? { parentId } : {}), ...(parentIndex !== undefined ? { parentIndex } : {}) }
    })
    try { await operationsApi.createChurchUnitBatch({ items }, crypto.randomUUID()); unsaved.allowNavigation(() => navigate(fixedParentId ? `/memberships/organization-units/${fixedParentId}` : '/memberships/organization-units', { replace: true })) }
    catch { setError(true) } finally { setSaving(false) }
  }

  if (!canCreate) return <Navigate replace to="/memberships/organization-units" />
  return <section className="page-stack organization-unit-create-page">
    <header className="editor-page-header"><Link aria-label={labels.back} className="hhc-button hhc-button--ghost hhc-button--md" to={fixedParentId ? `/memberships/organization-units/${fixedParentId}` : '/memberships/organization-units'}><ArrowLeft size={17} aria-hidden="true" />{labels.back}</Link><h1 className="editor-page-title">{labels.title}</h1><div className="editor-header-actions"><Button aria-label={labels.save} form="org-unit-create-form" isDisabled={saving || Boolean(fixedParentId && !fixedParent)} type="submit"><Save size={16} aria-hidden="true" />{labels.save}</Button></div></header>
    {error ? <p className="error-notice" role="alert">{labels.error}</p> : null}
    <form className="operations-editor-card" id="org-unit-create-form" onSubmit={(event) => void submit(event)}>
      <div className="member-batch-rows">{rows.map((row, index) => <div className="member-batch-row organization-create-row" key={row.id}><Field autoFocus={index === 0} isRequired label={labels.name} value={row.name} onChange={(value) => update(row.id, { name: value })} /><Field label={emailLabel} type="email" value={row.email} onChange={(value) => update(row.id, { email: value })} /><Select label={labels.kind} items={createKinds.map((kind) => ({ id: kind, label: labels[kind] }))} selectedKey={row.kind} onSelectionChange={(key) => update(row.id, { kind: key as ChurchUnit['kind'], parent: fixedParentId ? `unit:${fixedParentId}` : '' })} /><Select isDisabled={Boolean(fixedParentId) || row.kind === 'church'} label={labels.parent} items={fixedParent ? [{ id: `unit:${fixedParent.id}`, label: fixedParent.name }] : parentItems(row, index)} selectedKey={row.parent} onSelectionChange={(key) => update(row.id, { parent: String(key) })} /><Button aria-label={labels.remove} isDisabled={rows.length === 1} type="button" variant="danger" onPress={() => setRows((current) => current.filter((item) => item.id !== row.id))}><X size={16} aria-hidden="true" />{labels.remove}</Button></div>)}</div>
      {(!fixedParentId || createKinds.length > 0) ? <Button type="button" variant="outline" onPress={addRow}><Plus size={16} aria-hidden="true" />{labels.add}</Button> : null}
    </form>
    {unsaved.dialog}
  </section>
}

function newRow(canCreateChurch: boolean, kind?: ChurchUnit['kind'], parent = ''): Row { return { id: crypto.randomUUID(), name: '', email: '', kind: kind ?? (canCreateChurch ? 'church' : 'family'), parent } }

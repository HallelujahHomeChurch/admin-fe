import { Button, SearchableSelect, Select } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Save } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission, membershipScopedRoles } from '../../lib/access-control'
import { canManageRoster, isDescendant } from '../../lib/membership-access'
import type { ChurchUnit, JoinCandidatePage } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const copy = {
  'zh-Hant': { chooseAffiliation: '請選擇可管理的歸屬', title: '加入會員', target: '加入至', back: '返回', church: '所屬教會', account: 'HHC 帳號', affiliation: '初始歸屬', findAffiliation: '搜尋歸屬', none: '僅加入教會', search: '搜尋帳號名稱或電子郵件', add: '加入會員', already: '已在此單位', transfer: '需轉移教會', error: '無法載入或加入會員。', done: '已加入', failed: '加入失敗', next: '下一頁', previous: '上一頁' },
  'zh-Hans': { chooseAffiliation: '请选择可管理的归属', title: '加入会员', target: '加入至', back: '返回', church: '所属教会', account: 'HHC 账号', affiliation: '初始归属', findAffiliation: '搜索归属', none: '仅加入教会', search: '搜索账号名称或电子邮件', add: '加入会员', already: '已在此单位', transfer: '需要转移教会', error: '无法加载或加入会员。', done: '已加入', failed: '加入失败', next: '下一页', previous: '上一页' },
  en: { chooseAffiliation: 'Choose a managed affiliation', title: 'Add members', target: 'Add to', back: 'Back', church: 'Church', account: 'HHC account', affiliation: 'Initial affiliation', findAffiliation: 'Search affiliation', none: 'Church only', search: 'Search account name or email', add: 'Add members', already: 'Already in unit', transfer: 'Church transfer required', error: 'Unable to load or add members.', done: 'Added', failed: 'Failed', next: 'Next', previous: 'Previous' },
  ja: { chooseAffiliation: '管理できる所属先を選択してください', title: '会員を追加', target: '追加先', back: '戻る', church: '所属教会', account: 'HHC アカウント', affiliation: '初期所属', findAffiliation: '所属を検索', none: '教会のみ', search: '名前またはメールを検索', add: '会員を追加', already: '所属済み', transfer: '教会の移籍が必要', error: '会員を読み込みまたは追加できません。', done: '追加済み', failed: '失敗', next: '次へ', previous: '前へ' },
  ko: { chooseAffiliation: '관리 가능한 소속을 선택하세요', title: '회원 추가', target: '추가 대상', back: '뒤로', church: '소속 교회', account: 'HHC 계정', affiliation: '초기 소속', findAffiliation: '소속 검색', none: '교회만', search: '계정 이름 또는 이메일 검색', add: '회원 추가', already: '이미 소속됨', transfer: '교회 이전 필요', error: '회원을 불러오거나 추가할 수 없습니다.', done: '추가됨', failed: '실패', next: '다음', previous: '이전' },
} as const

export function MembershipCreatePage() {
  const { orgUnitId } = useParams()
  const { operationsAccess, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [unitsLoaded, setUnitsLoaded] = useState(false)
  const [churchId, setChurchId] = useState('')
  const [affiliationId, setAffiliationId] = useState('')
  const [affiliationQuery, setAffiliationQuery] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [candidates, setCandidates] = useState<JoinCandidatePage | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [results, setResults] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const scoped = useMemo(() => operationsAccess.status === 'available' ? operationsAccess.snapshot.orgRoles.filter((item) => membershipScopedRoles.includes(item.role as (typeof membershipScopedRoles)[number])) : [], [operationsAccess])
  const globalManage = hasPermission(profile, '*') || hasPermission(profile, 'memberships:manage')
  useEffect(() => { operationsApi.listChurchUnits().then(setUnits).catch(() => setError(true)).finally(() => setUnitsLoaded(true)) }, [operationsApi])
  const churches = units.filter((unit) => unit.kind === 'church' && unit.status === 'active' && (globalManage || scoped.some((assignment) => assignment.orgUnit.id === unit.id || isDescendant(assignment.orgUnit.id, unit.id, units))))
  useEffect(() => { if (!churchId && churches.length === 1) setChurchId(churches[0].id) }, [churchId, churches])
  const affiliations = units.filter((unit) => unit.kind !== 'church' && unit.status === 'active' && belongsToChurch(unit, churchId, units) && (globalManage || canManageRoster(scoped, unit.id, units)) && unit.name.toLocaleLowerCase(locale).includes(affiliationQuery.toLocaleLowerCase(locale)))
  const contextualTarget = orgUnitId ? units.find((unit) => unit.id === orgUnitId && unit.status === 'active') : undefined
  const canManageContextualTarget = Boolean(contextualTarget && (globalManage || canManageRoster(scoped, contextualTarget.id, units)))
  const targetId = orgUnitId ? canManageContextualTarget ? orgUnitId : '' : affiliationId || (globalManage || canManageRoster(scoped, churchId, units) ? churchId : '')
  useEffect(() => {
    if (!targetId || query.trim().length < 2) { setCandidates(null); return }
    const controller = new AbortController()
    const timeout = window.setTimeout(() => operationsApi.listChurchUnitAccountCandidates(targetId, query.trim(), page, controller.signal).then(setCandidates).catch(() => { if (!controller.signal.aborted) setError(true) }), 250)
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [operationsApi, targetId, query, page])
  async function submit() {
    if (!targetId || !selected.length) return
    setSaving(true); setError(false)
    try {
      const response = await operationsApi.admitChurchUnitMembers(targetId, selected, crypto.randomUUID())
      setResults(response.map((item) => `${selected[item.index]}: ${item.status === 'completed' ? labels.done : item.error || labels.failed}`))
      setSelected(response.filter((item) => item.status !== 'completed').map((item) => selected[item.index]))
    } catch { setError(true) } finally { setSaving(false) }
  }
  if (orgUnitId && unitsLoaded && !canManageContextualTarget) return <Navigate replace to="/memberships/organization-units" />
  return <section className="page-stack member-create-page">
    <header className="editor-page-header"><Link aria-label={labels.back} className="hhc-button hhc-button--ghost hhc-button--md" to={orgUnitId ? `/memberships/organization-units/${orgUnitId}` : '/memberships'}><ArrowLeft size={17} aria-hidden="true" />{labels.back}</Link><h1>{labels.title}</h1><Button isDisabled={!selected.length || saving} onPress={() => void submit()}><Save size={16} aria-hidden="true" />{labels.add}</Button></header>
    {error ? <p className="error-notice" role="alert">{labels.error}</p> : null}
    <section className="operations-editor-card">{orgUnitId ? contextualTarget ? <p className="member-create-target">{labels.target}：<strong>{contextualTarget.name}</strong></p> : null : <><Select label={labels.church} items={churches.map((unit) => ({ id: unit.id, label: unit.name }))} selectedKey={churchId} onSelectionChange={(key) => { setChurchId(String(key)); setAffiliationId(''); setSelected([]); setPage(1) }} />
      <SearchableSelect label={labels.affiliation} placeholder={units.find((unit) => unit.id === affiliationId)?.name ?? labels.none} inputValue={affiliationQuery} onInputChange={setAffiliationQuery} emptyText="—" loadingText="…" items={[...(globalManage || canManageRoster(scoped, churchId, units) ? [{ id: 'church-only', label: labels.none, section: 'selected' as const }] : []), ...affiliations.map((unit) => ({ id: unit.id, label: unit.name, description: unit.kind, section: 'selected' as const }))]} onSelectionChange={(id) => { setAffiliationId(id === 'church-only' ? '' : id); setSelected([]); setPage(1) }} />
      {!targetId && churchId ? <p className="muted-copy">{labels.chooseAffiliation}</p> : null}</>}
      <div className="organization-account-selector"><label className="operations-field"><span>{labels.account}</span><input type="search" placeholder={labels.search} value={query} onChange={(event) => { setQuery(event.currentTarget.value); setPage(1) }} /></label>{candidates ? <><div className="organization-candidates" role="group" aria-label={labels.account}>{candidates.items.map((item) => <label key={item.account.accountUserId}><input type="checkbox" disabled={item.state !== 'available'} checked={selected.includes(item.account.accountUserId)} onChange={() => setSelected((current) => current.includes(item.account.accountUserId) ? current.filter((id) => id !== item.account.accountUserId) : [...current, item.account.accountUserId])} /><span>{item.account.displayName}<small>{item.account.email}</small></span>{item.state === 'already_joined' ? labels.already : item.state === 'transfer_required' ? labels.transfer : null}</label>)}</div><div className="organization-folder-pagination"><Button isDisabled={page === 1} size="sm" variant="outline" onPress={() => setPage((value) => value - 1)}>{labels.previous}</Button><Button isDisabled={!candidates.nextPage} size="sm" variant="outline" onPress={() => setPage(candidates.nextPage ?? page)}>{labels.next}</Button></div></> : null}</div>
    </section>
    {results.length ? <ul role="status">{results.map((item) => <li key={item}>{item}</li>)}</ul> : null}
  </section>
}

function belongsToChurch(unit: ChurchUnit, churchId: string, units: ChurchUnit[]) {
  const byId = new Map(units.map((item) => [item.id, item]))
  let current: ChurchUnit | undefined = unit
  while (current?.parentId) { if (current.parentId === churchId) return true; current = byId.get(current.parentId) }
  return false
}

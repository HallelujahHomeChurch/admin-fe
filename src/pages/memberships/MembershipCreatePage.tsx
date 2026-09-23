import { Button, SearchableSelect, Select } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Save, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { canManageRoster, isDescendant } from '../../lib/membership-access'
import type { ChurchUnit, JoinCandidatePage } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const MAX_SELECTED_ACCOUNTS = 50

const copy = {
  'zh-Hant': { chooseAffiliation: '請選擇可管理的歸屬', title: '加入會員', target: '加入至', back: '返回', save: '儲存', church: '所屬教會', account: 'HHC 帳號', selected: '已選 HHC 帳號', remove: '移除', affiliation: '初始歸屬', findAffiliation: '搜尋歸屬', none: '僅加入教會', search: '搜尋帳號名稱或電子郵件', searchHint: '請至少輸入兩個字。', empty: '沒有符合的帳號', loading: '搜尋中…', add: '加入會員', already: '已在此單位', transfer: '需轉移教會', error: '無法載入或加入會員。', done: '已加入', failed: '加入失敗', next: '下一頁', previous: '上一頁' },
  'zh-Hans': { chooseAffiliation: '请选择可管理的归属', title: '加入会员', target: '加入至', back: '返回', save: '保存', church: '所属教会', account: 'HHC 账号', selected: '已选 HHC 账号', remove: '移除', affiliation: '初始归属', findAffiliation: '搜索归属', none: '仅加入教会', search: '搜索账号名称或电子邮件', searchHint: '请至少输入两个字。', empty: '没有符合的账号', loading: '搜索中…', add: '加入会员', already: '已在此单位', transfer: '需要转移教会', error: '无法加载或加入会员。', done: '已加入', failed: '加入失败', next: '下一页', previous: '上一页' },
  en: { chooseAffiliation: 'Choose a managed affiliation', title: 'Add members', target: 'Add to', back: 'Back', save: 'Save', church: 'Church', account: 'HHC account', selected: 'Selected HHC accounts', remove: 'Remove', affiliation: 'Initial affiliation', findAffiliation: 'Search affiliation', none: 'Church only', search: 'Search account name or email', searchHint: 'Enter at least two characters.', empty: 'No matching accounts', loading: 'Searching…', add: 'Add members', already: 'Already in unit', transfer: 'Church transfer required', error: 'Unable to load or add members.', done: 'Added', failed: 'Failed', next: 'Next', previous: 'Previous' },
  ja: { chooseAffiliation: '管理できる所属先を選択してください', title: '会員を追加', target: '追加先', back: '戻る', save: '保存', church: '所属教会', account: 'HHC アカウント', selected: '選択済み HHC アカウント', remove: '削除', affiliation: '初期所属', findAffiliation: '所属を検索', none: '教会のみ', search: '名前またはメールを検索', searchHint: '2文字以上入力してください。', empty: '該当するアカウントはありません', loading: '検索中…', add: '会員を追加', already: '所属済み', transfer: '教会の移籍が必要', error: '会員を読み込みまたは追加できません。', done: '追加済み', failed: '失敗', next: '次へ', previous: '前へ' },
  ko: { chooseAffiliation: '관리 가능한 소속을 선택하세요', title: '회원 추가', target: '추가 대상', back: '뒤로', save: '저장', church: '소속 교회', account: 'HHC 계정', selected: '선택한 HHC 계정', remove: '제거', affiliation: '초기 소속', findAffiliation: '소속 검색', none: '교회만', search: '계정 이름 또는 이메일 검색', searchHint: '두 글자 이상 입력하세요.', empty: '일치하는 계정이 없습니다', loading: '검색 중…', add: '회원 추가', already: '이미 소속됨', transfer: '교회 이전 필요', error: '회원을 불러오거나 추가할 수 없습니다.', done: '추가됨', failed: '실패', next: '다음', previous: '이전' },
} as const

export function MembershipCreatePage() {
  const { orgUnitId } = useParams()
  const navigate = useNavigate()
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
  const [selected, setSelected] = useState<JoinCandidatePage['items'][number]['account'][]>([])
  const [results, setResults] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const scoped = useMemo(() => operationsAccess.status === 'available' ? { responsibilities: operationsAccess.snapshot.responsibilities, grants: operationsAccess.snapshot.orgRoles } : { responsibilities: [], grants: [] }, [operationsAccess])
  const globalManage = hasPermission(profile, '*') || hasPermission(profile, 'memberships:manage')
  useEffect(() => { operationsApi.listChurchUnits().then(setUnits).catch(() => setError(true)).finally(() => setUnitsLoaded(true)) }, [operationsApi])
  const scopedUnits = [...scoped.responsibilities, ...scoped.grants]
  const churches = units.filter((unit) => unit.kind === 'church' && unit.status === 'active' && (globalManage || scopedUnits.some((assignment) => assignment.orgUnit.id === unit.id || isDescendant(assignment.orgUnit.id, unit.id, units))))
  useEffect(() => { if (!churchId && churches.length === 1) setChurchId(churches[0].id) }, [churchId, churches])
  const affiliations = units.filter((unit) => unit.kind !== 'church' && unit.status === 'active' && belongsToChurch(unit, churchId, units) && (globalManage || canManageRoster(scoped, unit.id, units)) && unit.name.toLocaleLowerCase(locale).includes(affiliationQuery.toLocaleLowerCase(locale)))
  const contextualTarget = orgUnitId ? units.find((unit) => unit.id === orgUnitId && unit.status === 'active') : undefined
  const canManageContextualTarget = Boolean(contextualTarget && (globalManage || canManageRoster(scoped, contextualTarget.id, units)))
  const targetId = orgUnitId ? canManageContextualTarget ? orgUnitId : '' : affiliationId || (globalManage || canManageRoster(scoped, churchId, units) ? churchId : '')
  useEffect(() => {
    const normalizedQuery = query.trim()
    if (!targetId || normalizedQuery.length === 1) { setCandidates(null); return }
    const controller = new AbortController()
    const timeout = window.setTimeout(() => operationsApi.listChurchUnitAccountCandidates(targetId, normalizedQuery, page, controller.signal).then(setCandidates).catch(() => { if (!controller.signal.aborted) setError(true) }), normalizedQuery ? 250 : 0)
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [operationsApi, targetId, query, page])
  async function submit() {
    if (!targetId || !selected.length) return
    setSaving(true); setError(false)
    try {
      const response = await operationsApi.admitChurchUnitMembers(targetId, selected.map((item) => item.accountUserId), crypto.randomUUID())
      setResults(response.map((item) => `${selected[item.index]?.displayName || selected[item.index]?.email || selected[item.index]?.accountUserId}: ${item.status === 'completed' ? labels.done : item.error || labels.failed}`))
      setSelected(response.filter((item) => item.status !== 'completed').map((item) => selected[item.index]))
      if (orgUnitId && response.every((item) => item.status === 'completed')) navigate(`/memberships/organization-units/${orgUnitId}`, { replace: true })
    } catch { setError(true) } finally { setSaving(false) }
  }
  if (orgUnitId && unitsLoaded && !canManageContextualTarget) return <Navigate replace to="/memberships/organization-units" />
  return <section className="page-stack member-create-page">
    <header className="editor-page-header"><Link aria-label={labels.back} className="hhc-button hhc-button--ghost hhc-button--md" to={orgUnitId ? `/memberships/organization-units/${orgUnitId}` : '/memberships'}><ArrowLeft size={17} aria-hidden="true" />{labels.back}</Link><h1 className="editor-page-title">{labels.title}</h1><div className="editor-header-actions"><Button aria-label={labels.save} isDisabled={!selected.length || saving} onPress={() => void submit()}><Save size={16} aria-hidden="true" />{labels.save}</Button></div></header>
    {error ? <p className="error-notice" role="alert">{labels.error}</p> : null}
    <section className="operations-editor-card">{orgUnitId ? contextualTarget ? <p className="member-create-target">{labels.target}：<strong>{contextualTarget.name}</strong></p> : null : <><Select label={labels.church} items={churches.map((unit) => ({ id: unit.id, label: unit.name }))} selectedKey={churchId} onSelectionChange={(key) => { setChurchId(String(key)); setAffiliationId(''); setSelected([]); setPage(1) }} />
      <SearchableSelect label={labels.affiliation} placeholder={units.find((unit) => unit.id === affiliationId)?.name ?? labels.none} inputValue={affiliationQuery} onInputChange={setAffiliationQuery} emptyText="—" loadingText="…" items={[...(globalManage || canManageRoster(scoped, churchId, units) ? [{ id: 'church-only', label: labels.none, section: 'selected' as const }] : []), ...affiliations.map((unit) => ({ id: unit.id, label: unit.name, section: 'selected' as const }))]} onSelectionChange={(id) => { setAffiliationId(id === 'church-only' ? '' : id); setSelected([]); setPage(1) }} />
      {!targetId && churchId ? <p className="muted-copy">{labels.chooseAffiliation}</p> : null}</>}
      <div className="organization-account-selector"><SearchableSelect label={labels.account} placeholder={labels.search} inputValue={query} onInputChange={(value) => { setQuery(value); setPage(1) }} emptyText={query.trim().length === 1 ? labels.searchHint : labels.empty} loadingText={labels.loading} isLoading={Boolean(targetId) && query.trim().length !== 1 && !candidates} items={selected.length >= MAX_SELECTED_ACCOUNTS ? [] : (candidates?.items ?? []).filter((item) => !selected.some((account) => account.accountUserId === item.account.accountUserId)).map((item) => ({ id: item.account.accountUserId, label: item.account.displayName || item.account.email, description: `${item.account.email}${item.state === 'already_joined' ? ` · ${labels.already}` : item.state === 'transfer_required' ? ` · ${labels.transfer}` : ''}`, section: 'user' as const, isDisabled: item.state !== 'available' }))} sectionLabels={{ user: labels.account }} onSelectionChange={(id) => { const account = candidates?.items.find((item) => item.account.accountUserId === id && item.state === 'available')?.account; if (account) setSelected((current) => current.length >= MAX_SELECTED_ACCOUNTS || current.some((item) => item.accountUserId === account.accountUserId) ? current : [...current, account]); setQuery(''); setCandidates(null); setPage(1) }} />{candidates ? <div className="organization-folder-pagination"><Button isDisabled={page === 1} size="sm" variant="outline" onPress={() => setPage((value) => value - 1)}>{labels.previous}</Button><Button isDisabled={!candidates.nextPage} size="sm" variant="outline" onPress={() => setPage(candidates.nextPage ?? page)}>{labels.next}</Button></div> : null}</div>
      {selected.length ? <ul aria-label={labels.selected} className="member-selected-accounts">{selected.map((account) => <li key={account.accountUserId}><span><strong>{account.displayName || account.email}</strong><small>{account.email}</small></span><Button aria-label={`${labels.remove} ${account.displayName || account.email}`} size="sm" type="button" variant="ghost" onPress={() => setSelected((current) => current.filter((item) => item.accountUserId !== account.accountUserId))}><X size={16} aria-hidden="true" /></Button></li>)}</ul> : null}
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

import { Button, DataTableFrame, Dialog, Field, PaginationBar, SearchableSelect, Select, Switch } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Save, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { canManageRoster, isDescendant } from '../../lib/membership-access'
import type { ChurchUnit, EntitlementCode, JoinCandidatePage } from '../../lib/operations-api'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'

const MAX_SELECTED_ACCOUNTS = 50
const entitlementCodes: EntitlementCode[] = ['bulletin.general.zh-Hant.access', 'bulletin.general.zh-Hans.access', 'bulletin.general.en.access', 'video.meeting-recordings.access']

const copy = {
  'zh-Hant': { chooseAffiliation: '請選擇可管理的歸屬', admissionEntitlements: '加入時一併授權', admissionEntitlementsHint: '按下加入後，才會套用所選授權。', grantLabels: ['繁體週報下載', '簡體週報下載', '英文週報下載', '影音專區觀看'], title: '加入會員', target: '加入至', back: '返回', save: '儲存', church: '所屬教會', account: 'HHC 帳號', selected: '已選 HHC 帳號', remove: '移除', affiliation: '初始歸屬', findAffiliation: '搜尋歸屬', none: '僅加入教會', search: '搜尋帳號名稱或電子郵件', searchHint: '請至少輸入兩個字。', empty: '沒有符合的帳號', loading: '搜尋中…', add: '加入會員', browse: '瀏覽帳號清單', close: '完成', name: '名稱', email: 'Email', status: '狀態', page: '帳號第 {page} 頁', available: '可加入', already: '已在此單位', error: '無法載入或加入會員。', done: '已加入', failed: '加入失敗', next: '下一頁', previous: '上一頁' },
  'zh-Hans': { chooseAffiliation: '请选择可管理的归属', admissionEntitlements: '加入时一并授权', admissionEntitlementsHint: '点击加入后，才会应用所选授权。', grantLabels: ['繁体周报下载', '简体周报下载', '英文周报下载', '影音专区观看'], title: '加入会员', target: '加入至', back: '返回', save: '保存', church: '所属教会', account: 'HHC 账号', selected: '已选 HHC 账号', remove: '移除', affiliation: '初始归属', findAffiliation: '搜索归属', none: '仅加入教会', search: '搜索账号名称或电子邮件', searchHint: '请至少输入两个字。', empty: '没有符合的账号', loading: '搜索中…', add: '加入会员', browse: '浏览账号清单', close: '完成', name: '名称', email: 'Email', status: '状态', page: '账号第 {page} 页', available: '可加入', already: '已在此单位', error: '无法加载或加入会员。', done: '已加入', failed: '加入失败', next: '下一页', previous: '上一页' },
  en: { chooseAffiliation: 'Choose a managed affiliation', admissionEntitlements: 'Grant access when adding', admissionEntitlementsHint: 'Selected access is applied only after adding the members.', grantLabels: ['Traditional Chinese bulletin', 'Simplified Chinese bulletin', 'English bulletin', 'Member videos'], title: 'Add members', target: 'Add to', back: 'Back', save: 'Save', church: 'Church', account: 'HHC account', selected: 'Selected HHC accounts', remove: 'Remove', affiliation: 'Initial affiliation', findAffiliation: 'Search affiliation', none: 'Church only', search: 'Search account name or email', searchHint: 'Enter at least two characters.', empty: 'No matching accounts', loading: 'Searching…', add: 'Add members', browse: 'Browse account list', close: 'Done', name: 'Name', email: 'Email', status: 'Status', page: 'Account page {page}', available: 'Available', already: 'Already in unit', error: 'Unable to load or add members.', done: 'Added', failed: 'Failed', next: 'Next', previous: 'Previous' },
  ja: { chooseAffiliation: '管理できる所属先を選択してください', admissionEntitlements: '追加時に権限を付与', admissionEntitlementsHint: '会員を追加した後に、選択した権限が適用されます。', grantLabels: ['繁体字週報', '簡体字週報', '英語週報', '会員向け動画'], title: '会員を追加', target: '追加先', back: '戻る', save: '保存', church: '所属教会', account: 'HHC アカウント', selected: '選択済み HHC アカウント', remove: '削除', affiliation: '初期所属', findAffiliation: '所属を検索', none: '教会のみ', search: '名前またはメールを検索', searchHint: '2文字以上入力してください。', empty: '該当するアカウントはありません', loading: '検索中…', add: '会員を追加', browse: 'アカウント一覧', close: '完了', name: '名前', email: 'Email', status: '状態', page: 'アカウント {page} ページ', available: '追加可能', already: '所属済み', error: '会員を読み込みまたは追加できません。', done: '追加済み', failed: '失敗', next: '次へ', previous: '前へ' },
  ko: { chooseAffiliation: '관리 가능한 소속을 선택하세요', admissionEntitlements: '회원 추가 시 권한 부여', admissionEntitlementsHint: '회원 추가 후 선택한 권한이 적용됩니다.', grantLabels: ['번체 주보', '간체 주보', '영어 주보', '회원 영상'], title: '회원 추가', target: '추가 대상', back: '뒤로', save: '저장', church: '소속 교회', account: 'HHC 계정', selected: '선택한 HHC 계정', remove: '제거', affiliation: '초기 소속', findAffiliation: '소속 검색', none: '교회만', search: '계정 이름 또는 이메일 검색', searchHint: '두 글자 이상 입력하세요.', empty: '일치하는 계정이 없습니다', loading: '검색 중…', add: '회원 추가', browse: '계정 목록 보기', close: '완료', name: '이름', email: 'Email', status: '상태', page: '계정 {page}페이지', available: '추가 가능', already: '이미 소속됨', error: '회원을 불러오거나 추가할 수 없습니다.', done: '추가됨', failed: '실패', next: '다음', previous: '이전' },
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
  const [candidates, setCandidates] = useState<JoinCandidatePage | null>(null)
  const [browseOpen, setBrowseOpen] = useState(false)
  const [browseQuery, setBrowseQuery] = useState('')
  const [browsePage, setBrowsePage] = useState(1)
  const [browseCandidates, setBrowseCandidates] = useState<JoinCandidatePage | null>(null)
  const [browseLoading, setBrowseLoading] = useState(false)
  const [selected, setSelected] = useState<JoinCandidatePage['items'][number]['account'][]>([])
  const [results, setResults] = useState<string[]>([])
  const [grantableCodes, setGrantableCodes] = useState<EntitlementCode[]>([])
  const [admissionCodes, setAdmissionCodes] = useState<EntitlementCode[]>([])
  const attemptKeys = useRef(new Map<string, string>())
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
  const [savedTarget, setSavedTarget] = useState<string | null>(null)
  const targetId = orgUnitId ? canManageContextualTarget ? orgUnitId : '' : affiliationId || (globalManage || canManageRoster(scoped, churchId, units) ? churchId : '')
  const initialTarget = orgUnitId ?? (churches.length === 1 ? churches[0].id : '')
  const draftDirty = selected.length > 0 || admissionCodes.length > 0 || Boolean(targetId && targetId !== (savedTarget ?? initialTarget))
  const unsaved = useUnsavedChanges(draftDirty)
  useEffect(() => {
    setAdmissionCodes([]); setGrantableCodes([]); setCandidates(null); setBrowseCandidates(null); setSelected([])
  }, [targetId])
  useEffect(() => {
    const normalizedQuery = query.trim()
    if (!targetId || normalizedQuery.length < 2) { setCandidates(null); return }
    const controller = new AbortController()
    const timeout = window.setTimeout(() => operationsApi.listChurchUnitAccountCandidates(targetId, normalizedQuery, 1, controller.signal).then(value => { if (!controller.signal.aborted) { setCandidates(value); setGrantableCodes(value.grantableEntitlementCodes ?? []); setAdmissionCodes(current => current.filter(code => value.grantableEntitlementCodes?.includes(code))) } }).catch(() => { if (!controller.signal.aborted) setError(true) }), 250)
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [operationsApi, targetId, query])
  useEffect(() => {
    const normalizedQuery = browseQuery.trim()
    if (!browseOpen || !targetId || normalizedQuery.length === 1) { setBrowseCandidates(null); return }
    const controller = new AbortController()
    setBrowseLoading(true)
    setBrowseCandidates(null)
    const timeout = window.setTimeout(() => operationsApi.listChurchUnitAccountCandidates(targetId, normalizedQuery, browsePage, controller.signal).then(value => { if (!controller.signal.aborted) { setBrowseCandidates(value); setGrantableCodes(value.grantableEntitlementCodes ?? []); setAdmissionCodes(current => current.filter(code => value.grantableEntitlementCodes?.includes(code))) } }).catch(() => { if (!controller.signal.aborted) setError(true) }).finally(() => { if (!controller.signal.aborted) setBrowseLoading(false) }), normalizedQuery ? 250 : 0)
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [browseOpen, browsePage, browseQuery, operationsApi, targetId])
  function toggleAccount(candidate: JoinCandidatePage['items'][number]) {
    if (saving || candidate.state !== 'available') return
    setSelected((current) => current.some((item) => item.accountUserId === candidate.account.accountUserId)
      ? current.filter((item) => item.accountUserId !== candidate.account.accountUserId)
      : current.length < MAX_SELECTED_ACCOUNTS ? [...current, candidate.account] : current)
  }
  async function submit() {
    if (saving || !targetId || !selected.length) return
    const accounts = [...selected]
    const accountIds = accounts.map(item => item.accountUserId)
    const codes = [...admissionCodes].sort()
    const signature = JSON.stringify([targetId, accountIds, codes])
    const key = attemptKeys.current.get(signature) ?? crypto.randomUUID()
    attemptKeys.current.set(signature, key)
    setSaving(true); setError(false)
    try {
      const response = codes.length
        ? await operationsApi.admitChurchUnitMembers(targetId, accountIds, key, codes)
        : await operationsApi.admitChurchUnitMembers(targetId, accountIds, key)
      if (response.length !== accounts.length || new Set(response.map(item => item.index)).size !== accounts.length || response.some(item => item.index < 0 || item.index >= accounts.length)) throw new Error('Incomplete admission result')
      attemptKeys.current.delete(signature)
      setResults(response.map((item) => `${accounts[item.index]?.displayName || accounts[item.index]?.email || accounts[item.index]?.accountUserId}: ${item.status === 'completed' ? labels.done : item.error || labels.failed}`))
      setSelected(response.filter((item) => item.status !== 'completed').map((item) => accounts[item.index]))
      if (response.every((item) => item.status === 'completed')) {
        setAdmissionCodes([]); setSavedTarget(targetId)
        if (orgUnitId) unsaved.allowNavigation(() => navigate(`/memberships/organization-units/${orgUnitId}`, { replace: true }))
      }
    } catch { setError(true) } finally { setSaving(false) }
  }
  if (orgUnitId && unitsLoaded && !canManageContextualTarget) return <Navigate replace to="/memberships/organization-units" />
  return <section className="page-stack member-create-page">
    <header className="editor-page-header"><Link aria-label={labels.back} className="hhc-button hhc-button--ghost hhc-button--md" to={orgUnitId ? `/memberships/organization-units/${orgUnitId}` : '/memberships'}><ArrowLeft size={17} aria-hidden="true" />{labels.back}</Link><h1 className="editor-page-title">{labels.title}</h1><div className="editor-header-actions"><Button aria-label={labels.save} isDisabled={!selected.length || saving} onPress={() => void submit()}><Save size={16} aria-hidden="true" />{labels.save}</Button></div></header>
    {error ? <p className="error-notice" role="alert">{labels.error}</p> : null}
    <fieldset className="operations-editor-card" disabled={saving}>{orgUnitId ? contextualTarget ? <p className="member-create-target">{labels.target}：<strong>{contextualTarget.name}</strong></p> : null : <><Select isDisabled={saving} label={labels.church} items={churches.map((unit) => ({ id: unit.id, label: unit.name }))} selectedKey={churchId} onSelectionChange={(key) => { if (String(key) !== churchId) unsaved.confirmDiscard(() => { setChurchId(String(key)); setAffiliationId(''); setSelected([]); setBrowsePage(1) }, selected.length > 0 || admissionCodes.length > 0) }} />
      <SearchableSelect label={labels.affiliation} placeholder={units.find((unit) => unit.id === affiliationId)?.name ?? labels.none} inputValue={affiliationQuery} onInputChange={setAffiliationQuery} emptyText="—" loadingText="…" items={[...(globalManage || canManageRoster(scoped, churchId, units) ? [{ id: 'church-only', label: labels.none, section: 'selected' as const }] : []), ...affiliations.map((unit) => ({ id: unit.id, label: unit.name, section: 'selected' as const }))]} onSelectionChange={(id) => { if (saving) return; const next = id === 'church-only' ? '' : id; if (next !== affiliationId) unsaved.confirmDiscard(() => { setAffiliationId(next); setSelected([]); setBrowsePage(1) }, selected.length > 0 || admissionCodes.length > 0) }} />
      {!targetId && churchId ? <p className="muted-copy">{labels.chooseAffiliation}</p> : null}</>}
      <div className="organization-account-selector"><SearchableSelect label={labels.account} placeholder={labels.search} inputValue={query} onInputChange={setQuery} emptyText={query.trim().length === 1 ? labels.searchHint : labels.empty} loadingText={labels.loading} isLoading={Boolean(targetId) && query.trim().length >= 2 && !candidates} items={selected.length >= MAX_SELECTED_ACCOUNTS ? [] : (candidates?.items ?? []).filter((item) => !selected.some((account) => account.accountUserId === item.account.accountUserId)).map((item) => ({ id: item.account.accountUserId, label: item.account.displayName || item.account.email, description: `${item.account.email}${item.state === 'already_joined' ? ` · ${labels.already}` : ''}`, section: 'user' as const, isDisabled: item.state !== 'available' }))} sectionLabels={{ user: labels.account }} onSelectionChange={(id) => { if (saving) return; const candidate = candidates?.items.find((item) => item.account.accountUserId === id); if (candidate) toggleAccount(candidate); setQuery(''); setCandidates(null) }} /><Button className="account-list-button" isDisabled={saving || !targetId} variant="outline" onPress={() => { setBrowseQuery(''); setBrowsePage(1); setBrowseOpen(true) }}>{labels.browse}</Button></div>
      {selected.length ? <ul aria-label={labels.selected} className="member-selected-accounts">{selected.map((account) => <li key={account.accountUserId}><span><strong>{account.displayName || account.email}</strong><small>{account.email}</small></span><Button aria-label={`${labels.remove} ${account.displayName || account.email}`} size="sm" isDisabled={saving} type="button" variant="ghost" onPress={() => setSelected((current) => current.filter((item) => item.accountUserId !== account.accountUserId))}><X size={16} aria-hidden="true" /></Button></li>)}</ul> : null}
      {grantableCodes.length ? <fieldset className="membership-admission-options" disabled={saving}>
        <legend>{labels.admissionEntitlements}</legend><p className="muted-copy">{labels.admissionEntitlementsHint}</p>
        {entitlementCodes.filter(code => grantableCodes.includes(code)).map(code => <Switch key={code} label={labels.grantLabels[entitlementCodes.indexOf(code)]} isSelected={admissionCodes.includes(code)} isDisabled={saving}
          onChange={checked => setAdmissionCodes(current => checked ? [...current, code] : current.filter(value => value !== code))} />)}
      </fieldset> : null}
    </fieldset>
    <Dialog isOpen={browseOpen} onOpenChange={open => { if (!saving) setBrowseOpen(open) }} title={labels.browse} closeLabel={labels.back}>
      <div className="account-list-dialog">
        <Field isDisabled={saving} label={labels.search} value={browseQuery} onChange={(value) => { setBrowseQuery(value); setBrowsePage(1) }} />
        {browseQuery.trim().length === 1 ? <p className="notice">{labels.searchHint}</p> : null}
        <DataTableFrame footer={<PaginationBar countLabel={labels.page.replace('{page}', String(browsePage))} page={browsePage} totalPages={browsePage + Number(Boolean(browseCandidates?.nextPage))} onPageChange={page => { if (!saving) setBrowsePage(page) }} labels={{ previous: labels.previous, next: labels.next }} />}>
          <table className="data-table" aria-busy={browseLoading}>
            <thead><tr><th data-sort-excluded="detail"><span className="sr-only">{labels.selected}</span></th><th data-sort-excluded="detail">{labels.name}</th><th data-sort-excluded="detail">{labels.email}</th><th data-sort-excluded="detail">{labels.status}</th></tr></thead>
            <tbody>{(browseCandidates?.items ?? []).map((candidate) => { const accountName = candidate.account.displayName || candidate.account.email; const checked = selected.some((item) => item.accountUserId === candidate.account.accountUserId); return <tr key={candidate.account.accountUserId}><td><input aria-label={accountName} checked={checked} disabled={saving || candidate.state !== 'available' || (!checked && selected.length >= MAX_SELECTED_ACCOUNTS)} type="checkbox" onChange={() => toggleAccount(candidate)} /></td><td data-column-kind="primary"><strong>{accountName}</strong></td><td>{candidate.account.email}</td><td>{candidate.state === 'available' ? labels.available : labels.already}</td></tr>})}{!browseLoading && browseCandidates && !browseCandidates.items.length ? <tr><td className="empty-table-cell" colSpan={4}>{labels.empty}</td></tr> : null}</tbody>
          </table>
        </DataTableFrame>
        <div className="modal-actions"><Button isDisabled={saving} onPress={() => setBrowseOpen(false)}>{labels.close}</Button></div>
      </div>
    </Dialog>
    {results.length ? <ul role="status">{results.map((item) => <li key={item}>{item}</li>)}</ul> : null}
    {unsaved.dialog}
  </section>
}

function belongsToChurch(unit: ChurchUnit, churchId: string, units: ChurchUnit[]) {
  const byId = new Map(units.map((item) => [item.id, item]))
  let current: ChurchUnit | undefined = unit
  while (current?.parentId) { if (current.parentId === churchId) return true; current = byId.get(current.parentId) }
  return false
}

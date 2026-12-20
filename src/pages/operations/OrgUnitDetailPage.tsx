import { NoFilterMatches } from '../../components/patterns/NoFilterMatches'
import { MemberFeatureGrantAction } from '../memberships/MemberFeatureGrantAction'
import { AlertDialog, Button, DataTableFrame, Dialog, Field, PaginationBar, SearchableSelect, Select, Switch } from '@hallelujahhomechurch/ui'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { listCopy } from '../../components/patterns/list-copy'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { canAssignResponsibility, canManageRoster, canManageStructure, isDescendant } from '../../lib/membership-access'
import type { ChurchUnit, MemberView, UnitResponsibility } from '../../lib/operations-api'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'
import { OrgUnitDeleteAction } from './OrgUnitDeleteAction'

type FolderType = 'all' | 'unit' | 'member' | 'responsibility'
const folderTypes: FolderType[] = ['all', 'unit', 'member', 'responsibility']
const tableCopy = {
  'zh-Hant': { email: 'Email', kind: '單位種類', unit: '單位', latestUpdate: '最新更新', searchHint: '請至少輸入兩個字搜尋會員。', searchBroad: '符合的帳號太多，請縮小搜尋範圍。', memberPage: '會員第 {page} 頁' },
  'zh-Hans': { email: 'Email', kind: '单位种类', unit: '单位', latestUpdate: '最新更新', searchHint: '请至少输入两个字搜索会员。', searchBroad: '符合的账号太多，请缩小搜索范围。', memberPage: '会员第 {page} 页' },
  en: { email: 'Email', kind: 'Unit kind', unit: 'Unit', latestUpdate: 'Latest update', searchHint: 'Enter at least two characters to search members.', searchBroad: 'Too many accounts match. Narrow the search.', memberPage: 'Member page {page}' },
  ja: { email: 'Email', kind: '組織の種類', unit: '組織', latestUpdate: '最終更新', searchHint: '会員の検索には２文字以上入力してください。', searchBroad: '該当するアカウントが多すぎます。検索を絞ってください。', memberPage: '会員 {page} ページ' },
  ko: { email: 'Email', kind: '조직 종류', unit: '조직', latestUpdate: '최근 업데이트', searchHint: '회원을 검색하려면 두 글자 이상 입력하세요.', searchBroad: '일치하는 계정이 너무 많습니다. 검색 범위를 좁히세요.', memberPage: '회원 {page}페이지' },
} as const
const copy = {
  'zh-Hant': { removeError: '無法取消此人的組織歸屬，請重新載入確認。', endMembership: '確定結束此人的 {church} 會員資格', invalidEmail: '請輸入有效的 Email。', nameSaveFailed: '名稱儲存失敗，已重新載入目前資料。', responsibilitySaveFailed: '負責人儲存失敗，已重新載入已確認的資料。', church: '教會', scope: '管理範圍', type: '類型', all: '全部', addMember: '會員', addUnit: '單位', edit: '編輯', searchAccount: '搜尋 HHC 帳號', join: '加入會員', completed: '已加入', failed: '加入失敗', searchFailed: '搜尋帳號失敗', previous: '上一頁', next: '下一頁', already: '已在此單位', transfer: '需轉移教會', back: '返回', family: '家族', small_group: '小家', fellowship: '團契', member: '會員', responsibility: '負責人', name: '名稱', parent: '上層單位', people: '負責人', status: '狀態', active: '使用中', archived: '已封存', empty: '目前沒有資料。', assign: '指派負責人', target: '組織單位', manage: '單位設定', save: '儲存', archive: '封存', restore: '還原', delete: '永久刪除', deleteHelp: '只有從未使用、沒有歷史關聯的單位可以永久刪除。', revoke: '撤銷', cancel: '取消', actions: '操作', loadError: '無法載入組織單位。', retry: '重試' },
  'zh-Hans': { removeError: '无法取消此人的组织归属，请重新加载确认。', endMembership: '确定结束此人的 {church} 会员资格', invalidEmail: '请输入有效的 Email。', nameSaveFailed: '名称保存失败，已重新加载当前资料。', responsibilitySaveFailed: '负责人保存失败，已重新加载已确认的资料。', church: '教会', scope: '管理范围', type: '类型', all: '全部', addMember: '会员', addUnit: '单位', edit: '编辑', searchAccount: '搜索 HHC 账号', join: '加入会员', completed: '已加入', failed: '加入失败', searchFailed: '搜索账号失败', previous: '上一页', next: '下一页', already: '已在此单位', transfer: '需要转移教会', back: '返回', family: '家族', small_group: '小家', fellowship: '团契', member: '会员', responsibility: '负责人', name: '名称', parent: '上层单位', people: '负责人', status: '状态', active: '使用中', archived: '已封存', empty: '目前没有资料。', assign: '指派负责人', target: '组织单位', manage: '单位设置', save: '保存', archive: '封存', restore: '还原', delete: '永久删除', deleteHelp: '只有从未使用、没有历史关联的单位可以永久删除。', revoke: '撤销', cancel: '取消', actions: '操作', loadError: '无法加载组织单位。', retry: '重试' },
  en: { removeError: 'Could not remove this affiliation. Reload to check.', endMembership: 'End this person’s {church} membership?', invalidEmail: 'Enter a valid Email address.', nameSaveFailed: 'Could not save the name. Current data has been reloaded.', responsibilitySaveFailed: 'Could not save responsible people. Confirmed data has been reloaded.', church: 'Church', scope: 'Managed units', type: 'Type', all: 'All', addMember: 'Member', addUnit: 'Unit', edit: 'Edit', searchAccount: 'Search HHC accounts', join: 'Add members', completed: 'Added', failed: 'Failed', searchFailed: 'Could not search accounts', previous: 'Previous', next: 'Next', already: 'Already in unit', transfer: 'Church transfer required', back: 'Back', family: 'Families', small_group: 'Small groups', fellowship: 'Fellowships', member: 'Members', responsibility: 'Responsible person', name: 'Name', parent: 'Parent', people: 'Responsible people', status: 'Status', active: 'Active', archived: 'Archived', empty: 'No items in this view.', assign: 'Assign responsible person', target: 'Organization unit', manage: 'Unit settings', save: 'Save', archive: 'Archive', restore: 'Restore', delete: 'Permanently delete', deleteHelp: 'Only a never-used unit with no historical dependencies can be permanently deleted.', revoke: 'Revoke', cancel: 'Cancel', actions: 'Actions', loadError: 'Unable to load organization unit.', retry: 'Retry' },
  ja: { removeError: 'この所属を解除できませんでした。もう一度お試しください。', endMembership: 'この人の {church} 会員資格を終了しますか？', invalidEmail: '有効な Email を入力してください。', nameSaveFailed: '名前を保存できませんでした。現在のデータを再読み込みしました。', responsibilitySaveFailed: '担当者を保存できませんでした。確認済みのデータを再読み込みしました。', church: '教会', scope: '管理範囲', type: '種類', all: 'すべて', addMember: '会員', addUnit: '組織', edit: '編集', searchAccount: 'HHC アカウントを検索', join: '会員を追加', completed: '追加済み', failed: '失敗', searchFailed: 'アカウントを検索できませんでした', previous: '前へ', next: '次へ', already: '所属済み', transfer: '教会の移籍が必要', back: '戻る', family: '家族', small_group: '小グループ', fellowship: '団契', member: '会員', responsibility: '担当者', name: '名前', parent: '上位組織', people: '担当者', status: '状態', active: '使用中', archived: 'アーカイブ済み', empty: 'データはありません。', assign: '担当者を割り当て', target: '組織単位', manage: '組織設定', save: '保存', archive: 'アーカイブ', restore: '復元', delete: '完全に削除', deleteHelp: '使用履歴や関連データがない組織だけ完全に削除できます。', revoke: '解除', cancel: '取消', actions: '操作', loadError: '組織単位を読み込めません。', retry: '再試行' },
  ko: { removeError: '이 소속을 해제하지 못했습니다. 다시 시도하세요.', endMembership: '이 사람의 {church} 회원 자격을 종료할까요?', invalidEmail: '올바른 Email 주소를 입력하세요.', nameSaveFailed: '이름을 저장하지 못했습니다. 현재 데이터를 다시 불러왔습니다.', responsibilitySaveFailed: '담당자를 저장하지 못했습니다. 확인된 데이터를 다시 불러왔습니다.', church: '교회', scope: '관리 범위', type: '유형', all: '전체', addMember: '회원', addUnit: '조직', edit: '편집', searchAccount: 'HHC 계정 검색', join: '회원 추가', completed: '추가됨', failed: '실패', searchFailed: '계정을 검색하지 못했습니다', previous: '이전', next: '다음', already: '이미 소속됨', transfer: '교회 이전 필요', back: '뒤로', family: '가족', small_group: '소그룹', fellowship: '교제 모임', member: '회원', responsibility: '담당자', name: '이름', parent: '상위 조직', people: '담당자', status: '상태', active: '사용 중', archived: '보관됨', empty: '데이터가 없습니다.', assign: '담당자 지정', target: '조직 단위', manage: '조직 설정', save: '저장', archive: '보관', restore: '복원', delete: '영구 삭제', deleteHelp: '사용 기록이나 관련 데이터가 없는 조직만 영구 삭제할 수 있습니다.', revoke: '해제', cancel: '취소', actions: '작업', loadError: '조직 단위를 불러올 수 없습니다.', retry: '다시 시도' },
} as const

const grantCodes: ChurchUnit['grantableEntitlementCodes'] = ['bulletin.general.zh-Hant.access', 'bulletin.general.zh-Hans.access', 'bulletin.general.en.access', 'video.meeting-recordings.access']
const policyCopy = {
 'zh-Hant': {title:'可授予項目',help:'未自訂的下級沿用上級；既有成員授權不會自動撤銷。', inheritPolicy: '沿用上級設定',effective:'有效授予項目',empty:'目前沒有可授予項目。',items:['繁體週報下載','簡體週報下載','英語週報下載','影音專區觀看']},
 'zh-Hans': {title:'可授予项目',help:'未自定义的下级沿用上级；现有成员授权不会自动撤销。', inheritPolicy: '沿用上级设置',effective:'有效授予项目',empty:'目前没有可授予项目。',items:['繁体周报下载','简体周报下载','英语周报下载','影音专区观看']},
 en: {title:'Grantable access',help:'Unconfigured children inherit their parent; existing member access is not automatically revoked.', inheritPolicy: 'Inherit from parent',effective:'Effective grantable access',empty:'No access can currently be granted.',items:['Traditional Chinese bulletin','Simplified Chinese bulletin','English bulletin','Member videos']},
 ja: {title:'付与できるアクセス',help:'未設定の下位組織は上位から継承します。既存のアクセスは自動解除されません。', inheritPolicy: '上位組織から継承',effective:'有効な付与範囲',empty:'現在付与できるアクセスはありません。',items:['繁体字週報','簡体字週報','英語週報','会員向け動画']},
 ko: {title:'부여 가능한 접근 권한',help:'설정하지 않은 하위 조직은 상위를 상속합니다. 기존 접근 권한은 자동 해제되지 않습니다.', inheritPolicy: '상위 설정 상속',effective:'유효한 부여 범위',empty:'현재 부여 가능한 권한이 없습니다.',items:['번체 중국어 주보','간체 중국어 주보','영어 주보','회원 영상']},
} as const

export function OrgUnitDetailPage() {
  const { orgUnitId = '' } = useParams()
  const { operationsAccess, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const tableLabels = tableCopy[locale]
  const searchErrorRef = useRef(tableLabels.searchBroad)
  useEffect(() => { searchErrorRef.current = tableLabels.searchBroad }, [tableLabels.searchBroad])
  const policyLabels = policyCopy[locale]
  const [searchParams, setSearchParams] = useSearchParams()
  const [root, setRoot] = useState<ChurchUnit | null>(null)
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [members, setMembers] = useState<MemberView[]>([])
  const [responsibilities, setResponsibilities] = useState<UnitResponsibility[]>([])
  const [responsibleMemberNames, setResponsibleMemberNames] = useState<Map<string, string>>(new Map())
  const [page, setPage] = useState(1)
  const [nextPage, setNextPage] = useState(0)
  const loadSequence = useRef(0)
  const [editing, setEditing] = useState(false)
  const [candidateId, setCandidateId] = useState('')
  const [candidateQuery, setCandidateQuery] = useState('')
  const [candidates, setCandidates] = useState<MemberView[]>([])
  const [candidatesLoading, setCandidatesLoading] = useState(false)
  const [candidateError, setCandidateError] = useState('')
  const [removedResponsibilityIds, setRemovedResponsibilityIds] = useState<string[]>([])
  const [draftName, setDraftName] = useState('')
  const [draftEmail, setDraftEmail] = useState('')
  const [draftParentId, setDraftParentId] = useState('')
  const [draftCodes,setDraftCodes] = useState<ChurchUnit['grantableEntitlementCodes']>([])
  const [draftInherits,setDraftInherits] = useState(false)
  const [saving,setSaving] = useState(false)
  const [error, setError] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [finalBinding, setFinalBinding] = useState<{ id: string; version: number; person: string; unit: string; church: string } | null>(null)
  const [removing, setRemoving] = useState(false)
  const [finalBindingError, setFinalBindingError] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [loading, setLoading] = useState(true)
  const q = searchParams.get('q')?.trim() ?? ''
  const requestedType = searchParams.get('type') as FolderType
  const typeFilter = folderTypes.includes(requestedType) ? requestedType : 'all'
  useEffect(() => { setPage(1); setEditing(false) }, [orgUnitId, q, typeFilter])
  useEffect(() => { setRoot(null); setMembers([]); setResponsibilities([]) }, [orgUnitId])
  const globalManage = hasPermission(profile, 'memberships:manage')
  const administrator = hasPermission(profile, '*')
  const scopedOnly = !hasPermission(profile, 'memberships:read')
  const scoped = useMemo(() => operationsAccess.status === 'available' ? { responsibilities: operationsAccess.snapshot.responsibilities, grants: operationsAccess.snapshot.orgRoles } : { responsibilities: [], grants: [] }, [operationsAccess])

  const load = useCallback(async (preserveDraft = false) => {
    const sequence = ++loadSequence.current
    setError(false); setLoading(true); setMembers([]); setNextPage(0); setSearchError(''); setFinalBinding(null)
    try {
      const [nextRoot, allUnits] = await Promise.all([operationsApi.getChurchUnit(orgUnitId), operationsApi.listChurchUnits()])
      const nextUnits = uniqueBy([nextRoot, ...allUnits], (unit) => unit.id)
      let nextSearchError = ''
      const [memberPage, nextResponsibilities] = await Promise.all([
        Array.from(q).length === 1 || typeFilter === 'unit' ? Promise.resolve({ items: [] as MemberView[], nextPage: 0 }) : operationsApi.listCurrentUnitMembers(nextRoot.id, page, q || undefined, undefined, undefined, undefined, typeFilter === 'responsibility').catch((error: unknown) => {
          if (error instanceof OperationsApiError && error.code === 'search_too_broad') { nextSearchError = searchErrorRef.current; return { items: [] as MemberView[], nextPage: 0 } }
          throw error
        }),
        operationsApi.listUnitResponsibilities({ orgUnitId: nextRoot.id, status: 'active', limit: 100 }),
      ])
      const visibleMembers = new Set(memberPage.items.map((item) => item.id))
      const extraResponsibleMembers = [...new Set(nextResponsibilities.filter((item) => item.status === 'active' && !visibleMembers.has(item.memberId)).map((item) => item.memberId))]
      const extraNames = await Promise.allSettled(extraResponsibleMembers.map((id) => operationsApi.getMember(id)))
      if (sequence !== loadSequence.current) return
      setResponsibleMemberNames(new Map(extraNames.flatMap((result, index) => result.status === 'fulfilled' ? [[extraResponsibleMembers[index], result.value.account?.displayName || result.value.account?.email || extraResponsibleMembers[index]] as const] : [])))
      setRoot(nextRoot); setUnits(nextUnits); setMembers(memberPage.items); setNextPage(memberPage.nextPage ?? 0); setResponsibilities(nextResponsibilities);
      if (!preserveDraft) { setDraftName(nextRoot.name); setDraftEmail(nextRoot.email ?? ''); setDraftParentId(nextRoot.parentId ?? ''); setDraftCodes(nextRoot.inheritsGrantableEntitlements ? nextRoot.effectiveGrantableEntitlementCodes ?? [] : nextRoot.grantableEntitlementCodes ?? []); setDraftInherits(nextRoot.inheritsGrantableEntitlements ?? false) }
      setSearchError(nextSearchError)
    } catch { if (sequence === loadSequence.current) setError(true) } finally { if (sequence === loadSequence.current) setLoading(false) }
  }, [operationsApi, orgUnitId, page, q, typeFilter])
  useEffect(() => { void load() }, [load])

  const directUnits = root ? units.filter((unit) => unit.parentId === root.id) : []
  const responsibilityTargets = root && canAssignResponsibility(administrator, globalManage, scoped, root.id, units) ? [root] : []
  const canLoadCandidates = responsibilityTargets.length > 0
  useEffect(() => {
    const normalizedQuery = candidateQuery.trim()
    if (!canLoadCandidates || !editing || normalizedQuery.length === 1) { setCandidates([]); setCandidatesLoading(false); return }
    const controller = new AbortController()
    setCandidatesLoading(true); setCandidateError('')
    const timeout = window.setTimeout(() => operationsApi.listChurchUnitMemberCandidates(orgUnitId, normalizedQuery || undefined, controller.signal).then(setCandidates).catch((error: unknown) => {
      if (controller.signal.aborted) return
      setCandidates([])
      setCandidateError(error instanceof OperationsApiError && error.code === 'search_too_broad' ? tableLabels.searchBroad : labels.searchFailed)
    }).finally(() => { if (!controller.signal.aborted) setCandidatesLoading(false) }), normalizedQuery ? 250 : 0)
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [candidateQuery, canLoadCandidates, editing, labels.searchFailed, operationsApi, orgUnitId, tableLabels.searchBroad])
  const memberNames = useMemo(() => new Map([...responsibleMemberNames, ...members.map((member) => [member.id, member.account?.displayName || member.account?.email || member.id] as const)]), [members, responsibleMemberNames])
  const activeResponsibilities = responsibilities.filter((item) => item.status === 'active')
  const selectedCandidate = candidates.find((item) => item.id === candidateId)
  const unitVisible = typeFilter === 'all' || typeFilter === 'unit'
  const unitRows = unitVisible ? directUnits.filter((unit) => matches(unit.name, q, locale)) : []
  const memberRows = members
  const canEdit = root ? canManageStructure(administrator, globalManage, scoped, root, units) : false
  const canEditPolicy = Boolean(root && typeof root.inheritsGrantableEntitlements === 'boolean' && Array.isArray(root.grantableEntitlementCodes) && (administrator || globalManage || scoped.responsibilities.some(({orgUnit}) => isDescendant(root.id,orgUnit.id,units))))
  const parentPolicy = units.find(unit=>unit.id===draftParentId)?.effectiveGrantableEntitlementCodes ?? (root?.inheritsGrantableEntitlements && draftParentId === root.parentId ? root.effectiveGrantableEntitlementCodes : [])
  const previewPolicy = draftInherits ? parentPolicy : draftCodes
  const policyChanged = Boolean(root && canEditPolicy && (draftInherits !== root.inheritsGrantableEntitlements || (!draftInherits && JSON.stringify(draftCodes) !== JSON.stringify(root.grantableEntitlementCodes))))
  const canAddMember = root?.status === 'active' && (globalManage || administrator || canManageRoster(scoped, root.id, units))
  const canAddUnit = root?.status === 'active' && (root.kind === 'church' || root.kind === 'family') && (administrator || globalManage || scoped.grants.some((item) => item.role === 'church_membership_manager' && (item.orgUnit.id === root.id || isDescendant(root.id, item.orgUnit.id, units))))
  const churchId = root ? churchFor(root.id, units) : ''
  const parentOptions = root?.kind === 'small_group' ? units.filter((unit) => unit.id !== root.id && unit.status === 'active' && (unit.kind === 'church' || unit.kind === 'family') && churchFor(unit.id, units) === churchId) : []

  const draftDirty = Boolean(editing && root && (draftName !== root.name || draftEmail !== (root.email ?? '') || draftParentId !== (root.parentId ?? '') || policyChanged || candidateId || removedResponsibilityIds.length))
  const unsaved = useUnsavedChanges(draftDirty)
  function closeEditor() { unsaved.confirmDiscard(() => { setEditing(false); setCandidateId(''); setCandidateQuery(''); setRemovedResponsibilityIds([]) }, draftDirty) }

  async function saveUnit() {
    if (!root || !draftName.trim()) return
    if (draftEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draftEmail.trim())) { setSaveError(labels.invalidEmail); return }
    if (saving) return
    setSaving(true)
    setSaveError('')
    let stage: 'name' | 'responsibility' = 'name'
    try {
      if (policyChanged || draftName.trim() !== root.name || draftEmail.trim() !== (root.email ?? '') || draftParentId !== (root.parentId ?? '')) await operationsApi.updateChurchUnit(root.id, root.version, { kind: root.kind, name: draftName.trim(), ...(policyChanged ? {inheritsGrantableEntitlements:draftInherits,...(!draftInherits ? {grantableEntitlementCodes:draftCodes} : {})} : {}), ...(draftEmail.trim() ? { email: draftEmail.trim() } : {}), ...(root.description ? { description: root.description } : {}), ...(draftParentId ? { parentId: draftParentId } : {}) })
      stage = 'responsibility'
      for (const item of activeResponsibilities.filter((item) => removedResponsibilityIds.includes(item.id))) await operationsApi.revokeUnitResponsibility(item.id, item.version)
      if (candidateId) await operationsApi.createUnitResponsibility({ memberId: candidateId, orgUnitId: root.id }, crypto.randomUUID())
      await load(); setEditing(false); setRemovedResponsibilityIds([]); setCandidateId(''); setCandidateQuery('')
    } catch { setSaveError(stage === 'name' ? labels.nameSaveFailed : labels.responsibilitySaveFailed); await load(true) } finally {setSaving(false)}
  }
  async function changeStatus(action: 'archive' | 'restore') {
    if (!root) return
    try { await operationsApi.setChurchUnitStatus(root.id, root.version, action); await load(true) }
    catch { setError(true) }
  }
  async function removeMemberBinding(member: MemberView) {
    if (!root || root.id !== orgUnitId || removing) return
    const sequence = loadSequence.current
    setRemoving(true)
    try {
      const binding = (await operationsApi.listOrgMemberships({ memberId: member.id, orgUnitId: orgUnitId, limit: 1 })).find((item) => !item.removedAt)
      if (!binding || sequence !== loadSequence.current) return
      try { await operationsApi.removeOrgMembership(binding.id, binding.version, false); if (sequence === loadSequence.current) await load() }
      catch (error) {
        if (sequence !== loadSequence.current) return
        if (error instanceof OperationsApiError && error.status === 409 && error.code === 'last_binding_requires_membership_end') {
          setFinalBinding({
            id: binding.id, version: binding.version,
            person: member.account?.displayName || member.account?.email || labels.member,
            unit: root.name, church: units.find(unit => unit.id === churchId)?.name ?? labels.church,
          })
          setFinalBindingError(false)
          return
        }
        throw error
      }
    } catch { if (sequence === loadSequence.current) setError(true) }
    finally { setRemoving(false) }
  }
  async function endMembership() {
    if (!finalBinding || removing || finalBindingError) return
    const sequence = loadSequence.current
    setRemoving(true)
    try {
      await operationsApi.removeOrgMembership(finalBinding.id, finalBinding.version, true)
      if (sequence === loadSequence.current) await load()
    } catch { if (sequence === loadSequence.current) setFinalBindingError(true) }
    finally { setRemoving(false) }
  }
  function selectType(value: FolderType) {
    const next = new URLSearchParams(searchParams)
    if (value === 'all') next.delete('type'); else next.set('type', value)
    setSearchParams(next, { replace: true })
  }

  const memberVisible = typeFilter !== 'unit'
  const breadcrumbs: { id: string; name: string }[] = [{ id: '', name: scopedOnly ? labels.scope : labels.church }]
  let ancestor = root
  const ancestors: ChurchUnit[] = []
  while (ancestor) { ancestors.unshift(ancestor); ancestor = units.find((unit) => unit.id === ancestor?.parentId) ?? null }
  const firstManaged = scopedOnly ? ancestors.findIndex((unit) => [...scoped.responsibilities, ...scoped.grants].some((assignment) => assignment.orgUnit.id === unit.id)) : 0
  breadcrumbs.push(...ancestors.slice(firstManaged < 0 && scopedOnly ? -1 : firstManaged).map((unit) => ({ id: unit.id, name: unit.name })))
  const visibleBreadcrumbs = breadcrumbs.slice(-3)
  const memberReturnTo = `/memberships/organization-units/${orgUnitId}`
  const memberPageLabel = tableLabels.memberPage.replace('{page}', String(page))
  const tableFooter = memberVisible
    ? <PaginationBar countLabel={memberPageLabel} page={page} totalPages={page + Number(Boolean(nextPage))} onPageChange={setPage} labels={{ previous: labels.previous, next: labels.next }} />
    : <div className="table-static-footer">{unitRows.length} {tableLabels.unit}</div>
  return <section className="page-stack cms-list-page organization-unit-detail-page">
    <header className="organization-folder-header">
      <div className="organization-folder-title"><nav aria-label={labels.parent} className="organization-breadcrumb">{visibleBreadcrumbs.map((crumb, index) => <span className={visibleBreadcrumbs.length === 3 && index === 0 ? 'breadcrumb-desktop-only' : undefined} key={crumb.id || 'root'}>{index ? <span aria-hidden="true" className="breadcrumb-separator">›</span> : null}{index === visibleBreadcrumbs.length - 1 ? <span aria-current="page">{crumb.name}</span> : <Link to={crumb.id ? `/memberships/organization-units/${crumb.id}` : '/memberships/organization-units'}>{crumb.name}</Link>}</span>)}</nav>{activeResponsibilities.length ? <p className="organization-leaders">{labels.people}：{activeResponsibilities.map((item) => memberNames.get(item.memberId) ?? item.memberId).join('、')}</p> : null}</div>
      <div className="organization-folder-actions">
        <Select hideLabel label={labels.type} items={folderTypes.map((value) => ({ id: value, label: value === 'unit' ? tableLabels.unit : labels[value] }))} selectedKey={folderTypes.includes(typeFilter) ? typeFilter : 'all'} onSelectionChange={(key) => selectType(String(key) as FolderType)} />
        {canEdit || canEditPolicy || responsibilityTargets.length ? <Button aria-label={labels.manage} variant="outline" onPress={() => unsaved.confirmDiscard(() => { setDraftName(root?.name ?? ''); setDraftEmail(root?.email ?? ''); setDraftParentId(root?.parentId ?? ''); setDraftCodes(root?.inheritsGrantableEntitlements ? root.effectiveGrantableEntitlementCodes ?? [] : root?.grantableEntitlementCodes ?? []); setDraftInherits(root?.inheritsGrantableEntitlements ?? false); setSaveError(''); setEditing(true) })}><Pencil size={16} aria-hidden="true" /></Button> : null}
        {root?.kind === 'church' ? <MemberFeatureGrantAction churchId={root.id} /> : null}
        {canAddMember ? <Link className="hhc-button hhc-button--primary hhc-button--md" to={`/memberships/organization-units/${orgUnitId}/members/new`}><Plus size={16} aria-hidden="true" />{labels.addMember}</Link> : null}
        {canAddUnit ? <Link className="hhc-button hhc-button--primary hhc-button--md" to={`/memberships/organization-units/new?parentId=${root?.id}`}><Plus size={16} aria-hidden="true" />{labels.addUnit}</Link> : null}
      </div>
    </header>
    {error ? <div className="error-notice" role="alert"><span>{labels.loadError}</span><Button size="sm" variant="outline" onPress={() => unsaved.confirmDiscard(() => void load())}>{labels.retry}</Button></div> : null}
    {searchError ? <p className="error-notice" role="alert">{searchError}</p> : null}
    {q && Array.from(q).length === 1 && memberVisible ? <p className="notice" role="status">{tableLabels.searchHint}</p> : null}
    <DataTableFrame className="cms-list-frame" footer={tableFooter}>
    <table className="data-table organization-units-table" aria-busy={loading}><thead><tr><th data-sort-excluded="organization-order">{labels.name}</th><th data-sort-excluded="organization-order">{tableLabels.email}</th><th data-sort-excluded="organization-order">{labels.type}</th><th data-sort-excluded="organization-order">{tableLabels.kind}</th><th data-sort-excluded="organization-order">{tableLabels.latestUpdate}</th><th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>
      {unitVisible ? unitRows.map((unit) => <tr key={unit.id}><td data-column-kind="primary"><Link to={`/memberships/organization-units/${unit.id}`}><strong>{unit.name}</strong></Link></td><td>{unit.email ?? ''}</td><td>{tableLabels.unit}</td><td>{labels[unit.kind]}</td><td>{formatUpdatedAt(unit.updatedAt, locale)}</td><td className="data-table-actions"><div className="table-row-actions"><Link aria-label={`${labels.edit} ${unit.name}`} className="table-icon-action" to={`/memberships/organization-units/${unit.id}`}><Pencil size={16} aria-hidden="true" /></Link><OrgUnitDeleteAction unit={unit} allowed={canManageStructure(administrator, globalManage, scoped, unit, units)} onDeleted={load} /></div></td></tr>) : null}
      {memberVisible ? memberRows.map((member) => { const name = member.account?.displayName || member.account?.email || member.id; return <tr key={member.id}><td data-column-kind="primary"><strong>{name}</strong></td><td>{member.account?.email ?? ''}</td><td>{member.isResponsible === true ? labels.responsibility : labels.member}</td><td></td><td>{formatUpdatedAt(member.updatedAt, locale)}</td><td className="data-table-actions"><div className="table-row-actions"><Link aria-label={`${labels.edit} ${name}`} className="table-icon-action" to={`/memberships/${member.id}?returnTo=${encodeURIComponent(memberReturnTo)}`}><Pencil size={16} aria-hidden="true" /></Link>{!member.isResponsible && root && (globalManage || administrator || canManageRoster(scoped, root.id, units)) ? <Button aria-label={`${labels.revoke} ${name}`} className="table-icon-action table-icon-action--danger" size="sm" variant="ghost" isDisabled={removing} onPress={() => void removeMemberBinding(member)}><Trash2 size={16} aria-hidden="true" /></Button> : null}</div></td></tr> }) : null}
      {!error && !searchError && !(memberVisible && Array.from(q).length === 1) && !loading && !(unitVisible && unitRows.length) && !(memberVisible && memberRows.length) ? <tr><td className="empty-table-cell" colSpan={6}>{q ? <NoFilterMatches filters={['q']} /> : labels.empty}</td></tr> : null}
    </tbody></table>
    </DataTableFrame>
    <Dialog isOpen={editing} onOpenChange={open=>{if (!saving) { if (open) setEditing(true); else closeEditor() }}} title={labels.manage} closeLabel={labels.cancel}><div className="organization-settings-dialog">
      {canEdit ? <><Field isRequired label={labels.name} value={draftName} onChange={setDraftName} /><Field label={tableLabels.email} type="email" value={draftEmail} onChange={setDraftEmail} />{root?.kind === 'small_group' ? <Select label={labels.parent} items={parentOptions.map((unit) => ({ id: unit.id, label: unit.name }))} selectedKey={draftParentId} onSelectionChange={(key) => setDraftParentId(String(key))} /> : null}</> : null}
      {Array.isArray(root?.grantableEntitlementCodes) ? <fieldset disabled={saving} className="organization-responsibility-editor"><legend>{policyLabels.title}</legend><p className="muted-copy">{policyLabels.help}</p>
        {root.parentId ? <Switch label={policyLabels.inheritPolicy} isSelected={draftInherits} isDisabled={saving || !canEditPolicy} onChange={setDraftInherits} /> : null}
        {grantCodes.map((code,index)=><Switch key={code} label={policyLabels.items[index]} isSelected={previewPolicy.includes(code)} isDisabled={saving || !canEditPolicy || draftInherits} onChange={selected=>setDraftCodes(current=>selected?[...current,code]:current.filter(value=>value!==code))} />)}
      </fieldset> : null}
      {responsibilityTargets.length ? <div className="organization-responsibility-editor"><SearchableSelect label={labels.member} placeholder={candidateId ? selectedCandidate?.account?.displayName || selectedCandidate?.account?.email || candidateId : labels.assign} inputValue={candidateQuery} onInputChange={setCandidateQuery} emptyText={candidateQuery.trim().length === 1 ? tableLabels.searchHint : candidateError || '—'} loadingText="…" isLoading={candidatesLoading} items={candidates.filter((member) => !activeResponsibilities.some((item) => item.memberId === member.id)).map((member) => ({ id: member.id, label: member.account?.displayName || member.account?.email || member.id, description: member.account?.email, section: 'user' as const }))} onSelectionChange={setCandidateId} /></div> : null}
      <div className="responsibility-chips">{activeResponsibilities.map((item) => <label key={item.id}><input type="checkbox" checked={!removedResponsibilityIds.includes(item.id)} onChange={() => setRemovedResponsibilityIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} />{memberNames.get(item.memberId) ?? item.memberId}</label>)}</div>
      {saveError ? <p className="error-notice" role="alert">{saveError}</p> : null}
      <div className="modal-actions"><Button variant="outline" isDisabled={saving} onPress={closeEditor}>{labels.cancel}</Button><Button isDisabled={saving || !draftName.trim()} onPress={() => void saveUnit()}>{labels.save}</Button></div>
      {canEdit && root ? <div className="organization-dialog-danger">{root.status === 'active' ? <AlertDialog trigger={<Button variant="secondary"><Archive size={16} aria-hidden="true" />{labels.archive}</Button>} title={labels.archive} description={root.name} confirmLabel={labels.archive} cancelLabel={labels.cancel} onConfirm={() => changeStatus('archive')} /> : <Button variant="secondary" onPress={() => void changeStatus('restore')}><ArchiveRestore size={16} aria-hidden="true" />{labels.restore}</Button>}</div> : null}
    </div></Dialog>
    <Dialog isOpen={Boolean(finalBinding)} onOpenChange={(open) => { if (!open && !removing) setFinalBinding(null) }} title={labels.revoke} closeLabel={labels.cancel}><div className="organization-delete-dialog"><strong>{finalBinding?.person} · {finalBinding?.unit}</strong><p>{labels.endMembership.replace('{church}', finalBinding?.church ?? labels.church)}</p>{finalBindingError ? <p className="error-notice" role="alert">{labels.removeError}</p> : null}<div className="modal-actions"><Button variant="outline" isDisabled={removing} onPress={() => setFinalBinding(null)}>{labels.cancel}</Button><Button variant="danger" isDisabled={removing || finalBindingError} onPress={() => void endMembership()}>{listCopy[locale].end}</Button></div></div></Dialog>
    {unsaved.dialog}
  </section>
}

function matches(value: string, query: string, locale: string) { return !query || value.toLocaleLowerCase(locale).includes(query.toLocaleLowerCase(locale)) }
function formatUpdatedAt(value: string | undefined, locale: string) { return value ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—' }
function uniqueBy<T>(items: T[], key: (item: T) => string) { return [...new Map(items.map((item) => [key(item), item])).values()] }
function churchFor(unitId: string, units: ChurchUnit[]) { const byId = new Map(units.map((unit) => [unit.id, unit])); let current = byId.get(unitId); while (current?.parentId) current = byId.get(current.parentId); return current?.kind === 'church' ? current.id : '' }

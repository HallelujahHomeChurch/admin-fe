import { Button, DataTableFrame, Dialog, Field, PaginationBar, Select, StatusBadge } from '@hallelujahhomechurch/ui'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { EntitlementBatch, EntitlementBatchCode, EntitlementBatchItemPage, EntitlementBatchOptions, EntitlementBatchPreviewInput, MemberView } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const entitlementBatchTitle = { 'zh-Hant': '批次功能授權', 'zh-Hans': '批次功能授权', en: 'Batch feature access', ja: '機能の一括付与', ko: '기능 일괄 부여' }
const copy = {
  en: { capacity: 'A batch supports at most 10,000 members. Narrow the audience to a church or specific members.', validation: 'Review the feature, scope and member selection, then preview again.', threshold: 'Enter at least 2 characters to find members.', required: 'Choose a feature and scope, then select at least one member for an individual audience.', identityUnavailable: 'Email unavailable', selectionEmpty: 'No members selected.', exclusionsEmpty: 'No members excluded.', exclusionsHelp: 'For specific members, only selected members can be excluded.', impact: 'Access review', newGrants: 'New grants', exceptions: 'Other outcomes', zero: 'No new access will be granted. You can save this result or create a new preview.', saveZero: 'Confirm without new grants', recovery: 'Reopen a saved batch', recoveryHelp: 'Bookmark the saved batch URL after previewing. To recover here, paste the batch ID from that URL.', details: 'Batch details', title: entitlementBatchTitle.en, back: 'Memberships', audit: 'Audit', code: 'Feature', audience: 'Audience', all: 'All active members', church: 'Active members of a church', members: 'Specific members', unit: 'Management scope', churchUnit: 'Church', search: 'Find members', searchHelp: 'Search to select individuals or exclusions. Selections stay across pages; the current table is never the full audience.', selected: 'Selected members', exclusions: 'Excluded members', select: 'Select', exclude: 'Exclude', remove: 'Remove', preview: 'Preview', confirm: 'Confirm batch', grant: 'Confirm and grant', cancel: 'Cancel', continue: 'Continue pending', refresh: 'Refresh batch', newBatch: 'New preview', id: 'Batch ID', resume: 'Open batch', snapshot: 'Only this preview’s members receive access. Future members will not receive automatic access.', history: 'Results describe processing history, not current access. Later revocations remain in effect.', permission: 'You no longer have permission to view or grant this batch. Ask an administrator to review your access.', error: 'Unable to complete this request. Retry the same batch; do not create another job to recover an unknown result.', uncertain: 'The response was lost. Retry this same preview request before changing its conditions.', conflict: 'This preview changed or expired. Refresh the batch and create a new preview if needed.', cooldown: 'Too many requests. Wait 30 seconds before continuing the same batch.', unavailable: 'Member unavailable', reason: 'Reason', previous: 'Previous', next: 'Next', items: 'members', state: 'Batch status', previewState: 'Preview', confirmed: 'Confirmed', completed: 'Completed', expired: 'Expired', total: 'Total', pending: 'Pending', granted: 'Granted', alreadyGranted: 'Already granted', excluded: 'Excluded', ineligible: 'Ineligible', skippedChanged: 'Skipped after change', failed: 'Failed', limit: 'Select at most 500 individuals and 500 exclusions.', expires: 'Confirm before', executeUntil: 'Continue before', empty: 'No members to display.', loading: 'Loading…', manual: 'Source: manual assignment', reasons: ['Excluded', 'Not eligible', 'Already granted', 'Membership changed', 'Entitlement changed', 'Scope changed', 'Policy changed', 'Processing restricted', 'Member unavailable', 'Failed'], codes: ['General bulletin · Traditional Chinese', 'General bulletin · Simplified Chinese', 'General bulletin · English', 'Children’s bulletin · Traditional Chinese', 'Children’s bulletin · English', 'Meeting recordings'] },
  'zh-Hant': { capacity: '每批最多 10,000 位會員。請縮小至指定教會或個人。', validation: '請確認功能、範圍與指定會員，再重新預覽。', threshold: '請輸入至少 2 個字元搜尋會員。', required: '請選擇功能與範圍；指定個人時至少選取一位會員。', identityUnavailable: '電子郵件無法顯示', selectionEmpty: '尚未指定會員。', exclusionsEmpty: '沒有排除會員。', exclusionsHelp: '指定個人時，只能排除已指定的會員。', impact: '授權影響預覽', newGrants: '將新增授權', exceptions: '其他結果', zero: '此次不會新增授權。可儲存此結果或建立新預覽。', saveZero: '確認且不新增授權', recovery: '重新開啟已儲存的批次', recoveryHelp: '預覽後可將批次網址加入書籤。若要在此復原，請貼上該網址中的批次 ID。', details: '批次詳細資料', title: entitlementBatchTitle['zh-Hant'], back: '會員管理', audit: '稽核紀錄', code: '功能', audience: '選人方式', all: '全體有效會員', church: '指定教會有效會員', members: '指定個人', unit: '管理範圍', churchUnit: '教會', search: '搜尋會員', searchHelp: '搜尋並指定個人或排除名單。跨頁保留選擇；目前表格不代表全體對象。', selected: '指定會員', exclusions: '排除會員', select: '指定', exclude: '排除', remove: '移除', preview: '預覽', confirm: '確認批次', grant: '確認並授權', cancel: '取消', continue: '繼續待處理', refresh: '重新讀取批次', newBatch: '建立新預覽', id: '批次 ID', resume: '開啟批次', snapshot: '僅套用此次預覽的會員；未來加入者不會自動授權。', history: '結果代表處理歷史，不是目前有效權限；之後撤銷的權限仍維持撤銷。', permission: '目前沒有檢視或授權此批次的權限，請管理員確認權限。', error: '無法完成請求。請重試同一批次；結果未知時不要建立另一工作。', uncertain: '未收到回覆。請先重試同一預覽請求，再修改條件。', conflict: '預覽已變更或逾期，請重新讀取批次，必要時建立新預覽。', cooldown: '請求過多，請等候 30 秒後繼續同一批次。', unavailable: '會員資料無法顯示', reason: '原因', previous: '上一頁', next: '下一頁', items: '位會員', state: '批次狀態', previewState: '預覽', confirmed: '已確認', completed: '已完成', expired: '已逾期', total: '總數', pending: '待處理', granted: '新增授權', alreadyGranted: '已有授權', excluded: '已排除', ineligible: '不符合條件', skippedChanged: '狀態變更跳過', failed: '失敗', limit: '指定與排除名單各最多 500 人。', expires: '確認期限', executeUntil: '續跑期限', empty: '沒有可顯示的會員。', loading: '載入中…', manual: '來源：手動授權', reasons: ['已排除', '不符合條件', '已有授權', '會籍變更', '授權變更', '範圍變更', '政策變更', '處理受限', '會員資料無法顯示', '失敗'], codes: ['一般週報 · 繁體中文', '一般週報 · 簡體中文', '一般週報 · 英文', '兒童週報 · 繁體中文', '兒童週報 · 英文', '聚會錄影'] },
  'zh-Hans': { capacity: '每批最多 10,000 位会员。请缩小至指定教会或个人。', validation: '请确认功能、范围与指定会员，再重新预览。', threshold: '请输入至少 2 个字符搜索会员。', required: '请选择功能与范围；指定个人时至少选取一位会员。', identityUnavailable: '电子邮件无法显示', selectionEmpty: '尚未指定会员。', exclusionsEmpty: '没有排除会员。', exclusionsHelp: '指定个人时，只能排除已指定的会员。', impact: '授权影响预览', newGrants: '将新增授权', exceptions: '其他结果', zero: '此次不会新增授权。可保存此结果或建立新预览。', saveZero: '确认且不新增授权', recovery: '重新打开已保存的批次', recoveryHelp: '预览后可将批次网址加入书签。若要在此恢复，请贴上该网址中的批次 ID。', details: '批次详细资料', title: entitlementBatchTitle['zh-Hans'], back: '会员管理', audit: '审计记录', code: '功能', audience: '选人方式', all: '全体有效会员', church: '指定教会有效会员', members: '指定个人', unit: '管理范围', churchUnit: '教会', search: '搜索会员', searchHelp: '搜索并指定个人或排除名单。跨页保留选择；目前表格不代表全体对象。', selected: '指定会员', exclusions: '排除会员', select: '指定', exclude: '排除', remove: '移除', preview: '预览', confirm: '确认批次', grant: '确认并授权', cancel: '取消', continue: '继续待处理', refresh: '重新读取批次', newBatch: '建立新预览', id: '批次 ID', resume: '打开批次', snapshot: '仅应用此次预览的会员；未来加入者不会自动授权。', history: '结果代表处理历史，不是目前有效权限；之后撤销的权限仍维持撤销。', permission: '目前没有查看或授权此批次的权限，请管理员确认权限。', error: '无法完成请求。请重试同一批次；结果未知时不要建立另一工作。', uncertain: '未收到回复。请先重试同一预览请求，再修改条件。', conflict: '预览已变更或过期，请重新读取批次，必要时建立新预览。', cooldown: '请求过多，请等候 30 秒后继续同一批次。', unavailable: '会员资料无法显示', reason: '原因', previous: '上一页', next: '下一页', items: '位会员', state: '批次状态', previewState: '预览', confirmed: '已确认', completed: '已完成', expired: '已过期', total: '总数', pending: '待处理', granted: '新增授权', alreadyGranted: '已有授权', excluded: '已排除', ineligible: '不符合条件', skippedChanged: '状态变更跳过', failed: '失败', limit: '指定与排除名单各最多 500 人。', expires: '确认期限', executeUntil: '续跑期限', empty: '没有可显示的会员。', loading: '加载中…', manual: '来源：手动授权', reasons: ['已排除', '不符合条件', '已有授权', '会籍变更', '授权变更', '范围变更', '政策变更', '处理受限', '会员资料无法显示', '失败'], codes: ['一般周报 · 繁体中文', '一般周报 · 简体中文', '一般周报 · 英文', '儿童周报 · 繁体中文', '儿童周报 · 英文', '聚会录像'] },
  ja: { capacity: '一括処理は最大 10,000 名です。教会または個人に対象を絞ってください。', validation: '機能、範囲、会員の選択を確認し、再度プレビューしてください。', threshold: '会員検索には 2 文字以上入力してください。', required: '機能と範囲を選び、個人指定では 1 名以上選択してください。', identityUnavailable: 'メールを表示できません', selectionEmpty: '会員は未選択です。', exclusionsEmpty: '除外する会員はいません。', exclusionsHelp: '個人指定では選択済みの会員のみ除外できます。', impact: '権限付与の確認', newGrants: '新規付与', exceptions: 'その他の結果', zero: '新しい権限は付与されません。結果を保存するか、新しいプレビューを作成できます。', saveZero: '新規付与なしで確認', recovery: '保存済みの処理を開く', recoveryHelp: 'プレビュー後の URL をブックマークしてください。復元するには URL の処理 ID を入力します。', details: '処理の詳細', title: entitlementBatchTitle.ja, back: '会員管理', audit: '監査履歴', code: '機能', audience: '対象の選び方', all: '有効な全会員', church: '指定教会の有効会員', members: '個人を指定', unit: '管理範囲', churchUnit: '教会', search: '会員を検索', searchHelp: '個人と除外対象を検索します。ページを移動しても選択を保持します。表示中の表は全対象ではありません。', selected: '指定会員', exclusions: '除外会員', select: '指定', exclude: '除外', remove: '削除', preview: 'プレビュー', confirm: '一括処理を確認', grant: '確認して付与', cancel: '取消', continue: '未処理を続行', refresh: '処理を再読込', newBatch: '新しいプレビュー', id: '処理 ID', resume: '処理を開く', snapshot: 'このプレビューの会員のみに適用します。今後の入会者には自動付与しません。', history: '結果は処理履歴です。現在の権限ではありません。後の取消は維持されます。', permission: 'この処理を閲覧・実行する権限がありません。管理者に確認してください。', error: 'リクエストを完了できません。同じ処理を再試行してください。結果が不明な場合に別の処理を作成しないでください。', uncertain: '応答を受信できませんでした。条件を変更する前に同じプレビューを再試行してください。', conflict: 'プレビューが変更または期限切れです。再読込し、必要なら新しく作成してください。', cooldown: 'リクエストが多すぎます。30 秒後に同じ処理を続行してください。', unavailable: '会員情報を表示できません', reason: '理由', previous: '前へ', next: '次へ', items: '名', state: '処理状態', previewState: 'プレビュー', confirmed: '確認済み', completed: '完了', expired: '期限切れ', total: '合計', pending: '未処理', granted: '付与済み', alreadyGranted: '既存の権限', excluded: '除外', ineligible: '対象外', skippedChanged: '変更によりスキップ', failed: '失敗', limit: '指定・除外はそれぞれ最大 500 名です。', expires: '確認期限', executeUntil: '続行期限', empty: '表示できる会員はいません。', loading: '読み込み中…', manual: '付与元：手動付与', reasons: ['除外', '対象外', '既存の権限', '会籍変更', '権限変更', '範囲変更', 'ポリシー変更', '処理制限', '会員情報なし', '失敗'], codes: ['一般週報 · 繁体字中国語', '一般週報 · 簡体字中国語', '一般週報 · 英語', '子ども週報 · 繁体字中国語', '子ども週報 · 英語', '集会録画'] },
  ko: { capacity: '일괄 처리는 최대 10,000명입니다. 교회 또는 개인으로 대상을 좁히세요.', validation: '기능, 범위와 회원 선택을 확인한 후 다시 미리 보세요.', threshold: '회원을 검색하려면 2자 이상 입력하세요.', required: '기능과 범위를 선택하고 개인 지정 시 회원을 한 명 이상 선택하세요.', identityUnavailable: '이메일을 표시할 수 없음', selectionEmpty: '선택한 회원이 없습니다.', exclusionsEmpty: '제외한 회원이 없습니다.', exclusionsHelp: '개인 지정 시 선택한 회원만 제외할 수 있습니다.', impact: '권한 부여 검토', newGrants: '새 권한 부여', exceptions: '기타 결과', zero: '새 권한이 부여되지 않습니다. 결과를 저장하거나 새 미리보기를 만들 수 있습니다.', saveZero: '새 권한 없이 확인', recovery: '저장된 처리 다시 열기', recoveryHelp: '미리보기 후 저장된 URL을 북마크하세요. 복구하려면 URL의 처리 ID를 붙여 넣으세요.', details: '처리 상세', title: entitlementBatchTitle.ko, back: '회원 관리', audit: '감사 기록', code: '기능', audience: '대상 선택', all: '전체 유효 회원', church: '지정 교회의 유효 회원', members: '개인 지정', unit: '관리 범위', churchUnit: '교회', search: '회원 검색', searchHelp: '개인과 제외 대상을 검색합니다. 페이지를 이동해도 선택은 유지됩니다. 현재 표는 전체 대상이 아닙니다.', selected: '지정 회원', exclusions: '제외 회원', select: '지정', exclude: '제외', remove: '제거', preview: '미리보기', confirm: '일괄 처리 확인', grant: '확인 후 부여', cancel: '취소', continue: '대기 항목 계속', refresh: '일괄 처리 새로고침', newBatch: '새 미리보기', id: '일괄 처리 ID', resume: '처리 열기', snapshot: '이번 미리보기의 회원에게만 적용합니다. 이후 가입자에게는 자동 부여하지 않습니다.', history: '결과는 처리 이력이며 현재 권한이 아닙니다. 이후 철회한 권한은 계속 철회됩니다.', permission: '이 처리를 보거나 실행할 권한이 없습니다. 관리자에게 확인하세요.', error: '요청을 완료하지 못했습니다. 같은 처리를 다시 시도하세요. 결과가 불명확할 때 새 작업을 만들지 마세요.', uncertain: '응답을 받지 못했습니다. 조건을 바꾸기 전에 같은 미리보기를 다시 시도하세요.', conflict: '미리보기가 변경되거나 만료되었습니다. 새로고침하고 필요하면 다시 만드세요.', cooldown: '요청이 너무 많습니다. 30초 후 같은 처리를 계속하세요.', unavailable: '회원 정보를 표시할 수 없음', reason: '사유', previous: '이전', next: '다음', items: '명', state: '처리 상태', previewState: '미리보기', confirmed: '확인됨', completed: '완료', expired: '만료됨', total: '전체', pending: '대기', granted: '부여됨', alreadyGranted: '기존 권한', excluded: '제외됨', ineligible: '자격 없음', skippedChanged: '변경으로 건너뜀', failed: '실패', limit: '지정 회원과 제외 회원은 각각 최대 500명입니다.', expires: '확인 기한', executeUntil: '계속 기한', empty: '표시할 회원이 없습니다.', loading: '불러오는 중…', manual: '출처: 수동 부여', reasons: ['제외됨', '자격 없음', '기존 권한', '회원 자격 변경', '권한 변경', '범위 변경', '정책 변경', '처리 제한', '회원 정보 없음', '실패'], codes: ['일반 주보 · 번체 중국어', '일반 주보 · 간체 중국어', '일반 주보 · 영어', '어린이 주보 · 번체 중국어', '어린이 주보 · 영어', '모임 녹화'] },
} as const
const codes: EntitlementBatchCode[] = ['bulletin.general.zh-Hant.access', 'bulletin.general.zh-Hans.access', 'bulletin.general.en.access', 'bulletin.children.zh-Hant.access', 'bulletin.children.en.access', 'video.meeting-recordings.access']
const reasonCodes = ['excluded', 'not_eligible', 'already_granted', 'membership_changed', 'entitlement_changed', 'scope_changed', 'policy_changed', 'processing_restricted', 'member_unavailable', 'failed']
const exceptionKeys = ['alreadyGranted', 'excluded', 'ineligible', 'skippedChanged', 'failed'] as const
const statusKey = { pending: 'pending', granted: 'granted', already_granted: 'alreadyGranted', excluded: 'excluded', ineligible: 'ineligible', skipped_changed: 'skippedChanged', failed: 'failed' } as const

export function MemberEntitlementBatchPage() {
  const { operationsApi, profile } = useAuth()
  const { locale } = useLocale(); const labels = copy[locale]
  const [params, setParams] = useSearchParams(); const batchId = params.get('batchId') ?? ''
  const [options, setOptions] = useState<EntitlementBatchOptions | null>(null)
  const [code, setCode] = useState<EntitlementBatchCode | ''>('')
  const [kind, setKind] = useState<EntitlementBatchPreviewInput['audience']['kind']>('members')
  const [unitId, setUnitId] = useState(params.get('churchId') ?? '')
  const [selected, setSelected] = useState<Record<string, string>>({}); const [excluded, setExcluded] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const queryLength = Array.from(query.trim()).length
  const [candidatePage, setCandidatePage] = useState(1)
  const [candidateCursors, setCandidateCursors] = useState<(string | undefined)[]>([undefined]); const [candidateNext, setCandidateNext] = useState<string>()
  const [candidates, setCandidates] = useState<MemberView[]>([]); const [searching, setSearching] = useState(false)
  const [savedBatch, setBatch] = useState<EntitlementBatch | null>(null)
  const batch = savedBatch?.id === batchId ? savedBatch : null
  const [items, setItems] = useState<EntitlementBatchItemPage>({ items: [] })
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]); const [itemPage, setItemPage] = useState(1)
  const [error, setError] = useState(''); const [forbidden, setForbidden] = useState(false)
  const [busy, setBusy] = useState(false); const [confirming, setConfirming] = useState(false)
  const [recoveryRequired, setRecoveryRequired] = useState(false)
  const [uncertainPreview, setUncertainPreview] = useState(false); const [cooldown, setCooldown] = useState(false)
  const [resumeId, setResumeId] = useState(''); const [clock, setClock] = useState(Date.now())
  const mounted = useRef(true); const working = useRef(false); const previewKey = useRef(crypto.randomUUID())
  const initialChurch = useRef(params.get('churchId') ?? '')
  const identity = useRef(batchId); const generation = useRef(0)
  const current = (epoch: number) => mounted.current && generation.current === epoch
  const blockedBatch = useRef(''); const automaticLoad = useRef('')
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  useEffect(() => { if (!cooldown) return; const timer = window.setTimeout(() => setCooldown(false), 30000); return () => window.clearTimeout(timer) }, [cooldown])

  const deny = useCallback(() => { generation.current++; working.current = false; setBusy(false); setForbidden(true); setBatch(null); setItems({ items: [] }); setCandidates([]); setSelected({}); setExcluded({}); setConfirming(false); setError(labels.permission) }, [labels.permission])
  const showError = useCallback((cause: unknown) => {
    if (cause instanceof OperationsApiError && cause.status === 403) { deny(); return }
    if (cause instanceof OperationsApiError && cause.status === 413) { setError(labels.capacity); return }
    if (cause instanceof OperationsApiError && cause.status === 400) { setError(labels.validation); return }
    if (cause instanceof OperationsApiError && cause.status === 429) { setCooldown(true); setError(labels.cooldown); return }
    setError(cause instanceof OperationsApiError && [409, 410, 412].includes(cause.status) ? labels.conflict : labels.error)
  }, [deny, labels.conflict, labels.cooldown, labels.error, labels.capacity, labels.validation])
  const errorHandler = useRef(showError)
  useEffect(() => { errorHandler.current = showError }, [showError])
  useLayoutEffect(() => {
    if (identity.current === batchId) return
    identity.current = batchId; generation.current++; automaticLoad.current = ''; blockedBatch.current = ''; working.current = false
    setBatch(null); setItems({ items: [] }); setCursors([undefined]); setItemPage(1); setConfirming(false); setBusy(Boolean(batchId)); setError(''); setRecoveryRequired(false); setUncertainPreview(false)
    setSelected({}); setExcluded({}); setQuery(''); setCandidates([]); setCandidatePage(1); setCandidateCursors([undefined]); setCandidateNext(undefined)
  }, [batchId])
  useEffect(() => {
    const controller = new AbortController()
    operationsApi.getEntitlementBatchOptions(controller.signal).then(value => {
      if (controller.signal.aborted) return
      setOptions(value); setCode(value.entitlementCodes[0] ?? '')
      setKind(value.audienceKinds.includes('members') ? 'members' : value.audienceKinds[0] ?? 'members')
      if (initialChurch.current && value.audienceKinds.includes('church') && value.units.some(unit => unit.kind === 'church' && unit.id === initialChurch.current)) setKind('church')
    }).catch(cause => { if (!controller.signal.aborted) errorHandler.current(cause) })
    return () => controller.abort()
    // Options are authoritative for this page's initial capabilities; every mutation rechecks them server-side.
  }, [operationsApi])

  const readBatch = useCallback(async function readBatch(id: string, cursor?: string, epoch = generation.current) {
    const [value, page] = await Promise.all([operationsApi.getEntitlementBatch(id), operationsApi.listEntitlementBatchItems(id, cursor)])
    if (!mounted.current || generation.current !== epoch) return value
    if (value.id !== id) throw new OperationsApiError(502, 'invalid_response')
    setBatch(value); setItems(page)
    if (value.status === 'preview') {
      const names = new Map(page.items.filter(item => item.memberId).map(item => [item.memberId, `${item.displayName || labels.unavailable} · ${item.displayEmail || labels.identityUnavailable}`]))
      setCode(value.entitlementCode); setKind(value.audience.kind)
      if (value.audience.kind === 'church') setUnitId(value.audience.churchOrgUnitId)
      if (value.audience.kind === 'members') {
        setUnitId(value.audience.unitId ?? '')
        setSelected(Object.fromEntries(value.audience.memberIds.map(id => [id, names.get(id) || `${labels.unavailable} · ${labels.identityUnavailable}`])))
      } else setSelected({})
      setExcluded(Object.fromEntries(value.excludedMemberIds.map(id => [id, names.get(id) || `${labels.unavailable} · ${labels.identityUnavailable}`])))
    }
    return value
  }, [operationsApi, labels.unavailable, labels.identityUnavailable])
  useEffect(() => {
    if (!batchId || automaticLoad.current === batchId || !options || forbidden) return
    automaticLoad.current = batchId
    const epoch = generation.current; working.current = true; setBusy(true)
    void readBatch(batchId, undefined, epoch).catch(cause => { if (generation.current === epoch && mounted.current) errorHandler.current(cause) }).finally(() => { if (generation.current === epoch && mounted.current) { working.current = false; setBusy(false) } })
  }, [batchId, options, forbidden, readBatch])

  const scope = options?.units.find(unit => unit.id === unitId)
  const availableCodes = options ? (scope && (kind === 'church' || !options.global) ? options.entitlementCodes.filter(value => scope.entitlementCodes.includes(value)) : options.entitlementCodes) : []
  const locked = busy || recoveryRequired || uncertainPreview || Boolean(batch && batch.status !== 'preview') || Boolean(batchId && !batch)
  const valid = Boolean(code && availableCodes.includes(code) && options?.audienceKinds.includes(kind) && (kind !== 'church' || scope?.kind === 'church') && (kind !== 'members' || Object.keys(selected).length) && (options?.global || scope) && Object.keys(selected).length <= 500 && Object.keys(excluded).length <= 500)
  const expired = Boolean(batch && (batch.status === 'expired' || (batch.status === 'preview' ? Date.parse(batch.expiresAt) : Date.parse(batch.executeUntil ?? '')) <= clock))
  function invalidate() {
    generation.current++; identity.current = ''; working.current = false
    setBatch(null); setItems({ items: [] }); setCursors([undefined]); setItemPage(1); setError(''); setConfirming(false); setRecoveryRequired(false)
    previewKey.current = crypto.randomUUID(); blockedBatch.current = ''; automaticLoad.current = ''
    if (batchId) { const next = new URLSearchParams(params); next.delete('batchId'); setParams(next, { replace: true }) }
  }
  function resetCandidates() {
    setCandidatePage(1); setCandidateCursors([undefined]); setCandidateNext(undefined); setCandidates([])
  }
  function changeCandidatePage(page: number) {
    if (searching || locked || cooldown) return
    const cursor = page > candidatePage ? candidateNext : candidateCursors[page - 1]
    if (page > candidatePage && !cursor) return
    setCandidateCursors(values => { const next = [...values]; next[page - 1] = cursor; return next })
    setCandidatePage(page)
  }
  useEffect(() => {
    if (!options || forbidden || !code || !options.entitlementCodes.includes(code) || (scope && (kind === 'church' || !options.global) && !scope.entitlementCodes.includes(code)) || queryLength < 2 || queryLength > 200 || ((kind === 'church' || !options.global) && !scope)) { setCandidates([]); setSearching(false); return }
    const controller = new AbortController(); setSearching(true); setCandidates([])
    const epoch = generation.current
    const timer = window.setTimeout(() => {
      operationsApi.listEntitlementBatchCandidates({ entitlementCode: code, audienceKind: kind, q: query.trim(), cursor: candidateCursors[candidatePage - 1], limit: 50, ...((kind === 'church' || !options.global) ? { unitId } : {}), signal: controller.signal }).then(value => {
        if (!controller.signal.aborted && generation.current === epoch) { setCandidates(value.items); setCandidateNext(value.nextCursor) }
      }).catch(cause => { if (!controller.signal.aborted && generation.current === epoch) { setCandidates([]); errorHandler.current(cause) } }).finally(() => { if (!controller.signal.aborted) setSearching(false) })
    }, 200)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [operationsApi, options, kind, unitId, query, queryLength, candidatePage, candidateCursors, forbidden, scope, code])

  async function preview() {
    if (working.current || !valid || forbidden || cooldown || recoveryRequired) return
    working.current = true; setBusy(true); setError('')
    const epoch = generation.current
    let knownId = ''
    const audience: EntitlementBatchPreviewInput['audience'] = kind === 'all' ? { kind } : kind === 'church' ? { kind, churchOrgUnitId: unitId } : { kind, memberIds: Object.keys(selected), ...(!options?.global ? { unitId } : {}) }
    try {
      const value = await operationsApi.previewEntitlementBatch({ entitlementCode: code as EntitlementBatchCode, audience, excludedMemberIds: Object.keys(excluded) }, previewKey.current)
      if (!current(epoch)) return
      if (!value || typeof value.id !== 'string' || !value.id) throw new OperationsApiError(502, 'invalid_response')
      knownId = value.id; identity.current = value.id
      setUncertainPreview(false); setBatch(value); automaticLoad.current = value.id
      const next = new URLSearchParams(params); next.set('batchId', value.id); setParams(next, { replace: true })
      const page = await operationsApi.listEntitlementBatchItems(value.id)
      if (current(epoch)) { setItems(page); setCursors([undefined]); setItemPage(1) }
    } catch (cause) {
      if (!current(epoch)) return
      if (knownId) { await recover(cause, knownId, epoch); return }
      if (!(cause instanceof OperationsApiError) || cause.status >= 500 || (cause.status < 400 && cause.code === 'invalid_response')) { setUncertainPreview(true); setError(labels.uncertain) } else { if ([400, 413].includes(cause.status)) setUncertainPreview(false); showError(cause) }
    } finally { if (current(epoch)) { working.current = false; setBusy(false) } }
  }
  async function run(value: EntitlementBatch, epoch: number) {
    let progress = value
    while (current(epoch) && identity.current === progress.id && progress.status === 'confirmed' && progress.counts.pending > 0) {
      const before = progress.counts.pending
      progress = await operationsApi.executeEntitlementBatch(progress.id)
      if (!current(epoch) || identity.current !== progress.id) return
      setBatch(progress)
      if (progress.counts.pending >= before) break
    }
    if (!current(epoch)) return
    const page = await operationsApi.listEntitlementBatchItems(progress.id)
    if (current(epoch)) { setItems(page); setCursors([undefined]); setItemPage(1) }
  }
  async function recover(cause: unknown, id: string, epoch: number) {
    if (!current(epoch)) return
    setRecoveryRequired(true); errorHandler.current(cause)
    if (cause instanceof OperationsApiError && cause.status === 403) return
    if (cause instanceof OperationsApiError && [409, 410, 412].includes(cause.status)) blockedBatch.current = id
    try { await readBatch(id, undefined, epoch); if (current(epoch)) setRecoveryRequired(false) } catch (readCause) { if (current(epoch)) errorHandler.current(readCause) }
  }
  async function grant(confirm: boolean) {
    if (!batch || batch.id !== batchId || working.current || forbidden || cooldown || recoveryRequired || expired || blockedBatch.current === batch.id) return
    const epoch = generation.current
    working.current = true; setBusy(true); setConfirming(false); setError('')
    const value = batch
    try {
      const confirmed = confirm ? await operationsApi.confirmEntitlementBatch(value.id, value.version, `entitlement-batch-confirm-${value.id}-${value.version}`) : value
      if (current(epoch) && identity.current === value.id) {
        if (confirmed.id !== value.id) throw new OperationsApiError(502, 'invalid_response')
        setBatch(confirmed); await run(confirmed, epoch)
      }
    } catch (cause) { await recover(cause, value.id, epoch) }
    finally { if (current(epoch)) { working.current = false; setBusy(false) } }
  }
  async function reload() {
    if (!batchId || working.current || forbidden) return
    const epoch = generation.current
    working.current = true; setBusy(true); setError('')
    try { await readBatch(batchId, cursors[itemPage - 1], epoch); if (current(epoch)) setRecoveryRequired(false) } catch (cause) { if (current(epoch)) errorHandler.current(cause) }
    finally { if (current(epoch)) { working.current = false; setBusy(false) } }
  }
  async function changeItemPage(page: number) {
    if (!batch || batch.id !== batchId || working.current) return
    const next = page > itemPage ? items.nextCursor : cursors[page - 1]
    if (page > itemPage && !next) return
    const epoch = generation.current
    working.current = true; setBusy(true)
    try {
      const result = await operationsApi.listEntitlementBatchItems(batch.id, next)
      if (!current(epoch)) return
      setItems(result); setCursors(values => { const cursors = [...values]; cursors[page - 1] = next; return cursors }); setItemPage(page)
    } catch (cause) { if (current(epoch)) errorHandler.current(cause) }
    finally { if (current(epoch)) { working.current = false; setBusy(false) } }
  }
  function choose(member: MemberView, exclusion: boolean) {
    if (exclusion && kind === 'members' && !selected[member.id]) return
    invalidate(); const name = `${member.account?.displayName || labels.unavailable} · ${member.account?.email || labels.identityUnavailable}`
    if (exclusion) setExcluded(current => ({ ...current, [member.id]: name }))
    else setSelected(current => ({ ...current, [member.id]: name }))
  }
  const date = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  const stateLabel = batch?.status === 'preview' ? labels.previewState : batch ? labels[batch.status] : ''
  const audienceLabel = batch ? `${labels[batch.audience.kind]}${batch.audience.kind === 'church' ? ` · ${options?.units.find(unit => batch.audience.kind === 'church' && unit.id === batch.audience.churchOrgUnitId)?.name ?? labels.churchUnit}` : batch.audience.kind === 'members' ? ` · ${batch.audience.memberIds.length} ${labels.items}${batch.audience.unitId ? ` · ${options?.units.find(unit => batch.audience.kind === 'members' && unit.id === batch.audience.unitId)?.name ?? labels.unit}` : ''}` : ''}` : ''
  return <section className="page-stack operations-meeting-editor entitlement-batch-page">
    <div className="page-header"><div><Link to="/memberships">{labels.back}</Link><h1>{labels.title}</h1></div></div>
    {error ? <p className="error-notice" role="alert">{error}</p> : null}
    {!options && !error ? <p role="status">{labels.loading}</p> : null}
    {!forbidden && options ? <>
      {!batchId ? <section className="operations-editor-card operations-editor-form">
        <fieldset disabled={locked || cooldown}>
          <div className="operations-form-grid">
            <Select label={labels.code} selectedKey={code} items={availableCodes.map(id => ({ id, label: labels.codes[codes.indexOf(id)] }))} onSelectionChange={value => { invalidate(); setCode(value as EntitlementBatchCode); setQuery(''); resetCandidates() }} />
            <Select label={labels.audience} selectedKey={kind} items={options.audienceKinds.map(id => ({ id, label: labels[id] }))} onSelectionChange={value => { invalidate(); setKind(value as typeof kind); setSelected({}); setExcluded({}); setQuery(''); resetCandidates() }} />
            {kind === 'church' || !options.global ? <Select label={kind === 'church' ? labels.churchUnit : labels.unit} selectedKey={unitId} items={options.units.filter(unit => kind !== 'church' || unit.kind === 'church').map(unit => ({ id: unit.id, label: unit.name }))} onSelectionChange={value => { invalidate(); setUnitId(String(value)); setSelected({}); setExcluded({}); setQuery(''); resetCandidates() }} /> : null}

          </div>
          <div className="batch-selection-summary">
            {[{ title: labels.selected, members: selected, setter: setSelected }, { title: labels.exclusions, members: excluded, setter: setExcluded }].filter(group => kind === 'members' || group.setter === setExcluded).map(({ title, members, setter }) => <div key={title}>
              <h2>{title} ({Object.keys(members).length})</h2>
              <div className="responsibility-chips">{Object.entries(members).map(([id, name]) => <Button key={id} variant="outline" size="sm" aria-label={`${labels.remove} ${name}`} onPress={() => { invalidate(); setter(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id))); if (setter === setSelected) setExcluded(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id))) }}>{name} · {labels.remove}</Button>)}</div>
              {!Object.keys(members).length ? <p className="muted-copy">{setter === setExcluded ? labels.exclusionsEmpty : labels.selectionEmpty}</p> : null}
            </div>)}
            <p className="muted-copy">{labels.limit} {kind === 'members' ? labels.exclusionsHelp : ''}</p>
          </div>
        </fieldset>
        <div className="editor-actions"><Button isDisabled={busy || recoveryRequired || !valid || cooldown} onPress={() => void preview()}>{labels.preview}</Button>{!valid ? <p className="muted-copy">{labels.required}</p> : null}</div>
        <fieldset disabled={locked || cooldown}>
          <Field label={labels.search} description={`${labels.threshold} ${labels.searchHelp}`} maxLength={400} value={query} onChange={value => { setQuery(Array.from(value).slice(0, 200).join('')); resetCandidates() }} />
          {queryLength < 2 ? <p className="muted-copy">{labels.threshold}</p> : <>
            {searching ? <p role="status">{labels.loading}</p> : !candidates.length ? <p role="status">{labels.empty}</p> : null}
            <div className="batch-candidates" aria-busy={searching}><ul className="batch-member-list">{candidates.map(member => <li key={member.id}>
              <div className="batch-member-identity"><strong>{member.account?.displayName || labels.unavailable}</strong><span className="muted-copy">{member.account?.email || labels.identityUnavailable}</span></div>
              <div className="batch-row-actions">{kind === 'members' ? <Button size="sm" variant="outline" isDisabled={locked || searching || Boolean(selected[member.id]) || Object.keys(selected).length >= 500} onPress={() => choose(member, false)}>{labels.select}</Button> : null}<Button size="sm" variant="outline" isDisabled={locked || searching || (kind === 'members' && !selected[member.id]) || Boolean(excluded[member.id]) || Object.keys(excluded).length >= 500} onPress={() => choose(member, true)}>{labels.exclude}</Button></div>
            </li>)}</ul></div>
            <PaginationBar countLabel={`${candidates.length} ${labels.items}`} page={candidatePage} totalPages={candidatePage + Number(Boolean(candidateNext))} onPageChange={changeCandidatePage} labels={{ previous: labels.previous, next: labels.next }} />
          </>}
        </fieldset>
      </section> : null}
      {!batchId ? <details className="batch-recovery"><summary>{labels.recovery}</summary><p className="muted-copy">{labels.recoveryHelp}</p><div className="operations-form-grid"><Field label={labels.id} value={resumeId} onChange={setResumeId} /><Button variant="outline" isDisabled={busy || uncertainPreview || !resumeId.trim()} onPress={() => { automaticLoad.current = ''; setParams({ batchId: resumeId.trim() }); setError('') }}>{labels.resume}</Button></div></details> : null}
      {batch ? <>
        <section className="operations-editor-card">
          <h2>{labels.impact}: {labels.codes[codes.indexOf(batch.entitlementCode)]}</h2>
          <p>{audienceLabel} · <StatusBadge tone={batch.status === 'completed' ? 'success' : batch.status === 'expired' ? 'warning' : 'neutral'}>{stateLabel}</StatusBadge></p>
          <p className="batch-impact" aria-live="polite">{batch.status === 'preview' ? labels.newGrants : labels.granted}: <strong>{batch.status === 'preview' ? batch.counts.pending : batch.counts.granted}</strong></p>
          {batch.counts.pending === 0 && batch.status === 'preview' ? <p role="status">{labels.zero}</p> : null}
          <p>{labels.snapshot}</p><p className="muted-copy">{labels.history}</p>
          {exceptionKeys.some(key => batch.counts[key] > 0) ? <div className="batch-outcomes"><strong>{labels.exceptions}</strong><dl>{exceptionKeys.filter(key => batch.counts[key] > 0).map(key => <div key={key}><dt>{labels[key]}</dt><dd>{batch.counts[key]}</dd></div>)}</dl></div> : null}
          <p>{labels.total}: {batch.counts.total} · {labels.pending}: {batch.counts.pending}</p>
          <details><summary>{labels.details}</summary><p className="batch-id">{labels.id}: {batch.id}</p><p>{labels.manual}</p><p>{batch.status === 'preview' ? `${labels.expires}: ${date(batch.expiresAt)}` : batch.executeUntil ? `${labels.executeUntil}: ${date(batch.executeUntil)}` : null}</p><p className="muted-copy">{labels.recoveryHelp}</p></details>
          {expired && batch.status !== 'completed' ? <p role="status">{labels.expired}</p> : null}
          <div className="editor-actions">
            {batch.status === 'preview' ? <Button isDisabled={busy || recoveryRequired || expired || cooldown || blockedBatch.current === batch.id} onPress={() => setConfirming(true)}>{labels.confirm}</Button> : null}
            {batch.status === 'confirmed' && batch.counts.pending > 0 ? <Button isDisabled={busy || recoveryRequired || expired || cooldown || blockedBatch.current === batch.id} onPress={() => void grant(false)}>{labels.continue}</Button> : null}
            <Button variant="outline" isDisabled={busy} onPress={() => void reload()}>{labels.refresh}</Button>
            <Button variant="outline" isDisabled={busy || recoveryRequired || cooldown} onPress={invalidate}>{labels.newBatch}</Button>
            {hasPermission(profile, 'audit:read') ? <Link to="/audit">{labels.audit}</Link> : null}
          </div>
        </section>
        <DataTableFrame footer={<PaginationBar countLabel={`${batch.counts.total} ${labels.items}`} page={itemPage} totalPages={Math.max(1, Math.ceil(batch.counts.total / 50))} onPageChange={page => void changeItemPage(page)} labels={{ previous: labels.previous, next: labels.next }} />}><table className="data-table" aria-busy={busy}><thead><tr><th data-sort-excluded="detail">{labels.members}</th><th data-sort-excluded="execution-matrix">{labels.state}</th><th data-sort-excluded="execution-matrix">{labels.reason}</th></tr></thead><tbody>{items.items.map(item => <tr key={item.id}><td>{item.memberId ? <Link to={`/memberships/${item.memberId}`}>{item.displayName || labels.unavailable}</Link> : labels.unavailable}<div className="muted-copy">{item.memberId ? item.displayEmail || labels.identityUnavailable : labels.identityUnavailable}</div></td><td>{labels[statusKey[item.status]]}</td><td>{item.reasonCode ? labels.reasons[reasonCodes.indexOf(item.reasonCode)] : '—'}</td></tr>)}{!items.items.length ? <tr><td colSpan={3}>{labels.empty}</td></tr> : null}</tbody></table></DataTableFrame>
      </> : batchId ? error ? <Button variant="outline" isDisabled={busy} onPress={() => void reload()}>{labels.refresh}</Button> : <p role="status">{labels.loading}</p> : null}
      <Dialog isOpen={confirming && Boolean(batch)} onOpenChange={setConfirming} title={labels.confirm} closeLabel={labels.cancel}><p>{batch ? labels.codes[codes.indexOf(batch.entitlementCode)] : ''}</p><p>{audienceLabel}</p><p>{labels.newGrants}: {batch?.counts.pending} · {labels.exclusions}: {batch?.counts.excluded}</p><p>{labels.snapshot}</p>{batch?.counts.pending === 0 ? <p>{labels.zero}</p> : null}<div className="modal-actions"><Button variant="outline" onPress={() => setConfirming(false)}>{labels.cancel}</Button><Button isDisabled={busy || expired || cooldown} onPress={() => void grant(true)}>{batch?.counts.pending === 0 ? labels.saveZero : labels.grant}</Button></div></Dialog>
    </> : null}
  </section>
}

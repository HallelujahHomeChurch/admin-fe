import {
  Button,
  Card,
  Input,
  Label,
  Select,
  Switch,
  TextField,
} from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AdminPageHeader } from '../components/patterns'
import { useAuth } from '../auth/auth-context'
import { ApiError } from '../lib/api'
import { useLineHarnessApi } from '../lib/use-line-harness-api'
import {
  type HarnessGroup,
  type HarnessFolder,
  type HarnessFolderPage,
  type HarnessPreview,
  type HarnessProjectorSettings,
  type HarnessProjectorChange,
  type HarnessSetup,
  type HarnessSubject,
} from '../lib/line-harness-api'
import { LineSetupGuide, LineWorkspaceNav } from './LineWorkspaceNav'
import { LineFileWorkspace } from './LineFileWorkspace'
import { Link } from 'react-router-dom'
import { useLocale } from '../preferences/locale-context'
const copy = {
  zh: {
    title: 'LINE 群組',
    folderHint: '只列出本群可用的資料夾。找不到舊資料夾時，請先核對來源群組。建立同名資料夾不會搬移舊檔。',
    mismatch: '資料夾已變更或無法核對。請重新整理群組後再查看權限。',
    emptySearch: '找不到符合的讀者，請核對電子郵件或切換授權對象。',
    email: '暱稱或電子郵件',
    multi: '最多新增 5 位使用者，可分次搜尋。同名時請用完整電子郵件核對。',
    single: '一次新增 1 位使用者。同名時請用完整電子郵件核對。',
    capacity: '資料夾最多 128 筆讀權，請先核對既有讀者。',
    roleHint: '選取 1 個角色會授權該角色的所有成員。',
    changeType: '先取消待新增的讀者，才能切換授權對象。',
    add: '加入',
    selected: '已選取',
    existing: '已有權限',
    handoff: '回原群組確認並公告後，全群新訊息和附件會保存 90 天，現有與未來群員都可查詢。',
    reload: '重新整理',
    loading: '正在確認…',
    binding: '先私聊小哈傳送「綁定」，連結你的網站帳號後重新整理。',
    groupBinding: '先私聊本群官方帳號，傳送「綁定」後重新整理。',
    bookingBinding: '先私聊本群的預約官方帳號，傳送「綁定」後重新整理。',
    bookingBack: '已儲存，請回原群組向預約官方帳號確認啟用。',
    membership: '請使用仍在此 LINE 群組內的綁定帳號。',
    draft: '等待群組確認',
    unsaved: '目前變更尚未儲存。',
    reviewSettings: '設定已變更。請核對最新設定後再儲存。',
    reviewDestination: '設定或資料夾可用性已變更。請重新選擇資料夾並核對讀者後再儲存。',
    active: '群組已啟用',
    setup: '群組設定',
    continue: '繼續設定',
    edit: '設定',
    list: '所有群組',
    access: '新增資料夾權限',
    advanced: '更多操作',
    resume: '核對草稿後，請回原群組點「查看最新設定」或輸入「@小哈 設定」，再按「確認並公告」。',
    checkLater: '儲存草稿後核對',
    unknownReaders: '目前無法核對讀者',
    noAudience: '尚未指定讀者，沒有人可在 Presenter 加入。請在下方新增使用者或角色。',
    syncHint: '讀者登入 Presenter，在「多媒體 → 文件 → 首頁」按右下角「＋ → LINE 群組資料夾」，選取後按「加入並同步」。',
    share: '分享媒體到 Presenter',
    dataset: '同步資料夾',
    chooseFolder: '選擇資料夾',
    originalFolderUnavailable: '無法核對原資料夾',
    save: '儲存設定草稿',
    back: '已儲存草稿。回原 LINE 群組點原訊息的「查看最新設定」，核對後按「確認並公告」。也可回原群組 @小哈 設定。',
    audience: '資料夾授權對象',
    pendingAudience: '沿用資料夾現有讀取權限。請先儲存草稿，核對既有讀者後才能新增讀者。',
    readerType: '授權對象',
    user: '使用者',
    role: '角色',
    readerQuery: '搜尋使用者或角色',
    search: '搜尋',
    reader: '待新增讀者',
    pendingReaders: '申請讀者（結果待核對）',
    clearReader: '取消新增讀者',
    moreReaders: '更多搜尋結果',
    none: '尚無讀者',
    name: '資料夾名稱',
    create: '建立資料夾',
    retryCreate: '確認建立結果',
    storageUnavailable:
      '無法保存操作收據，尚未送出變更。請允許此頁使用工作階段儲存後重試。',
    invalidName:
      '名稱不可空白、含控制字元或超過 UTF-8 120 bytes（中文字通常最多 40 字），請修正後重試。',
    more: '更多資料夾',
    groups: '群組',
    moreGroups: '載入更多群組',
    empty: '將小哈加入 LINE 群組，@小哈 啟用。',
    readers: '資料夾權限',
    revoke: '預覽撤銷讀者',
    pause: '暫停群組',
    delete: '刪除群組',
    confirm: '確認執行',
    retryConfirm: '重試確認結果',
    setupUnavailable: '此設定連結目前無法使用；已註冊群組仍可管理。',
    collectionsUnavailable: '資料夾暫時無法載入；已註冊群組仍可管理。',
    cancel: '取消',
    saved: '操作已完成，狀態已重新確認。',
    failed:
      '無法確認結果。請重新確認狀態；已顯示的確認操作可核對同一筆，請勿另建重複操作。',
    changed: '資格、設定或期限已變更。請回原群組重新發起並預覽。',
    forbidden: '目前帳號不能管理此申請。請使用同一位已綁定的網站全域管理員。',
    sources: '有效資料',
    failures: '來源保存失敗',
    states: {
      pending: '等待群組確認',
      active: '收錄中',
      paused: '已暫停',
      left: 'Bot 已離群',
      deleting: '刪除中',
      deleted: '已刪除',
    },
  },
  en: {
    title: 'LINE groups',
    folderHint: 'Only eligible folders appear here. Check the source group first. Reusing a name does not move older files.',
    mismatch: 'The folder changed or could not be verified. Refresh groups before reviewing access.',
    emptySearch: 'No matching readers. Check the email or change the reader type.',
    email: 'Nickname or email address',
    multi: 'Add up to 5 users across searches. Verify duplicate names using the full email address.',
    single: 'Add one user at a time. Verify duplicate names using the full email address.',
    capacity: 'The folder allows 128 permissions. Review existing readers.',
    roleHint: 'Choose one role. Everyone with that role will have access.',
    changeType: 'Remove pending readers before switching type.',
    add: 'Add',
    selected: 'Selected',
    existing: 'Already has access',
    handoff: 'After confirmation in LINE, new group messages and attachments are kept for 90 days and searchable by current and future members.',
    reload: 'Refresh',
    loading: 'Checking…',
    binding:
      'Send 綁定 privately to the Bot, link your Website account, then refresh.',
    groupBinding: 'Send 綁定 privately to the official account for this group, then refresh.',
    bookingBinding: 'Send 綁定 privately to the booking Bot for this group, then refresh.',
    bookingBack: 'Saved. Confirm activation with the booking Bot in the original group.',
    membership: 'Use a linked LINE account that is still in this group.',
    draft: 'Awaiting group confirmation',
    unsaved: 'Your changes have not been saved.',
    reviewSettings: 'The setup changed. Review the latest settings before saving again.',
    reviewDestination: 'The setup or folder availability changed. Review the refreshed folder and readers before saving again.',
    active: 'Group active',
    setup: 'Group settings',
    continue: 'Continue setup',
    edit: 'Settings',
    list: 'All groups',
    access: 'Add folder access',
    advanced: 'More actions',
    resume: 'Review this draft, then return to the group and select 查看最新設定 or mention the bot with 設定. Select 確認並公告 to confirm.',
    checkLater: 'Review after saving the draft',
    unknownReaders: 'Unable to verify readers',
    noAudience: 'No readers yet. Add a user or role below so they can join in Presenter.',
    syncHint:
      'Readers sign in to Presenter, open Media → Files at the root, select + → LINE group folders, then Join and sync.',
    share: 'Share media with Presenter',
    dataset: 'Sync folder',
    chooseFolder: 'Choose a folder',
    originalFolderUnavailable: 'The original folder could not be verified.',
    save: 'Save setup draft',
    back: 'Draft saved. Return to the original LINE message, select 查看最新設定, review the audience and confirm the announcement. You can also mention the Bot with 設定.',
    audience: 'Selected audience',
    pendingAudience:
      'Save the draft first to verify existing readers before adding anyone.',
    readerType: 'New reader type',
    user: 'User',
    role: 'Role',
    readerQuery: 'Search users or roles',
    search: 'Search readers',
    reader: 'Reader pending announcement',
    pendingReaders: 'Requested readers (outcome pending verification)',
    clearReader: 'Clear new reader',
    moreReaders: 'More search results',
    none: 'No readers yet',
    name: 'Folder name',
    create: 'Create folder',
    retryCreate: 'Check creation result',
    storageUnavailable:
      'The recovery receipt could not be saved. No change was sent. Allow session storage for this page and retry.',
    invalidName:
      'Use a nonempty name without control characters, within 120 bytes of UTF-8. Correct the name and retry.',
    more: 'Load more collections',
    groups: 'Groups',
    moreGroups: 'Load more groups',
    empty:
      'Mention the Bot with 啟用 in the target LINE group, then continue with the same administrator.',
    readers: 'Folder access',
    revoke: 'Preview reader revocation',
    pause: 'Preview pause',
    delete: 'Preview deletion',
    confirm: 'Confirm operation',
    retryConfirm: 'Retry confirmation result',
    setupUnavailable:
      'This setup link is unavailable. Registered groups can still be managed.',
    collectionsUnavailable:
      'Collections are unavailable. Registered groups can still be managed.',
    cancel: 'Cancel',
    saved: 'Operation completed and status refreshed.',
    failed:
      'The result is unconfirmed. Check current status. Recover the same confirmation instead of creating a duplicate operation.',
    changed:
      'Authority, settings or expiry changed. Start a new request in the original group.',
    forbidden:
      'Use the same linked, current Website global Admin to manage this request.',
    sources: 'Valid sources',
    failures: 'Source save failures',
    states: {
      pending: 'Awaiting group confirmation',
      active: 'Collecting',
      paused: 'Paused',
      left: 'Bot left',
      deleting: 'Deleting',
      deleted: 'Deleted',
    },
  },
}
export function LineHarnessPage() {
  const auth = useAuth()
  const location = useLocation()
  const intent = new URLSearchParams(location.hash.slice(1)).get('intent') ?? ''
  const params = new URLSearchParams(location.search)
  const view = params.get('view')
  const recoveringGroupAction = readConfirmation(`hhc-line-harness-confirm:${auth.profile?.id}`) ||
    readCreation(`hhc-line-harness-create:${auth.profile?.id}`)
  if (!intent && !recoveringGroupAction && location.pathname === '/line-harness' && view !== 'groups' && view !== 'pending') {
    return <LineFileWorkspace key={auth.profile?.id} actor={auth.profile?.id ?? ''} />
  }
  return <HarnessPanel pendingOnly={view === 'pending'} groupId={params.get('group')} key={JSON.stringify([auth.profile?.id,intent,view,params.get('group')])} intent={intent} />
}
type Confirmation = HarnessPreview & { attempted?: boolean }
function readConfirmation(key: string): Confirmation | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (!value || typeof value !== 'object') return null
    const p = value as Record<string, unknown>
    if (
      p.attempted !== true ||
      typeof p.id !== 'string' ||
      !/^[0-9a-f-]{36}$/.test(p.id) ||
      typeof p.token !== 'string' ||
      !p.token ||
      p.token.length > 256 ||
      !['pause', 'delete', 'acl_revoke'].includes(String(p.action)) ||
      typeof p.text !== 'string' ||
      p.text.length > 5000 ||
      typeof p.expiresAt !== 'string' ||
      !Number.isFinite(Date.parse(p.expiresAt))
    )
      return null
    return value as Confirmation
  } catch {
    return null
  }
}
type CollectionCreation = { id: string; name: string }
function readCreation(key: string): CollectionCreation | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (!value || typeof value !== 'object') return null
    const p = value as Record<string, unknown>
    if (
      typeof p.id !== 'string' ||
      !/^[0-9a-f-]{36}$/.test(p.id) ||
      typeof p.name !== 'string' ||
      !p.name.trim() ||
      new TextEncoder().encode(p.name).length > 120 ||
      /[\x00-\x1f]/.test(p.name)
    )
      return null
    return { id: p.id, name: p.name }
  } catch {
    return null
  }
}
function awaitingGroupConfirmation(state: string) {
  return state === 'draft' || state === 'preview'
}

function pendingReaders(setup: HarnessSetup): HarnessSubject[] {
  if (setup.bookingOnly || setup.state === 'active') return []
  return setup.addReader ? [setup.addReader] : setup.addReaders ?? []
}

function editableSetup(state: string) {
  return state === 'bootstrap' || awaitingGroupConfirmation(state)
}

function mergeFolderChoices(existing: HarnessFolder[], page: HarnessFolderPage) {
  const choices = new Map(existing.map(folder => [folder.id, folder]))
  for (const folder of page.collections) choices.set(folder.id, folder)
  if (page.selectedCollection) choices.set(page.selectedCollection.id, page.selectedCollection)
  return [...choices.values()]
}

function ProjectorAccessPanel({ group, locale, api }: { group: string; locale: string; api: ReturnType<typeof useLineHarnessApi> }) {
  const [settings, setSettings] = useState<HarnessProjectorSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const zh = locale.startsWith('zh')
  async function load(change?: HarnessProjectorChange) {
    setBusy(true); setError(false)
    try { setSettings(change ? await api.configureProjectors(group, change) : await api.projectorSettings(group)) }
    catch { setSettings(null); setError(true) }
    finally { setBusy(false) }
  }
  return <div className="line-group-fields">
    <Button variant="outline" isDisabled={busy} onPress={() => void load()}>{zh ? '投影機操作權限' : 'Projector access'}</Button>
    {error && <p role="alert">{zh ? '無法核對目前權限。請重新載入後再操作。' : 'Unable to verify current access. Reload before changing permissions.'}</p>}
    {settings && <>
      <p>{settings.enabled ? (zh ? '本群組已開放投影機' : 'Projectors enabled for this group') : (zh ? '本群組未開放投影機' : 'Projectors disabled for this group')}</p>
      <Button variant="outline" isDisabled={busy} onPress={() => void load({ revision: settings.revision, enabled: !settings.enabled })}>{settings.enabled ? (zh ? '停用本群組' : 'Disable for group') : (zh ? '啟用本群組' : 'Enable for group')}</Button>
      {settings.enabled && <>
        {!settings.members.length && <p className="line-group-hint">{zh ? '同工在本群組向小哈提出投影機操作後，會出現在此名單。' : 'Colleagues appear here after requesting projector control from the assistant in this group.'}</p>}
        {settings.members.map(member => <div key={member.actor} className="line-group-heading">
          <span>{member.label}{settings.members.some(other => other.actor !== member.actor && other.label === member.label) ? ` (${member.actor.slice(-6)})` : ''} · {member.allowed ? (zh ? '已授權' : 'Granted') : (zh ? '未授權' : 'Not granted')}</span>
          <Button variant="outline" isDisabled={busy} onPress={() => void load({ revision: settings.revision, actor: member.actor, allowed: !member.allowed })}>{member.allowed ? (zh ? '撤銷操作權限' : 'Revoke control') : (zh ? '授予操作權限' : 'Grant control')}</Button>
        </div>)}
      </>}
    </>}
  </div>
}

function HarnessPanel({ intent, pendingOnly, groupId }: { intent: string; pendingOnly: boolean; groupId: string | null }) {
  const auth = useAuth()
  const navigate = useNavigate()
  const { locale } = useLocale()
  const t = locale.startsWith('zh') ? copy.zh : copy.en
  const recoveryKey = `hhc-line-harness-confirm:${auth.profile?.id}`
  const creationKey = `hhc-line-harness-create:${auth.profile?.id}`
  const api = useLineHarnessApi()
  const [groups, setGroups] = useState<HarnessGroup[]>([]),
    [setup, setSetup] = useState<HarnessSetup | null>(null),
    [collections, setCollections] = useState<{ id: string; name: string }[]>(
      [],
    ),
    [cursor, setCursor] = useState(''),
    [hasMore, setHasMore] = useState(false)
  const [sharing, setSharing] = useState(false),
    [collection, setCollection] = useState(''),
    [name, setName] = useState(() => readCreation(creationKey)?.name ?? ''),
    [preview, setPreview] = useState<Confirmation | null>(() =>
      readConfirmation(recoveryKey),
    ),
    [error, setError] = useState(''),
    [setupError, setSetupError] = useState(''),
    [collectionError, setCollectionError] = useState(''),
    [loadingFolders, setLoadingFolders] = useState(false),
    [notice, setNotice] = useState<'savedDraft' | 'changedSetup' | 'completed' | null>(null),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0)
  const [readerType, setReaderType] = useState<'user' | 'role'>('user'),
    [readerQuery, setReaderQuery] = useState(''),
    [readers, setReaders] = useState<HarnessSubject[] | null>(null),
    [selected, setSelected] = useState<HarnessSubject[]>([]),
    [readerPage, setReaderPage] = useState(1),
    [moreReaders, setMoreReaders] = useState(false)
  const [destinationReaders, setDestinationReaders] = useState<{
    collectionId: string
    audience: string[]
    audienceLabels: string[]
  } | null>(null)
  const [showAccess, setShowAccess] = useState(true)
  const [groupCursor, setGroupCursor] = useState('')
  const groupFilters = { ...(pendingOnly ? { pendingOnly: true } : {}), ...(groupId ? { groupId } : {}) }
  const [setupGroupName, setSetupGroupName] = useState<string>()

  const [currentReaders, setCurrentReaders] = useState<{
    group: string
    readers: {
      id: string
      type: 'user' | 'role'
      subjectId: string
      label?: string
    }[]
  } | null>(null)
  const creation = useRef<CollectionCreation | null>(readCreation(creationKey))
  function clearConfirmation() {
    try { sessionStorage.removeItem(recoveryKey) } catch { /* Recovery can safely repeat the same operation. */ }
    setPreview(null)
  }

  const setupBindingScope = useRef<Pick<HarnessSetup, 'bookingOnly'> | null>(null)
  function bindingInstruction(bookingOnly?: boolean) {
    if (bookingOnly === true) return t.bookingBinding
    if (bookingOnly === false) return t.binding
    return t.groupBinding
  }
  function failed(e: unknown, scope = setupBindingScope.current) {
    setNotice(null)
    if (e instanceof ApiError && [401, 403, 409].includes(e.status)) {
      setSetup(null)
      setGroups([])
      setPreview((current) => (current?.attempted ? current : null))
      setCollections([])
      setReaders(null)
      setSelected([])
      setCurrentReaders(null)
    }
    setError(
      e instanceof ApiError && e.code === 'admin_binding_required'
        ? bindingInstruction(scope?.bookingOnly)
        : e instanceof ApiError && e.code === 'group_membership_required'
          ? t.membership
          : e instanceof ApiError && e.status === 409
            ? t.changed
            : e instanceof ApiError && e.status === 403
              ? t.forbidden
              : t.failed,
    )
  }
  useEffect(() => {
    let current = true
    setupBindingScope.current = null
    setBusy(true)
    setError('')
    setSetupError('')
    setSetupGroupName(undefined)
    setGroupCursor('')
    setCollectionError('')
    setLoadingFolders(false)
    setPreview((current) => (current?.attempted ? current : null))
    setSetup(null)
    setDestinationReaders(null)
    setCollections([])
    setCursor('')
    setHasMore(false)
    setGroups([])
    setCurrentReaders(null)
    setReaders(null)
    setSelected([])
    let denied = false
    const authorityFailure = (e: unknown) =>
      e instanceof ApiError && [401, 403].includes(e.status)
    api
      .groups(groupFilters)
      .then((g) => {
        if (!current || denied) return
        setGroups(g.groups)
        setGroupCursor(g.hasMore ? g.cursor ?? '' : '')
      })
      .catch((e) => {
        if (!current) return
        denied ||= authorityFailure(e)
        failed(e)
      })
      .finally(() => {
        if (current) setBusy(false)
      })
    if (intent) {
      api
        .setup(intent)
        .then((s) => {
          if (!current || denied) return
          setupBindingScope.current = { bookingOnly: s.bookingOnly }
          setSetup(s)
          setSharing(!s.bookingOnly && Boolean(s.sharing))
          setCollection(s.bookingOnly ? '' : s.collectionId ?? '')
          setSelected(pendingReaders(s))
          setReaderType(s.addReader?.type ?? 'user')
          setReaderQuery('')
          setMoreReaders(false)
          if (s.groupId) {
            api.groups({ groupId: s.groupId }).then(page => {
              if (current && !denied) setSetupGroupName(page.groups.find(g => g.id === s.groupId)?.display_name)
            }).catch(e => {
              if (current && !denied && authorityFailure(e)) { denied = true; failed(e) }
            })
          }
          if (s.bookingOnly || s.state === 'binding_required') return
          const loadFolders = editableSetup(s.state)
            ? api.collections('', intent)
            : s.sharing && s.collectionId
              ? api.collectionById(s.collectionId).then(folder => ({
                  collections: folder ? [folder] : [],
                  hasMore: false,
                  cursor: undefined,
                }))
              : null
          if (!loadFolders) return
          setLoadingFolders(true)
          loadFolders.then((c) => {
              if (!current || denied) return
              setCollections(existing => mergeFolderChoices(existing, c))
              setCursor(c.cursor ?? '')
              setHasMore(c.hasMore)
            })
            .catch((e) => {
              if (!current || denied) return
              if (authorityFailure(e) || (e instanceof ApiError && e.status === 409)) {
                denied = true
                failed(e)
              } else setCollectionError(t.collectionsUnavailable)
            })
            .finally(() => {
              if (current && !denied) setLoadingFolders(false)
            })
        })
        .catch((e) => {
          if (!current || denied) return
          if (authorityFailure(e)) {
            denied = true
            failed(e)
          } else setSetupError(t.setupUnavailable)
        })
    }
    return () => {
      current = false
    }
    // Unsubmitted approvals are discarded on account/flow changes. Submitted receipts remain actor-scoped for recovery.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, intent, reload, pendingOnly, groupId])
  async function run(action: () => Promise<void>, scope = setupBindingScope.current) {
    setBusy(true)
    setError('')
    setNotice(null)
    try {
      await action()
    } catch (e) {
      failed(e, scope)
    } finally {
      setBusy(false)
    }
  }
  function selectDestination(id: string, fresh = false) {
    setCollection(id)
    setDestinationReaders(fresh ? { collectionId: id, audience: [], audienceLabels: [] } : null)
    setSelected([])
    setReaderQuery('')
    setReaders(null)
    setMoreReaders(false)
  }
  async function save() {
    await run(async () => {
      try {
        const updated = await api.configure(intent, {
          sharing: !setup!.bookingOnly && sharing,
          expectedRevision: setup!.revision!,
          ...(setup?.maxUserReaders === 5 ? { maxUserReaders: 5 } : {}),
          ...(!setup!.bookingOnly && sharing
            ? {
                collectionId: collection,
                ...(selected.length > 1
                  ? { addReaders: selected.map(({ id }) => ({ id, type: 'user' as const })) }
                  : selected.length === 1
                    ? { addReader: { id: selected[0].id, type: selected[0].type } }
                    : {}),
              }
            : {}),
        })
        setSetup(updated)
        setDestinationReaders(null)
        setupBindingScope.current = { bookingOnly: updated.bookingOnly }
        setSharing(!updated.bookingOnly && Boolean(updated.sharing))
        setCollection(updated.bookingOnly ? '' : updated.collectionId ?? '')
        setSelected(pendingReaders(updated))
        if (updated.state === 'binding_required') {
          setSetupGroupName(undefined)
          setCollections([])
          setReaders(null)
          setCurrentReaders(null)
        }
        if (awaitingGroupConfirmation(updated.state)) {
          setNotice('savedDraft')
        }
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 409) throw e
        setNotice('changedSetup')
        setReload(n => n + 1)
        return
      }
    })
  }
  async function searchReaders(page = 1) {
    await run(async () => {
      const r = await api.subjects(readerType, readerQuery.trim(), page)
      if (r.subjects.some(subject => subject.type !== readerType || !subject.id || !subject.label?.trim())) {
        throw new Error('Unexpected reader search result')
      }
      setReaders(page === 1 ? r.subjects : [
        ...(readers ?? []), ...r.subjects.filter(item => !readers?.some(previous => previous.id === item.id)),
      ])
      setReaderPage(r.page)
      setMoreReaders(r.hasMore)
    })
  }
  async function create() {
    if (
      !creation.current &&
      (!name.trim() ||
        new TextEncoder().encode(name.trim()).length > 120 ||
        Array.from(name).some((char) => char.charCodeAt(0) < 32))
    ) {
      setError(t.invalidName)
      return
    }
    await run(async () => {
      const fresh = !creation.current
      const op = creation.current ?? {
        id: crypto.randomUUID(),
        name: name.trim(),
      }
      try {
        sessionStorage.setItem(creationKey, JSON.stringify(op))
      } catch {
        setError(t.storageUnavailable)
        return
      }
      creation.current = op
      let c: { id: string; name: string }
      try {
        c = await api.createCollection(op.id, op.name)
      } catch (e) {
        if (e instanceof ApiError && e.status === 400) {
          creation.current = null
          try {
            sessionStorage.removeItem(creationKey)
          } catch {
            /* Storage may be unavailable. */
          }
          setError(t.invalidName)
          return
        }
        throw e
      }
      creation.current = null
      try {
        sessionStorage.removeItem(creationKey)
      } catch {
        /* Storage may be unavailable. */
      }
      setCollections((old) => [...old.filter((x) => x.id !== c.id), c])
      selectDestination(c.id, fresh)
      setName('')
      setShowAccess(true)
      setNotice('completed')
    })
  }
  async function confirm() {
    if (!preview) return
    const operation = { ...preview, attempted: true }
    try {
      sessionStorage.setItem(recoveryKey, JSON.stringify(operation))
    } catch {
      setError(t.storageUnavailable)
      return
    }
    setPreview(operation)
    await run(async () => {
      try {
        await api.confirm(preview.id, preview.token)
      } catch (e) {
        if (e instanceof ApiError && [401, 403, 409].includes(e.status))
          clearConfirmation()
        throw e
      }
      clearConfirmation()
      setNotice('completed')
      setReload((x) => x + 1)
    })
  }
  const selectedFolder = collections.find(folder => folder.id === collection)
  const destinationReady = !loadingFolders && (!sharing || Boolean(selectedFolder))
  const destination = !sharing || !selectedFolder ? null :
    setup?.sharing && setup.collectionId === collection ? setup :
    destinationReaders?.collectionId === collection ? destinationReaders : null
  const audience = destination?.audience
  const labels = destination?.audienceLabels ?? audience
  const audienceKnown = Array.isArray(audience)
  const lookupGroup = setup && editableSetup(setup.state) && sharing && selectedFolder &&
    !destination && setup.groupId
  useEffect(() => {
    if (!lookupGroup) return
    let current = true
    // The group reader endpoint only describes its live folder, never an arbitrary draft.
    api.readers(lookupGroup).then(page => {
      if (!current || page.collectionId !== collection ||
        !Array.isArray(page.readers) || page.readers.some(r =>
          !['user', 'role'].includes(r.type) || !r.subjectId?.trim())) return
      setDestinationReaders({
        collectionId: collection,
        audience: page.readers.map(r => `${r.type}:${r.subjectId}`),
        audienceLabels: page.readers.map(r => r.label || r.subjectId),
      })
    }).catch(e => {
      if (current && e instanceof ApiError && [401, 403].includes(e.status)) failed(e)
    })
    return () => { current = false }
  }, [api, lookupGroup, collection])
  const savedReaders = setup ? pendingReaders(setup) : []
  const maxReaders = readerType === 'user' && setup?.maxUserReaders === 5 ? 5 : 1
  const limit = audienceKnown ? Math.max(0, Math.min(maxReaders, 128 - audience.length)) : maxReaders
  const unsaved = setup && editableSetup(setup.state) && !setup.bookingOnly && (
    sharing !== Boolean(setup.sharing) || (sharing && (
      collection !== (setup.collectionId ?? '') ||
      selected.length !== savedReaders.length ||
      selected.some((item, index) => item.id !== savedReaders[index]?.id || item.type !== savedReaders[index]?.type)
    ))
  )
  const saveAction = setup && editableSetup(setup.state) && (
    <>
      {!setup.bookingOnly && <p className="line-group-hint">{t.handoff}</p>}
      <Button
        isDisabled={busy || (sharing && (!selectedFolder || selected.length > limit))}
        onPress={() => void save()}
      >
        {t.save}
      </Button>
      {notice === 'savedDraft' && destinationReady && !unsaved && setup.id === intent &&
        awaitingGroupConfirmation(setup.state) && (
          <p role="status">{setup.bookingOnly ? t.bookingBack : t.back}</p>
        )}
    </>
  )
  return (
    <div className={`page-stack line-groups-page${setup && !setup.bookingOnly ? ' line-setup-workspace' : ''}`}>
      <AdminPageHeader
        title={setup ? t.setup : t.title}
        backLink={intent ? { to: '/line-harness', label: locale.startsWith('zh') ? '返回檔案工作區' : 'Back to files' } : undefined}
        actions={<Button
          variant="outline"
          isDisabled={busy}
          onPress={() => { setNotice(null); setReload((x) => x + 1) }}
        >
          {t.reload}
        </Button>}
      />
      {!intent && <LineWorkspaceNav active={pendingOnly ? 'pending' : 'groups'} />}
      {!intent && !pendingOnly && !groupId && <LineSetupGuide expanded={!busy && !error && groups.length === 0} />}
      {setup && !setup.bookingOnly && setup.state !== 'binding_required' && <LineSetupGuide />}
      {busy ? <p role="status">{t.loading}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {notice === 'completed' && <p role="status">{t.saved}</p>}
      {notice === 'changedSetup' && setup?.id === intent && editableSetup(setup.state) && (
        <p role="status">{sharing && !setup.bookingOnly ? t.reviewDestination : t.reviewSettings}</p>
      )}
      {setupError ? <p role="alert">{setupError}</p> : null}
      {collectionError ? <p role="alert">{collectionError}</p> : null}
      {creation.current ? (
        <Card className="line-group-panel">
          <h2>{t.retryCreate}</h2>
          <TextField value={creation.current.name} isDisabled>
            <Label>{t.name}</Label>
            <Input />
          </TextField>
          <Button
            variant="outline"
            isDisabled={busy}
            onPress={() => void create()}
          >
            {t.retryCreate}
          </Button>
        </Card>
      ) : null}
      {setup ? (
        <div className="line-setup-columns">
        <Card className="line-group-panel">
          <div className="line-group-heading">
            <h2>{setupGroupName ?? groups.find((g) => g.id === setup.groupId)?.display_name ?? t.setup}</h2>
            <Button variant="ghost" onPress={() => navigate('/line-harness?view=groups')}>
              {t.list}
            </Button>
          </div>
          {setup.state === 'binding_required' ? (
            <p>{bindingInstruction(setup.bookingOnly)}</p>
          ) : (
            <>
              <p role="status">
                {unsaved ? t.unsaved : setup.state === 'active' ? t.active : awaitingGroupConfirmation(setup.state) ? t.draft
                  : setup.state === 'bootstrap' ? (locale.startsWith('zh') ? '設定草稿尚未儲存' : 'Setup has not been saved')
                  : (locale.startsWith('zh') ? '啟用結果待核對，請重新整理' : 'Checking activation outcome; refresh for status')}
              </p>
              {editableSetup(setup.state) ? (
                <>
                  {!setup.bookingOnly && !busy && !error && destinationReady && !notice && !unsaved && awaitingGroupConfirmation(setup.state) && (
                    <p className="line-group-hint">{t.resume}</p>
                  )}
                  {!setup.bookingOnly && <Switch
                    label={t.share}
                    isSelected={sharing}
                    onChange={(value) => {
                      setSharing(value)
                      setSelected([])
                      setReaders(null)
                      setMoreReaders(false)
                    }}
                    isDisabled={busy}
                  />}
                  {!setup.bookingOnly && !sharing && (
                    <p className="line-group-hint">{locale.startsWith('zh')
                      ? '只收錄到群組。若原本已分享，設定生效後會停止提供本群附件給 Presenter。'
                      : 'Collect in the group only. Existing Presenter sharing for this group will stop on confirmation.'}</p>
                  )}
                  {!setup.bookingOnly && sharing ? (
                    <>
                      <p className="line-setup-note">{t.folderHint}</p>
                      {collections.length ? (
                        <Select
                          label={t.dataset}
                          placeholder={t.chooseFolder}
                          selectedKey={collection || undefined}
                          onSelectionChange={(key) => {
                            selectDestination(String(key ?? ''))
                          }}
                          items={collections.map((c) => ({
                            id: c.id,
                            label: c.name,
                          }))}
                          isDisabled={busy}
                        />
                      ) : null}
                      {hasMore ? (
                        <Button
                          variant="outline"
                          isDisabled={busy}
                          onPress={() =>
                            void run(async () => {
                              const c = await api.collections(cursor, intent)
                              setCollections((old) => mergeFolderChoices(old, c))
                              setCursor(c.cursor ?? '')
                              setHasMore(c.hasMore)
                            })
                          }
                        >
                          {t.more}
                        </Button>
                      ) : null}
                      {!creation.current ? (
                        <details
                          className="line-group-details"
                          open={collections.length === 0}
                        >
                          <summary>{t.create}</summary>
                          <div className="line-group-fields">
                            <TextField
                              value={name}
                              onChange={setName}
                              isDisabled={busy || creation.current !== null}
                            >
                              <Label>{t.name}</Label>
                              <Input maxLength={120} />
                            </TextField>
                            <Button
                              variant="outline"
                              isDisabled={busy || !name.trim()}
                              onPress={() => void create()}
                            >
                              {t.create}
                            </Button>
                          </div>
                        </details>
                      ) : null}
                      {collection ? (
                        <>
                          {audienceKnown && audience.length === 0 && !selected.length &&
                            <p role="status">{t.noAudience}</p>}
                          {!loadingFolders && !selectedFolder && <p>{locale.startsWith('zh') ? '目前無法核對已選資料夾。請從可用清單重新選擇，或建立專用資料夾。' : 'The selected folder could not be verified. Choose an available folder or create one.'}</p>}
                          <p>
                            {!audienceKnown
                              ? selectedFolder && t.pendingAudience
                              : audience.length !== 0 && `${t.audience}：${labels?.join('、') || t.none}`}
                          </p>
                        </>
                      ) : null}
                      <details
                        className="line-group-details"
                        hidden={!selectedFolder || (!audienceKnown && !selected.length)}
                        open={showAccess || selected.length > 0}
                        onToggle={(e) => setShowAccess(e.currentTarget.open)}
                      >
                        <summary>{t.access}</summary>
                        <div className="line-group-fields">
                          <Select
                            label={t.readerType}
                            selectedKey={readerType}
                            items={[
                              { id: 'user', label: t.user },
                              { id: 'role', label: t.role },
                            ]}
                            isDisabled={busy || selected.length > 0}
                            onSelectionChange={(key) => {
                              setReaderType(key === 'user' ? 'user' : 'role')
                              setReaderQuery('')
                              setReaders(null)
                              setMoreReaders(false)
                            }}
                          />
                          <p className="line-group-hint">
                            {readerType === 'role' ? t.roleHint : maxReaders === 5 ? t.multi : t.single}
                            {limit < maxReaders && <> {t.capacity}</>}
                            {selected.length > 0 && <> {t.changeType}</>}
                          </p>
                          <TextField
                            value={readerQuery}
                            onChange={(value) => {
                              setReaderQuery(value)
                              setReaders(null)
                              setMoreReaders(false)
                            }}
                            isDisabled={busy}
                          >
                            <Label>{t.readerQuery}</Label>
                            <Input maxLength={120} placeholder={readerType === 'user' ? t.email : t.role} />
                          </TextField>
                          <Button
                            variant="outline"
                            isDisabled={busy || !selectedFolder || !audienceKnown}
                            onPress={() => void searchReaders()}
                          >
                            {t.search}
                          </Button>
                          {readers?.length === 0 && !moreReaders && <p role="status">{t.emptySearch}</p>}
                          {readers?.length ? (
                            <ul className="line-reader-list">
                              {readers.map((item) => {
                                const existing = audienceKnown && audience.includes(`${item.type}:${item.id}`)
                                const picked = selected.some(r => r.id === item.id)
                                const action = existing ? t.existing : picked ? t.selected : t.add
                                return <li key={item.id}>
                                  <span>{item.label} <code>#{item.id.slice(-6)}</code></span>
                                  <Button
                                    variant="outline"
                                    aria-label={`${action} ${item.label} #${item.id.slice(-6)}`}
                                    isDisabled={busy || !audienceKnown || existing || picked || selected.length >= limit}
                                    onPress={() => setSelected([...selected, item])}
                                  >{action}</Button>
                                </li>
                              })}
                            </ul>
                          ) : null}
                          {moreReaders ? (
                            <Button
                              variant="outline"
                              isDisabled={busy}
                              onPress={() => void searchReaders(readerPage + 1)}
                            >
                              {t.moreReaders}
                            </Button>
                          ) : null}
                          {selected.length > 0 && (
                            <div className="line-reader-selection">
                              <strong aria-live="polite">{t.reader} · {selected.length} / {limit}</strong>
                              <ul className="line-reader-list">
                                {selected.map(item => <li key={item.id}>
                                  <span>{item.label} <code>#{item.id.slice(-6)}</code></span>
                                  <Button
                                    variant="ghost"
                                    aria-label={selected.length === 1 ? t.clearReader : `${t.clearReader} ${item.label} #${item.id.slice(-6)}`}
                                    isDisabled={busy}
                                    onPress={() => setSelected(selected.filter(r => r.id !== item.id))}
                                  >{t.clearReader}</Button>
                                </li>)}
                              </ul>
                            </div>
                          )}
                        </div>
                      </details>
                      {collection && <p className="line-setup-note">{locale.startsWith('zh') ? '新增讀者也能讀取仍在分享的舊檔。更換資料夾後，原資料夾會停止分享本群附件，舊檔不搬移。重新啟用或切回時，所有讀者可能重新看到未到期且未撤銷的舊檔。' : 'New readers can also access previously shared files that are still available. Switching folders stops this group’s previous shares. Files are not moved. Re-enabling or returning to the same folder may restore access to unexpired, unrevoked files for all readers, including new ones.'}</p>}
                    </>
                  ) : null}
                  {setup.bookingOnly && saveAction}
                </>
              ) : null}
            </>
          )}
        </Card>
        {!setup.bookingOnly && setup.state !== 'binding_required' && <Card className="line-setup-summary line-group-panel">
          <h3>{locale.startsWith('zh') ? '設定摘要' : 'Setup summary'}</h3>
          <dl>
            <dt>{t.groups}</dt><dd>{setupGroupName ?? groups.find(g => g.id === setup.groupId)?.display_name ?? t.setup}</dd>
            {sharing && <><dt>{locale.startsWith('zh') ? '分享目的地' : 'Share destination'}</dt><dd>{selectedFolder?.name ?? (loadingFolders ? t.loading : editableSetup(setup.state) ? t.chooseFolder : t.originalFolderUnavailable)}</dd>
              <dt>{locale.startsWith('zh') ? '既有讀者' : 'Existing readers'}</dt><dd>{audienceKnown
                ? labels?.join('、') || t.none : editableSetup(setup.state) ? t.checkLater : t.unknownReaders}</dd>
              {(editableSetup(setup.state) || setup.state === 'announcing' || setup.state === 'unknown') &&
                <><dt>{editableSetup(setup.state) ? t.reader : t.pendingReaders}</dt><dd>{selected.length
                ? selected.map(item => <div key={item.id}>{item.type === 'role' ? t.role : t.user} · {item.label} <code>#{item.id.slice(-6)}</code></div>)
                : locale.startsWith('zh') ? '未新增' : 'None added'}</dd></>}</>}
            {!sharing && <><dt>{t.share}</dt><dd>{locale.startsWith('zh') ? '只收錄' : 'Collection only'}</dd></>}
            <dt>{locale.startsWith('zh') ? '收錄期限' : 'Retention'}</dt><dd>{locale.startsWith('zh') ? '90 天' : '90 days'}</dd>
          </dl>
          {saveAction}
          {audienceKnown && setup.state === 'active' && (setup.audience?.length || setup.audienceLabels?.length) ?
            <p className="line-setup-note">{t.syncHint}</p> : null}
        </Card>}
        </div>
      ) : null}
      {preview ? (
        <Card className="line-group-panel">
          <h2>
            {preview.action === 'acl_revoke'
              ? t.revoke
              : preview.action === 'pause'
                ? t.pause
                : t.delete}
          </h2>
          <p>{preview.text}</p>
          <Button
            isDisabled={
              busy ||
              (!preview.attempted &&
                Date.parse(preview.expiresAt) <= Date.now())
            }
            onPress={() => void confirm()}
          >
            {preview.attempted ? t.retryConfirm : t.confirm}
          </Button>
          <Button
            variant="ghost"
            isDisabled={busy || preview.attempted}
            onPress={() => setPreview(null)}
          >
            {t.cancel}
          </Button>
        </Card>
      ) : null}
      {!setup ? (
        <section className="line-group-list" aria-label={t.groups}>
          {groupId && <Link to="/line-harness?view=groups">{t.list}</Link>}
          {pendingOnly && <p>{locale.startsWith('zh') ? '本人尚未完成的設定，包含未儲存的草稿與待確認的變更。' : 'Your unfinished setups, including unsaved drafts and changes awaiting confirmation.'}</p>}
          {!busy && !error && !groups.length ? <p>{groupId ? (locale.startsWith('zh') ? '找不到指定的群組。' : 'Group unavailable.') : pendingOnly ? (locale.startsWith('zh') ? '目前沒有待完成設定' : 'No setups awaiting review') : t.empty}</p> : null}
          {groups.map((g) => (
            <Card key={g.id} className="line-group-panel">
              <div className="line-group-heading">
                <h3>{g.display_name ?? t.title}</h3>
                <span>{t.states[g.state as keyof typeof t.states] ?? g.state}</span>
              </div>
              {!g.bookingOnly && <p className="line-group-hint">
                {t.sources} {g.source_count} · <span className={g.failed_count ? 'line-issue' : undefined}>{t.failures} {g.failed_count}</span>
              </p>}
              {!g.bookingOnly && <div className="line-group-links">
                {g.collection_id && g.sharing_enabled && g.state === 'active' && (
                  <Link to={`/line-harness?folder=${encodeURIComponent(g.collection_id)}`}>{locale.startsWith('zh') ? '查看分享資料夾' : 'View shared folder'}</Link>
                )}
                {g.state === 'active' && !g.sharing_enabled && <span>{locale.startsWith('zh') ? '只收錄，未分享至 Presenter' : 'Collection only, no Presenter sharing'}</span>}
                <Link to={`/line-harness?inbox=1&group=${encodeURIComponent(g.id)}`}>{locale.startsWith('zh') ? '查看本群待處理的分享附件' : 'View shared attachments needing attention in this group'}</Link>
              </div>}
              {!['deleting', 'deleted', 'left'].includes(g.state) ? (
                <Button
                  isDisabled={busy || preview?.attempted}
                  onPress={() =>
                    void run(async () => {
                      const next = await api.startSetup(g.id)
                      navigate(`/line-harness#intent=${next.id}`)
                    }, { bookingOnly: g.bookingOnly })
                  }
                >
                  {g.pendingSetup || g.state === 'pending' ? t.continue : t.edit}
                </Button>
              ) : null}
              <details className="line-group-details">
                <summary>{t.advanced}</summary>
                <div className="line-group-fields">
                  {g.state === 'active' && !g.bookingOnly && <ProjectorAccessPanel group={g.id} locale={locale} api={api} />}
                  {!g.bookingOnly && g.collection_id &&
                  !['deleting', 'deleted'].includes(g.state) ? (
                    <>
                      <Button
                        variant="outline"
                        isDisabled={busy}
                        onPress={() =>
                          void run(async () => {
                            setCurrentReaders(null)
                            const r = await api.readers(g.id)
                            if (r.collectionId !== g.collection_id) {
                              setError(t.mismatch)
                              return
                            }
                            setCurrentReaders({
                              group: g.id,
                              readers: r.readers,
                            })
                          })
                        }
                      >
                        {t.readers}
                      </Button>
                      {currentReaders?.group === g.id ? (
                        <ul>
                          {currentReaders.readers.map((r) => (
                            <li key={r.id}>
                              {r.type === 'role' ? t.role : t.user}{' '}
                              {r.label ?? r.subjectId}{' '}
                              <Button
                                variant="outline"
                                isDisabled={busy || preview?.attempted}
                                onPress={() =>
                                  void run(async () =>
                                    setPreview(
                                      await api.previewRevoke(
                                        g.id,
                                        r.id,
                                        Number(g.revision),
                                      ),
                                    ),
                                  )
                                }
                              >
                                {t.revoke}
                              </Button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </>
                  ) : null}
                  {!['deleting', 'deleted'].includes(g.state) ? (
                    <>
                      <Button
                        variant="outline"
                        isDisabled={busy || preview?.attempted}
                        onPress={() =>
                          void run(async () =>
                            setPreview(
                              await api.preview(
                                g.id,
                                'pause',
                                Number(g.revision),
                              ),
                            ),
                          )
                        }
                      >
                        {t.pause}
                      </Button>
                      <Button
                        variant="outline"
                        isDisabled={busy || preview?.attempted}
                        onPress={() =>
                          void run(async () =>
                            setPreview(
                              await api.preview(
                                g.id,
                                'delete',
                                Number(g.revision),
                              ),
                            ),
                          )
                        }
                      >
                        {t.delete}
                      </Button>
                    </>
                  ) : null}
                </div>
              </details>
            </Card>
          ))}
          {groupCursor ? (
            <Button
              variant="outline"
              isDisabled={busy}
              onPress={() =>
                void run(async () => {
                  const r = await api.groups({ ...groupFilters, cursor: groupCursor })
                  setGroups((old) => [...old, ...r.groups])
                  setGroupCursor(r.hasMore ? r.cursor ?? '' : '')
                })
              }
            >
              {t.moreGroups}
            </Button>
          ) : null}
        </section>
      ) : null}
    </div>
  )
}

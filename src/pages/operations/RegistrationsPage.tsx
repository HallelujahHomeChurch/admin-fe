import { flushSync } from 'react-dom'
import { OfficeClock, useOfficeClock } from './office-session'
import { AnnualWorkbookOAuthContext,AnnualWorkbookOAuthSession } from './annual-workbook-oauth-session'
import { createTicketDraftStore, DraftContext } from './ticket-draft'
import { useStaffCopy } from '../../preferences/staff-copy'
import { registrationFailureStatus } from './registration-receipts'
import { pilotRetention, pilotRetentionWarning } from './registration-pilot'
import { Button, DataTableFrame, Modal, PaginationBar, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useAuth } from '../../auth/auth-context'
import { AdminPageHeader, AdminSectionCard } from '../../components/patterns'
import { RegistrationCheckIn, type CheckInSource } from '../../features/registration/RegistrationCheckIn'
import { createRegistrationRosterSource } from './registration-roster-source'
import { RegistrationRoster } from '../../features/registration/RegistrationRoster'
import { CompanionDesk } from './CompanionDesk'
import { TravelDesk } from './TravelDesk'
import type { HandoffAttempts } from './HandoffDesk'
import { ReportDesk } from './ReportDesk'
import { SurfaceDesk } from './SurfaceDesk'
import { WindowMemory } from './window-draft'
import { denied, directoryMessage } from './window-names'
import { AnnualLoading, AnnualMore, AnnualReturn } from './AnnualControls'
import { RegistrationWindows, type WindowRoute } from './RegistrationWindows'
import { ProgramDesk } from './ProgramDesk'
import { GroupDesk } from './GroupDesk'
import { RegistrationFamily } from './RegistrationFamily'
import { OfficeCooldowns,useCooldownChannel } from './useOfficeCooldown'
import { AnnualFeeGate, AnnualFeeLink } from './fees/AnnualFeeGate'
import { clearFeeDraft, type FeeMemory } from './fees/entry'
import { RegistrationFees } from './RegistrationFees'
import { paymentSource, registrationGrants } from './registration-finance'
import { readPass } from '../../features/registration/readPass'
import { hasCapability, hasPermission, routeCapabilities } from '../../lib/access-control'
import type { OperationsApi } from '../../lib/operations-api'
import { eventTitle, taipei } from './registration-time'
import { PartyReview } from './CancellationReview'
import { RegistrationSettings, type NewEventDraft } from './RegistrationSettings'
import type { Draft } from './registration-program'
import type { placements } from './registration-surface'

// Owned by the identity-keyed session. Never cache a public link, a decision,
// a command, an operation ID or an attendee projection.
type EditorDraft = { event: string; version: string; program?: string } & (
  | { tab: '表單與年度複製'; draft: Draft }
  | { tab: '公開資訊'; revision?: string; start: string; end: string; position: keyof typeof placements }
)
export type EditorMemory = RefObject<EditorDraft | undefined>

type Client = OperationsApi['registrations']
type Events = Awaited<ReturnType<Client['queryRegistrationEvents']>>
type Tab = '同行與室友' | '申請審核' | '公開資訊' | '交通審核' | '報表與統計' | '表單與年度複製' | '分房與分組' | '取消待審' | '報名名冊' | '現場報到' | '活動設定'
const permission = routeCapabilities['/operations/registrations']
const pageSize = 10
function mayReadDirectory(profile: Awaited<ReturnType<Session['refresh']>>) {
  return hasPermission(profile, 'memberships:read') || hasPermission(profile, 'memberships:manage')
}

export function RegistrationsPage() {
  const tr = useStaffCopy()

  const { operationsApi, profile, status, authorizationStatus, refreshProfile } = useAuth()
  if (!profile || status !== 'authenticated' || authorizationStatus !== 'available' || !hasCapability(profile, permission))
    return <p role="alert">{tr("請重新確認報名管理權限。")}</p>
  if (!('registrations' in operationsApi)) return <p role="alert">{tr("此環境未啟用報名管理。")}</p>
  return <RegistrationSession key={JSON.stringify([profile.id, profile.annualDesk, profile.permissions?.toSorted(), profile.roles?.toSorted()])}
    id={profile.id} refresh={refreshProfile} client={operationsApi.registrations} />
}

type Session = { id: string; client: Client; refresh: ReturnType<typeof useAuth>['refreshProfile'] }

// The transport gets the cancellation signal. Also settle the local wait when
// a session refresh or an upstream dependency does not observe cancellation.
async function readWithDeadline<T>(read: (signal: AbortSignal) => Promise<T>, owner: AbortSignal): Promise<T> {
  owner.throwIfAborted()
  const timeout = new AbortController()
  const signal = AbortSignal.any([owner, timeout.signal])
  const timer = setTimeout(() => timeout.abort(new DOMException('Read timed out', 'TimeoutError')), 10000)
  let cancel!: () => void
  const aborted = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
  })
  try {
    return await Promise.race([read(signal), aborted])
  } finally {
    signal.removeEventListener('abort', cancel)
    clearTimeout(timer)
  }
}

function RegistrationSession(props: Session) {
  // Navigation and draft state are scoped to the current identity and grants.
  const [draftStore]=useState(createTicketDraftStore)
  const [workbookOAuth]=useState(()=>new AnnualWorkbookOAuthSession())
  const [memory] = useState(() => new WindowMemory())
  const [cooldowns]=useState({})
  useCooldownChannel(cooldowns)
  const [feeMemory] = useState<FeeMemory>({})
  const route = useRef<WindowRoute>(undefined)
  const retries = useState<Record<string, string>>({})
  const editor = useRef<EditorDraft | undefined>(undefined)
  const [draft, setDraft] = useState<NewEventDraft>()
  const [revision, setRevision] = useState(0)
  const tr=useStaffCopy()
  const lock=useCallback(()=>{
    workbookOAuth.cancel()
    memory.clearDraft()
    clearFeeDraft(feeMemory)
    feeMemory.location=undefined
    editor.current=undefined
    draftStore.clear()
    setDraft(undefined)
  },[memory,feeMemory,draftStore,workbookOAuth])
  const {clock,state}=useOfficeClock(lock)
  useLayoutEffect(()=>{
    clock.recoverAccess=()=>{
      if(!clock.capturePeople||!clock.visible())return false
      // Re-enter through the same identity, grant and revision checks as tab restoration.
      clock.capturePeople()
      draftStore.captureUnsent?.()
      memory.suspend()
      flushSync(()=>{setReturned(true);setRevision(n=>n+1)})
      return true
    }
    return ()=>{clock.recoverAccess=undefined}
  },[clock,draftStore,memory])
  const [hidden, setHidden] = useState(document.hidden)
  const [returned,setReturned] = useState(false)
  const [page, setPage] = useState(1)
  useLayoutEffect(() => {
    // A single restoration can dispatch both visibilitychange and pageshow.
    let suspended = document.hidden
    function suspend() {
      if (suspended) return
      memory.suspend()
      suspended = true
      // Finish removing protected DOM even if the browser restores in the same turn.
      flushSync(()=>setHidden(true))
    }
    function resume() {
      if (document.hidden) return suspend()
      if (!suspended) return
      memory.checkExpiry()
      suspended = false
      setReturned(true)
      setHidden(false)
    }
    const leave=()=>{workbookOAuth.cancel();suspend()}
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      clearFeeDraft(feeMemory)
      feeMemory.interrupted=undefined
      feeMemory.location=undefined
      memory.clearDraft()
      memory.pending.clear()
      draftStore.clear()
      workbookOAuth.cancel()
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [memory,feeMemory,draftStore,workbookOAuth])
  if (hidden) return state !== 'locked' && typeof route.current === 'object' && clock.navigation && !feeMemory.location
    ? <OfficeClock.Provider value={clock}><AnnualReturn/></OfficeClock.Provider> : null
  if(state==='locked')return <AdminSectionCard title={tr('閒置已滿 30 分鐘，已隱藏資料並清除暫存。')}>
    <Button onPress={()=>{clock.restart();setRevision(n=>n+1)}}>{tr('重新確認權限')}</Button>
  </AdminSectionCard>
  return <OfficeClock.Provider value={clock}>
    {state==='warning' && <p role="alert">{tr('已閒置 29 分鐘，請操作畫面以繼續工作。')}</p>}
    <AnnualWorkbookOAuthContext.Provider value={workbookOAuth}><DraftContext.Provider value={draftStore}><OfficeCooldowns.Provider value={cooldowns}><AnnualFeeGate memory={feeMemory} client={props.client}><Workspace {...props} memory={memory} route={route} initialVisit={!returned && revision === 0} retries={retries} editor={editor} key={page + '-' + revision} page={page}
    draft={draft} saveDraft={setDraft} go={setPage}
    reload={() => { editor.current = undefined; setDraft(undefined); setRevision(value => value + 1) }} /></AnnualFeeGate></OfficeCooldowns.Provider></DraftContext.Provider></AnnualWorkbookOAuthContext.Provider></OfficeClock.Provider>
}

function Workspace({ memory, route, initialVisit, id, client, refresh, page, go, reload, draft, saveDraft, editor, retries }: Session & {
  memory: WindowMemory
  route: RefObject<WindowRoute>
  initialVisit: boolean
  retries: HandoffAttempts
  editor: EditorMemory
  draft?: NewEventDraft
  saveDraft: (draft?: NewEventDraft) => void
  page: number
  go: (page: number) => void
  reload: () => void
}) {
  const tr = useStaffCopy()

  const { api, operationsApi,profile } = useAuth()
  const windows = 'windows' in operationsApi && operationsApi.windows
  const [directoryAllowed, setDirectoryAllowed] = useState(false)
  const [assigned, setAssigned] = useState(false)
  const [scheduling, schedule] = useState(false)
  const direct = !!windows && !draft
  const [reviewing, review] = useState(false)
  const [grants, setGrants] = useState(registrationGrants([]))
  const [data, setData] = useState<Events>()
  const [error, setError] = useState('')
  const [selection, select] = useState<{event: Events['rows'][number]; tab: Tab}>()
  const [detailEvent, setDetailEvent] = useState<Events['rows'][number]>()
  const [eventSort, setEventSort] = useState<{ key: 'title' | 'status' | 'capacity'; direction: SortDirection } | null>(null)
  const [discarded, markDiscarded] = useState(false)
  const [creating, setCreating] = useState(!!draft)
  const [session] = useState(() => crypto.randomUUID())
  const loadImports = useCallback((signal: AbortSignal) =>
    readWithDeadline(read => client.queryRegistrationEvents({ page, pageSize }, read), signal), [client, page])
  const verify = useCallback(async (signal: AbortSignal, needsDirectory = false) => {
    const current = await readWithDeadline(refresh, signal)
    signal.throwIfAborted()
    if (current.id !== id || !current.permissions?.includes(permission)) {
      memory.clearDraft()
      memory.pending.clear()
      setError("身分或權限已變更，請重新確認報名管理權限。")
      return false
    }
    if (needsDirectory && !mayReadDirectory(current)) {
      memory.clearDraft()
      setError(directoryMessage)
      return false
    }
    return true
  }, [refresh, id, memory])
  const invalidate = useCallback((reason: unknown) => {
    const status = registrationFailureStatus(reason)
    if (status === 401 || status === 403) setError("身分或權限已變更，請重新確認報名管理權限。")
    else if (status === 409 || status === 410) setError("活動已更新或封存，請重新載入後核對。")
    else if (status === 503 || status === 404) setError("報名服務尚未啟用或暫時無法使用。")
    else return false
    return true
  }, [])
  useLayoutEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      const current = await readWithDeadline(refresh, signal)
      if (signal.aborted) return
      if (current.id !== id || !current.permissions?.includes(permission)) {
        memory.clearDraft()
        memory.pending.clear()
      }
      if (current.id !== id || !hasCapability(current, permission)) {
        editor.current = undefined
        setError("身分或權限已變更，請重新登入。")
        return
      }
      const permissions = current.permissions ?? []
      const grants = registrationGrants(permissions)
      if (!permissions.includes(permission)) {
        if (!hasCapability(current, permission)) throw Error()
        setGrants({...grants,
          logistics: permissions.includes('operations:registrations:logistics'),
          documents: permissions.includes('operations:registrations:documents'),
          export: permissions.includes('operations:registrations:export'),
        })
        setAssigned(true)
        return
      }
      setGrants(grants)
      setDirectoryAllowed(mayReadDirectory(current))
      if (direct && route.current !== 'overview' && (current.roles?.includes('admin') || memory.pending.size || memory.draft)) {
        schedule(true)
        return
      }
      const result = await client.queryRegistrationEvents({ page, pageSize }, signal)
      if (signal.aborted) return
      const pending = editor.current
      if (pending) {
        const row = result.rows.find(r => r.eventId === pending.event && r.eventVersion === pending.version)
        const available = pending.tab === '公開資訊'
          ? result.intakeEnabled === false && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
          : !row?.open && !row?.published
        if (row && !row.archived && available && pilotRetention(result.maxRetentionDays) === 'ready') {
          select({ event: row, tab: pending.tab })
        } else {
          editor.current = undefined
          markDiscarded(true)
        }
      }
      if (!result.rows.length && page > 1 && !memory.draft) go(1)
      else {
        setData(result)
        if (direct && route.current && route.current !== 'overview') schedule(true)
      }
    }
    load().catch(reason => {
      if (!signal.aborted) {
        editor.current = undefined
        if (denied(reason)) { memory.clearDraft(); memory.pending.clear() }
      }
      if (!signal.aborted && !invalidate(reason)) setError("無法確認身分或取得活動，請稍後再試。")
    })
    return () => controller.abort()
  }, [client, refresh, page, id, go, editor, invalidate, direct, route, memory])

  if (error) return <AdminSectionCard title={tr("活動報名")}><p role="alert">{tr(error)}</p><Button onPress={reload}>{tr("重新載入")}</Button></AdminSectionCard>
  if (assigned) return windows
    ? <RegistrationWindows route={route} assigned openRoster={initialVisit} grants={grants} api={windows} client={client} events={[]} back={reload} />
    : <p role="alert">{tr("此環境未啟用單場工作台。")}</p>
  if (windows && scheduling && profile?.permissions?.includes(permission)) return <RegistrationWindows route={route} memory={memory} directory={api} directoryAllowed={directoryAllowed} verify={verify}
    grants={grants} api={windows} client={client} events={data?.rows??[]} loadImports={data ? undefined : loadImports} back={() => { route.current = 'overview'; reload() }} />
  if (!data) return typeof route.current === 'object' ? <AnnualReturn/> : <AnnualLoading/>

  async function guarded<T>(request: Promise<T>, signal: AbortSignal) {
    try { return await request }
    catch (reason) {
      if (!signal.aborted) invalidate(reason)
      throw reason
    }
  }
  const family = grants.family && api && 'family' in api ? api.family : undefined
  if (reviewing && family) return <RegistrationFamily actor={id} client={family} back={reload} />
  if (creating || selection?.tab === '活動設定') return <RegistrationSettings client={client}
    data={data} draft={draft} saveDraft={saveDraft} event={selection?.event} reload={reload} invalidate={invalidate} />
  const pilot = pilotRetention(data.maxRetentionDays) === 'ready'
  const canShowSurface = pilot && data.intakeEnabled === false && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  if (selection) {
    const { event, tab } = selection
    const scope = { event: event.eventId, version: event.eventVersion, title: eventTitle(event,tr) }
    if (canShowSurface && tab === '公開資訊') return <SurfaceDesk editor={editor} client={client} event={event} back={reload} />
    if (pilot && tab === '同行與室友' && grants.logistics) return <CompanionDesk scope={scope} client={client} back={reload} />
    if (pilot && tab === '交通審核' && grants.logistics) return <TravelDesk scope={scope} client={client} back={reload} />
    if (pilot && tab === '報表與統計') return <ReportDesk retries={retries} key={JSON.stringify([scope.event, scope.version, session, grants])} scope={scope} client={client} back={reload} grants={grants} />
    if (pilot && tab === '表單與年度複製') return <ProgramDesk editor={editor} scope={scope} client={client} back={reload}
      editable={!event.published && !event.open} />
    if (tab === '分房與分組' && grants.logistics) return <GroupDesk pilot={pilot} scope={scope} client={client} back={reload} />
    if (tab === '取消待審' || (pilot && tab === '申請審核'))
      return <PartyReview admission={tab === '申請審核'} event={event} client={client} back={reload} invalidate={invalidate} />
    function query(search: string, page: number, pageSize: number, signal: AbortSignal) {
      return guarded(client.queryRegistrationRoster(event.eventId, {
        eventVersion: event.eventVersion, contextVersion: crypto.randomUUID(), status: 'all', search, page, pageSize,
      }, signal), signal)
    }
    const desk: CheckInSource = {
      scan: readPass,
      async find({ search }, signal) {
        const { rows, total } = await query(search, 1, 100, signal)
        if (rows.length !== total) return 'incomplete'
        return rows.map(({ id, label }) => ({ id, label }))
      },
      arrive(input, signal) {
        const target = 'code' in input ? { code: input.code } : { personId: input.personId }
        return guarded(client.recordRegistrationCheckIn(event.eventId, {
          eventVersion: event.eventVersion, ...target,
        }, signal), signal)
      },
    }
    if (tab === '報名名冊')
      return <EventRoster pilot={pilot} grants={grants} scope={scope} client={client} session={session} back={reload} invalidate={invalidate} />
    return <>
      <Button variant="ghost" onPress={reload}>{tr("返回活動總覽")}</Button>
      <RegistrationCheckIn {...scope} personLabel="報名識別碼" allowed sessionVersion={session} source={desk} />
    </>
  }
  const blocked = pilotRetention(data.maxRetentionDays) === 'blocked'
  const sortedRows = eventSort
    ? sortTableRows(data.rows, event => ({
        title: eventTitle(event, tr),
        status: event.archived ? 2 : event.published ? 0 : 1,
        capacity: event.capacity ?? Number.MAX_SAFE_INTEGER,
      })[eventSort.key], eventSort.direction, tr.locale)
    : data.rows
  const eventSortHeader = (key: 'title' | 'status' | 'capacity', label: string, className?: string) => (
    <SortableColumnHeader
      className={className}
      direction={eventSort?.key === key ? eventSort.direction : undefined}
      onSort={() => setEventSort(current => nextSort(current, key, 'asc'))}
    >
      {label}
    </SortableColumnHeader>
  )
  return <section className="page-stack registration-roster">
    <AdminPageHeader title={tr("活動報名")} countLabel={(windows ? tr("一般活動") + ' ' : '') + data.total + ' ' + tr("場")}
      actions={<>
        {windows && <Button variant="primary" onPress={() => schedule(true)}>{tr("報名排程與名單")}</Button>}
        {windows && <AnnualFeeLink api={windows} legacy={grants.finance}/>}
        {family && <Button variant="secondary" onPress={() => review(true)}>{tr("家屬核實")}</Button>}
        {!blocked && data.maxRetentionDays > 0 && <Button onPress={() => setCreating(true)}>{tr("建立草稿")}</Button>}
      </>} />
    {discarded && <p role="alert">{tr("活動版本已變更或無法重新核對，未還原暫存的編輯內容。")}</p>}
    {!data.intakeEnabled && <p role="status">{windows ? tr("一般活動尚未開放收件。") : tr("系統尚未開放收件。")}</p>}
    {blocked ? <p role="alert">{tr(pilotRetentionWarning)}</p> : data.maxRetentionDays === 0 && <p>{tr("保存期限尚未核准，目前無法建立活動。")}</p>}
    {!data.total && <p className="schedule-empty">{windows ? tr("尚無一般活動。") : tr("尚無報名活動。")}</p>}
    {data.rows.length > 0 && <DataTableFrame className="schedule-table-frame">
      <table className="data-table schedule-table">
        <thead>
          <tr>
            {eventSortHeader('title', tr('活動名稱'))}
            {eventSortHeader('status', tr('狀態'))}
            {eventSortHeader('capacity', tr('名額'), 'schedule-col-num')}
            <th data-sort-excluded="action">{tr('操作')}</th>
          </tr>
        </thead>
        <tbody>
          {sortedRows.map(event => {
            const accepting = data.intakeEnabled && event.open && event.published && !event.archived && Date.parse(event.endsAt) > Date.now()
            const primaryTabs: Tab[] = event.archived ? ['活動設定'] : ['報名名冊', '現場報到']
            const secondaryTabs: Tab[] = event.archived ? [] : ['取消待審', '活動設定']
            if (!event.archived && grants.logistics) secondaryTabs.push('分房與分組')
            if (pilot && !event.archived) {
              secondaryTabs.unshift('申請審核')
              if (grants.logistics) secondaryTabs.push('交通審核', '同行與室友')
              secondaryTabs.push('報表與統計', '表單與年度複製')
              if (canShowSurface) secondaryTabs.push('公開資訊')
            }
            const moreItems = [
              ...secondaryTabs.map(tab => ({ id: tab, label: tr(tab), run: () => select({ event, tab }) })),
              { id: 'details', label: tr('活動詳情'), run: () => setDetailEvent(event) },
            ]
            return <tr key={event.eventId}>
              <td data-column-kind="primary" data-label={tr('活動名稱')}>
                <button
                  type="button"
                  className="schedule-title-btn"
                  onClick={() => select({ event, tab: primaryTabs[0] })}
                >
                  {eventTitle(event, tr)}
                </button>
              </td>
              <td data-label={tr('狀態')}>
                <div className="schedule-status-group">
                  <StatusBadge tone={event.archived ? 'neutral' : event.published ? 'success' : 'warning'}>
                    {event.archived ? tr("已封存") : event.published ? tr("已發布") : tr("未發布")}
                  </StatusBadge>
                  {!event.archived && (
                    <StatusBadge tone={accepting ? 'success' : 'neutral'}>
                      {accepting ? tr("收件中") : tr("未收件")}
                    </StatusBadge>
                  )}
                </div>
              </td>
              <td className="schedule-col-num" data-label={tr('名額')}>
                {event.capacity ? tr('{0} 人', event.capacity) : tr("不限")}
              </td>
              <td className="schedule-col-actions" data-label={tr('操作')}>
                <div className="schedule-row-actions">
                  {primaryTabs.map((tab, i) => (
                    <Button key={tab} size="sm" variant={i === 0 ? 'secondary' : 'ghost'} onPress={() => select({ event, tab })}>
                      {tr(tab)}
                    </Button>
                  ))}
                  <AnnualMore items={moreItems} />
                </div>
              </td>
            </tr>
          })}
        </tbody>
      </table>
    </DataTableFrame>}
    {detailEvent && <Modal
      isOpen
      onOpenChange={open => { if (!open) setDetailEvent(undefined) }}
    >
      <Modal.Backdrop className="modal-backdrop">
        <Modal.Container>
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Heading>{tr('活動詳情')}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <p className="schedule-modal-subtitle">{eventTitle(detailEvent, tr)}</p>
              <dl className="schedule-binding-list">
                <div>
                  <dt>{tr('活動代碼')}</dt>
                  <dd><code>{detailEvent.eventId}</code></dd>
                </div>
                <div>
                  <dt>{tr("預定封存 {0}", '')}</dt>
                  <dd>{taipei(detailEvent.archiveAt, tr.locale)}</dd>
                </div>
                <div>
                  <dt>{tr("預定清除 {0}", '')}</dt>
                  <dd>{taipei(detailEvent.purgeAt, tr.locale)}</dd>
                </div>
              </dl>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="primary" onPress={() => setDetailEvent(undefined)}>{tr('關閉')}</Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>}
    {data.total > pageSize && <PaginationBar page={page} totalPages={Math.ceil(data.total / pageSize)}
      labels={{ previous: tr("上一頁"), next: tr("下一頁") }} onPageChange={go} countLabel={(windows ? tr("一般活動") + ' ' : '') + data.total + ' ' + tr("場")} />}
  </section>
}

function EventRoster({ pilot, grants, scope, client, session, back, invalidate }: {
  pilot: boolean
  grants: ReturnType<typeof registrationGrants>
  scope: { event: string; version: string; title: string }
  client: Client
  session: string
  back: () => void
  invalidate: (reason: unknown) => boolean
}) {
  const [person, select] = useState<{ id: string; label: string }>()
  const [channel, changeChannel] = useState<'inbox' | 'email'>('inbox')
  const notify = grants.finance && grants.notify
  const { event, version } = scope
  const source = useMemo(() => {
    const template = !notify ? undefined : pilot && channel === 'email' ? {
      id: '00000000-0000-4000-8000-000000000003', channel: 'email' as const,
      message: '請登入官方網站，開啟「我的報名」查看最新資訊。', scheduledAt: 0,
    } : {
      id: '00000000-0000-4000-8000-000000000002', channel: 'inbox' as const,
      message: '您的活動報名尚有未繳費用，請向承辦同工核對。', scheduledAt: 0,
    }
    const roster = createRegistrationRosterSource(client, { event, version }, () => ({
      sessionVersion: session, read: true, finance: grants.finance, notify, template,
    }), invalidate)
    return {
      ...roster,
      async query(...args: Parameters<typeof roster.query>) {
        // Renew the schedule only on a fresh selection, never on a retry.
        if (template) template.scheduledAt = Date.now() + 600000
        const result = await roster.query(...args)
        return { ...result, template: result.selection && template ? { ...template } : undefined }
      },
    }
  }, [channel, client, grants.finance, invalidate, notify, pilot, event, version, session])
  if (person && grants.finance) return <RegistrationFees scope={scope} person={person} client={client}
    collect={grants.collect} refund={grants.refund} invalidate={invalidate} back={() => select(undefined)} />
  return <RegistrationRoster {...scope} personLabel="報名識別碼" onBack={back}
    read finance={grants.finance} notify={notify} queueOnly source={source}
    reminderChannel={pilot && notify ? { channel, changeChannel } : undefined}
    fees={grants.finance ? select : undefined}
    collection={grants.collect ? people => paymentSource(client, scope, people) : undefined} />
}

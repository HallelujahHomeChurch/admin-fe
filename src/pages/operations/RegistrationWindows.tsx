import { useInRouterContext, useSearchParams } from 'react-router-dom'
import { AlignmentSummary } from './AlignmentPreview'
import { Button } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useState, type RefObject } from 'react'
import type { RegistrationWindow, RegistrationWindowSummary as Summary } from '@hallelujahhomechurch/operations-client'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import type { Client, registrationGrants } from './registration-finance'
import type { OperationsApi } from '../../lib/operations-api'
import { windowTimes, taipei, phaseLabel } from './registration-time'
import { WindowEditor } from './WindowEditor'
import { WindowDesk } from './WindowDesk'
import { registrationId } from './registration-receipts'

// Keep only navigation in the identity-keyed session, never a summary or a proof.
export type WindowRoute = 'overview' | 'list' | { desk: string } | undefined
function deskKey(item: Summary) {
  return JSON.stringify([item.eventId, item.eventVersion, item.authorityId, item.assignmentId,
    !!item.globalAdmin, !!item.eventAdmin, !!item.officeTables])
}

export type WindowProps = {
  route?: RefObject<WindowRoute>
  assigned?: boolean
  openRoster?: boolean
  grants: ReturnType<typeof registrationGrants>
  api: NonNullable<OperationsApi['windows']>
  client: Client
  events: Awaited<ReturnType<Client['queryRegistrationEvents']>>['rows']
  back: () => void
}

function canCopy(item: Summary) {
  return item.globalAdmin === true && registrationId(item.authorityId) &&
    registrationId(item.eventId) && registrationId(item.eventVersion) && 'annual' in item && item.annual === true
}

export function RegistrationWindows(props: WindowProps) {
  // The embedded cleanup view has no router and must retain the normal list.
  return useInRouterContext() ? <RoutedWindows {...props}/> : <WindowContent {...props}/>
}

function RoutedWindows(props: WindowProps) {
  const [params] = useSearchParams()
  return <WindowContent {...props} countsOnly={params.get('view')==='alignment'}/>
}

function WindowContent(props: WindowProps & {countsOnly?:boolean}) {
  const { api, back, assigned, route } = props
  const [cleanup,setCleanup]=useState<Awaited<ReturnType<typeof api.query>>['cleanup']>()
  const [list, load] = useState<Summary[]>()
  const [target, edit] = useState<{ item: Summary; copy: boolean }>()
  const [creating, create] = useState(false)
  const [initial, setInitial] = useState<RegistrationWindow>()
  const [desk, select] = useState<Summary>()
  const [error, fail] = useState(false)
  const [notice, show] = useState('')
  const [revision, refresh] = useState(0)
  const visit = useCallback((item?: Summary) => {
    if (route) route.current = item ? { desk: deskKey(item) } : 'list'
    select(item)
  }, [route])
  function reload(message = '') {
    edit(undefined); setInitial(undefined); create(false); visit()
    load(undefined); fail(false); show(message); refresh(v => v + 1)
  }
  useEffect(() => {
    const c = new AbortController()
    api.query(target ? { eventId: target.item.eventId } : {}, c.signal).then(result => {
      if (c.signal.aborted) return
      if (target) {
        if (result.window?.eventId !== target.item.eventId || result.window.eventVersion !== target.item.eventVersion) throw Error()
        if (target.copy) {
          const matches = result.rows.filter(row => row.eventId === target.item.eventId)
          if (document.hidden || assigned || matches.length !== 1 || !canCopy(matches[0]) ||
            matches[0].authorityId !== target.item.authorityId || matches[0].eventVersion !== target.item.eventVersion ||
            result.window.draft.annual !== true ||
            ![result.window.testerIds, result.window.managerIds].every(ids =>
              Array.isArray(ids) && ids.length <= 100 && ids.every(registrationId) && ids.length === new Set(ids).size)) throw Error()
        }
        setInitial(result.window)
      } else {
        setCleanup(result.globalAdmin?result.cleanup:undefined);load(result.rows)
        const previous = route?.current
        if (typeof previous === 'object') {
          const matches = result.rows.filter(row => deskKey(row) === previous.desk)
          if (matches.length !== 1) show('場次或管理權限已變更，請重新確認排程。')
          visit(matches.length === 1 ? matches[0] : undefined)
        } else if (previous !== 'list' && !revision && result.rows.length === 1 &&
          (assigned || result.rows[0].globalAdmin || result.rows[0].eventAdmin)) visit(result.rows[0])
        else visit()
      }
    }).catch(() => { if (!c.signal.aborted) fail(true) })
    return () => c.abort()
  }, [api, revision, target, assigned, route, visit])

  // Aggregate-only link. Never mount the desk or fetch its roster here.
  if(props.countsOnly){
    const eligible=list?.filter(item=>item.globalAdmin&&!item.assignmentId&&item.officeTables&&
      'canPreviewAlignment' in item&&item.canPreviewAlignment===true)
    return <AdminEditorPageLayout title="舊單對齊預覽" description="僅供全域管理員核對人數">
      {error?<p role="alert">無法載入場次。</p>:!eligible?<p>讀取中…</p>:!eligible.length?<p>目前沒有可預覽的場次。</p>:
        eligible.map(item=><AdminSectionCard key={deskKey(item)} title="本場統計"><AlignmentSummary api={api} event={item}/></AdminSectionCard>)}
    </AdminEditorPageLayout>
  }
  if (desk) {
    const full=!!desk.authorityId && (desk.globalAdmin || (desk.eventAdmin && !!desk.assignmentId))
    const openRoster = props.openRoster || (full && (!assigned || desk.globalAdmin))
    return <WindowDesk key={deskKey(desk)} openRoster={openRoster && !revision} assigned={!!desk.eventAdmin && !desk.globalAdmin || !!assigned && !desk.globalAdmin} grants={full?{...props.grants,logistics:true,documents:true,export:true}:props.grants} api={api} event={desk} back={reload} />
  }
  if (!assigned && (creating || initial)) return <WindowEditor {...props} initial={initial} copyFrom={target?.copy ? target.item : undefined} done={reload} />
  return <AdminEditorPageLayout className="registration-roster" title="報名排程與名單" description="採台灣時間，截止即停止收件。年會提前報名與全面開放後的報名都列入同一份正式名單，審核方式相同。"
    actions={!assigned && <>
      <Button variant="ghost" onPress={back}>返回活動總覽</Button>
      {list && !target && <Button variant="primary" onPress={() => create(true)}>建立排程</Button>}
    </>}>
    {error ? <><p role="alert">無法核對最新排程，請重新載入。</p><Button onPress={() => reload()}>重新載入</Button></>
      : !list || target ? <p role="status">讀取排程中…</p> : <>
        {notice && <p role="status">{notice}</p>}
        {cleanup?.map(c=><p key={c.eventId}>
          {list.find(r=>r.eventId===c.eventId)?.title??c.eventId.slice(0,8)} · {taipei(c.purgeAt)} · {{scheduled:'預計清理，請確認未結交辦並處理已下載的離線檔',running:'清理中',complete:'系統資料已清理',failed:'需處理，仍維持封鎖'}[c.status]}
          {c.status === 'complete' && 'entryCount' in c && 'confirmedCount' in c &&
            typeof c.entryCount === 'number' && Number.isSafeInteger(c.entryCount) && c.entryCount >= 0 &&
            typeof c.confirmedCount === 'number' && Number.isSafeInteger(c.confirmedCount) && c.confirmedCount >= 0 &&
            <> · 正式報名 {c.entryCount} 筆，核准 {c.confirmedCount} 人</>}
          {c.status==='scheduled' && 'pendingBookings' in c && Number.isSafeInteger(c.pendingBookings) && <> · 未結交辦 {String(c.pendingBookings)} 人</>}
        </p>)}
        {!list.length && <p>尚無排程。</p>}
        {list.map(item => <AdminSectionCard key={item.eventId} title={item.title}
          description={phaseLabel[item.phase] + ' · ' + windowTimes(item)}>
          {!assigned && item.globalAdmin && registrationId(item.authorityId) && <details>
            <summary>場次綁定資訊</summary>
            <p>場次編號（eventId） <code>{item.eventId}</code></p>
            <p>場次版本（eventVersion） <code>{item.eventVersion}</code></p>
          </details>}
          <div className="toolbar-actions">
            {!assigned && !(item.authorityId && (item.officeTables || typeof item.stayLocked==="boolean")) && <Button onPress={() => edit({item,copy:false})}>更改排程與人員</Button>}
            {!assigned && canCopy(item) && <Button variant="secondary" onPress={() => edit({item,copy:true})}>另建新場次</Button>}
            <Button onPress={() => visit(item)}>管理名單（正式 {item.liveCount} 筆）</Button>
          </div>
        </AdminSectionCard>)}
      </>}
  </AdminEditorPageLayout>
}

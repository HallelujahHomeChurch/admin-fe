import { Button } from '@hallelujahhomechurch/ui'
import { useEffect, useState } from 'react'
import type { RegistrationWindow, RegistrationWindowSummary as Summary } from '@hallelujahhomechurch/operations-client'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import type { Client, registrationGrants } from './registration-finance'
import type { OperationsApi } from '../../lib/operations-api'
import { lastSecond, taipei, phaseLabel } from './registration-time'
import { WindowEditor } from './WindowEditor'
import { WindowDesk } from './WindowDesk'

export type WindowProps = {
  assigned?: boolean
  openRoster?: boolean
  grants: ReturnType<typeof registrationGrants>
  api: NonNullable<OperationsApi['windows']>
  client: Client
  events: Awaited<ReturnType<Client['queryRegistrationEvents']>>['rows']
  back: () => void
}

export function RegistrationWindows(props: WindowProps) {
  const { api, back, assigned } = props
  const [cleanup,setCleanup]=useState<Awaited<ReturnType<typeof api.query>>['cleanup']>()
  const [list, load] = useState<Summary[]>()
  const [target, edit] = useState<Summary>()
  const [creating, create] = useState(false)
  const [initial, setInitial] = useState<RegistrationWindow>()
  const [desk, select] = useState<Summary>()
  const [error, fail] = useState(false)
  const [notice, show] = useState('')
  const [revision, refresh] = useState(0)
  function reload(message = '') {
    edit(undefined); setInitial(undefined); create(false); select(undefined)
    load(undefined); fail(false); show(message); refresh(v => v + 1)
  }
  useEffect(() => {
    const c = new AbortController()
    api.query(target ? { eventId: target.eventId } : {}, c.signal).then(result => {
      if (c.signal.aborted) return
      if (target) {
        if (result.window?.eventId !== target.eventId || result.window.eventVersion !== target.eventVersion) throw Error()
        setInitial(result.window)
      } else {
        setCleanup(result.globalAdmin?result.cleanup:undefined);load(result.rows)
        if ((assigned || result.rows[0]?.globalAdmin || result.rows[0]?.eventAdmin) && !revision && result.rows.length === 1) select(result.rows[0])
      }
    }).catch(() => { if (!c.signal.aborted) fail(true) })
    return () => c.abort()
  }, [api, revision, target, assigned])

  if (desk) {
    const full=!!desk.authorityId && (desk.globalAdmin || (desk.eventAdmin && !!desk.assignmentId))
    return <WindowDesk key={[desk.eventId,desk.eventVersion,desk.authorityId,desk.assignmentId].join('/')} openRoster={(props.openRoster || full) && !revision} assigned={!!desk.eventAdmin && !desk.globalAdmin || !!assigned && !desk.globalAdmin} grants={full?{...props.grants,logistics:true,documents:true,export:true}:props.grants} api={api} event={desk} back={reload} />
  }
  if (!assigned && (creating || initial)) return <WindowEditor {...props} initial={initial} done={reload} />
  return <AdminEditorPageLayout className="registration-roster" title="報名排程與名單" description="台灣時間。截止時間一到即停止收件，試報資料不會轉為正式報名。"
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
          description={phaseLabel[item.phase] + ' · ' + taipei(item.opensAt) + ' 至 ' + lastSecond(item.closesAt)}>
          <div className="toolbar-actions">
            {!assigned && !(item.authorityId && (item.officeTables || typeof item.stayLocked==="boolean")) && <Button onPress={() => edit(item)}>更改排程與人員</Button>}
            <Button onPress={() => select(item)}>管理名單（正式 {item.liveCount}、試報 {item.trialCount}）</Button>
          </div>
        </AdminSectionCard>)}
      </>}
  </AdminEditorPageLayout>
}

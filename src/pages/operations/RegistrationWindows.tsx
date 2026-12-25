import {AnnualLoading} from './AnnualControls'
import {AnnualSearch} from './AnnualSearch'
import {pauseRead} from './office-summary'
import {useOfficeCooldown} from './useOfficeCooldown'
import {useVisibleOffice} from './office-session'
import {useEffectEvent} from 'react'
import { useStaffCopy } from '../../preferences/staff-copy'
import { useInRouterContext, useSearchParams } from 'react-router-dom'
import { AlignmentSummary } from './AlignmentSummary'
import { Button, Select } from '@hallelujahhomechurch/ui'
import { FeeEntry } from './fees/entry'
import { useContext, useCallback, useLayoutEffect, useState, type RefObject } from 'react'
import type { RegistrationWindowSummary as Summary } from '@hallelujahhomechurch/operations-client'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import type { Client, registrationGrants } from './registration-finance'
import type { OperationsApi } from '../../lib/operations-api'
import { eventDates, windowTimes, taipei, phaseLabel } from './registration-time'
import { WindowEditor } from './WindowEditor'
import { WindowDesk } from './WindowDesk'
import type { AdminApiClient } from '../../auth/auth-context'
import { canCopy, canEdit, changedMessage, expiredMessage, preset, readWindow, restoreWindow, SourceChanged,
  visibleAccounts, windowSource, type WindowMemory, type WindowState } from './window-draft'
import { denied, DirectoryDenied, directoryMessage, windowNames } from './window-names'
import { registrationFailureStatus, registrationId } from './registration-receipts'

// Keep only navigation in the identity-keyed session, never a summary or a proof.
export type WindowRoute = 'overview' | 'list' | { desk: string } | undefined
function deskKey(item: Summary) {
  return JSON.stringify([item.eventId, item.eventVersion, item.authorityId, item.assignmentId,
    !!item.globalAdmin, !!item.eventAdmin, !!item.officeTables])
}

export type WindowProps = {
  route?: RefObject<WindowRoute>
  memory?: WindowMemory
  directory?: AdminApiClient
  directoryAllowed?: boolean
  verify?: (signal: AbortSignal, needsDirectory?: boolean) => Promise<boolean>
  assigned?: boolean
  openRoster?: boolean
  grants: ReturnType<typeof registrationGrants>
  api: NonNullable<OperationsApi['windows']>
  client: Client
  events: Awaited<ReturnType<Client['queryRegistrationEvents']>>['rows']
  loadImports?: (signal: AbortSignal) => ReturnType<Client['queryRegistrationEvents']>
  back: () => void
}

type Editor = { state: WindowState; names: Record<string, string>; restored?: boolean; interrupted?: boolean }

export function RegistrationWindows(props: WindowProps) {
  // The embedded cleanup view has no router and must retain the normal list.
  return useInRouterContext() ? <RoutedWindows {...props}/> : <WindowContent {...props}/>
}

function RoutedWindows(props: WindowProps) {
  const [params] = useSearchParams()
  // The aggregate preview must never resume an editor or a pending write.
  return params.get('view') === 'alignment'
    ? <WindowContent key="alignment" {...props} countsOnly memory={undefined} route={undefined}/>
    : <WindowContent {...props}/>
}

function WindowContent(props: WindowProps & {countsOnly?:boolean}) {
  const tr = useStaffCopy()

  const fees = useContext(FeeEntry)
  const {waiting,stop}=useOfficeCooldown()
  const visible=useVisibleOffice()
  const delay=waiting('summary')
  const remaining=useEffectEvent(()=>waiting('summary'))
  const limited=useEffectEvent((error:unknown)=>stop('summary',error))
  const { api, client, memory, directory, directoryAllowed, verify, back, assigned, route } = props
  const [cleanup,setCleanup]=useState<Awaited<ReturnType<typeof api.query>>['cleanup']>()
  const [feeMode,setFeeMode]=useState<'office'|'legacy'>()
  const annualFees=feeMode==='office'
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [list, load] = useState<Summary[]>()
  const [target, edit] = useState<{ item: Summary; copy: boolean }>()
  const [editor, open] = useState<Editor>()
  const [desk, select] = useState<Summary>()
  const [error, fail] = useState('')
  const [notice, show] = useState('')
  const [revision, refresh] = useState(0)
  const [pending, check] = useState(() => memory?.pending.keys().next().value)
  const visit = useCallback((item?: Summary) => {
    if (route) route.current = item ? { desk: deskKey(item) } : 'list'
    select(item)
  }, [route])
  function query(focus?: string) {
    check(focus); load(undefined); fail(''); refresh(v => v + 1)
  }
  function backFromDesk(message = '') {
    // A pending write may have taken priority over a different suspended editor.
    // Returning to its summary neither discards nor renews that editor.
    visit(); show(message); query(pending)
  }
  function reload(message = '', focus?: string) {
    memory?.clearDraft()
    edit(undefined); open(undefined); visit(); show(message)
    query(focus)
  }
  useLayoutEffect(() => {
    const c = new AbortController()
    const signal = AbortSignal.any([c.signal, AbortSignal.timeout(30000)])
    async function loadSchedule() {
      if (revision && verify && !await verify(signal)) return
      signal.throwIfAborted()
      const restoring = memory?.draft
      if (!pending && memory?.checkExpiry()) {
        memory.clearDraft()
        show(expiredMessage)
      } else if (!pending && !assigned && directory && (target || restoring)) {
        const state = restoring ? await restoreWindow(api, client, restoring, signal)
          : await readWindow(api, client, windowSource(target!.item, target!.copy),
            target!.copy ? crypto.randomUUID() : target!.item.eventId, signal)
        signal.throwIfAborted()
        if (memory?.checkExpiry()) throw new SourceChanged('expired')
        const ids = visibleAccounts(state.form)
        if (ids.length && !directoryAllowed) throw new DirectoryDenied()
        const names = await windowNames(directory, ids, signal)
        signal.throwIfAborted()
        if (document.hidden) return
        if (memory?.checkExpiry()) throw new SourceChanged('expired')
        if (restoring && memory) {
          memory.clearDraft()
          memory.draft = restoring
        }
        open({state, names, restored: !!restoring, interrupted: restoring?.interrupted})
        return
      }
      async function read() {
        let retriedLimit=false
        let network=0
        for(;;){
          const seconds=remaining()
          if(seconds)await pauseRead(seconds*1000,c.signal)
          if(remaining() || !visible())throw Error()
          // A server-directed cooldown is not time spent waiting on the API.
          // Unmount still cancels both the pause and the request.
          const attempt=AbortSignal.any([c.signal,AbortSignal.timeout(30000)])
          try{
            const response=await api.query(pending ? { eventId: pending } : {}, attempt)
            attempt.throwIfAborted()
            return response
          }
          catch(error){
            attempt.throwIfAborted()
            if(limited(error)){
              if(retriedLimit)throw error
              retriedLimit=true
            } else if(error instanceof TypeError && network<2){
              await pauseRead(500 * 2**network++,c.signal)
            } else throw error
          }
        }
      }
      const summary = await read()
      c.signal.throwIfAborted()
      if (!visible()) return
      const result={...summary,rows:summary.rows.filter(row=>row.globalAdmin || row.eventAdmin || !('ticketOperator' in row && row.ticketOperator===true))}
      if (pending) {
        const rows = result.rows.filter(row => row.eventId === pending)
        if (rows.length > 1) throw Error()
        load(rows)
        return
      }
      setFeeMode('annualFees' in result ? result.annualFees===true?'office':undefined : 'legacy')
      setCleanup(result.globalAdmin ? result.cleanup : undefined)
      load(result.rows)
      const previous = route?.current
      if (typeof previous === 'object') {
        const matches = result.rows.filter(row => deskKey(row) === previous.desk)
        if (matches.length !== 1) show('場次或管理權限已變更，請重新確認排程。')
        visit(matches.length === 1 ? matches[0] : undefined)
      } else if (previous !== 'list' && !revision && !memory?.pending.size && result.rows.length === 1 &&
        (assigned || result.rows[0].globalAdmin || result.rows[0].eventAdmin)) visit(result.rows[0])
      else visit()
    }
    loadSchedule().catch(reason => {
      if (c.signal.aborted) return
      if (reason instanceof SourceChanged || reason instanceof DirectoryDenied || denied(reason) ||
        [400, 404, 409, 410, 422].includes(registrationFailureStatus(reason))) {
        if (!pending) memory?.clearDraft()
        fail(reason instanceof DirectoryDenied ? directoryMessage :
          reason instanceof SourceChanged && reason.message === 'expired' ? expiredMessage :
          reason instanceof SourceChanged && reason.message === 'target' ? "新場次編號已存在，請先核對排程。" : changedMessage)
      } else fail("無法核對最新排程，請重新載入。")
    })
    return () => c.abort()
  }, [api, client, memory, directory, directoryAllowed, verify, revision, target, assigned, route, visit, pending, visible])

  // Aggregate-only link. Never mount the desk or fetch its roster here.
  if(props.countsOnly){
    const eligible=list?.filter(item=>item.globalAdmin&&!item.assignmentId&&item.officeTables&&
      'canPreviewAlignment' in item&&item.canPreviewAlignment===true)
    return <AdminEditorPageLayout title={tr("舊單對齊預覽")} description={tr("僅供全域管理員核對人數")}>
      {error?<p role="alert">{tr("無法載入場次。")}</p>:!eligible?<p>{tr("讀取中…")}</p>:!eligible.length?<p>{tr("目前沒有可預覽的場次。")}</p>:
        eligible.map(item=><AdminSectionCard key={deskKey(item)} title={tr("本場統計")}><AlignmentSummary api={api} event={item}/></AdminSectionCard>)}
    </AdminEditorPageLayout>
  }
  if (desk) {
    const full=!!desk.authorityId && (desk.globalAdmin || (desk.eventAdmin && !!desk.assignmentId))
    const openRoster = props.openRoster || (full && (!assigned || desk.globalAdmin))
    return <WindowDesk annualFees={annualFees && !!full} legacyFees={feeMode==='legacy'} key={deskKey(desk)} openRoster={openRoster && !revision} assigned={!!desk.eventAdmin && !desk.globalAdmin || !!assigned && !desk.globalAdmin} grants={full?{...props.grants,logistics:true,documents:true,export:true}:props.grants} api={api} event={desk} back={backFromDesk} />
  }
  if (!assigned && editor && memory && verify) return <WindowEditor {...props} {...editor} memory={memory} verify={verify} done={reload} />
  if(!list&&!error&&!delay&&!notice&&!pending&&!memory?.pending.size&&!memory?.draft)return <AnnualLoading/>
  const phases = ['open','scheduled','paused','closed'] as const
  const state = (item:Summary) => item.intakePaused && !item.paused ? 'intake' : item.phase
  const matches = list?.filter(item => pending || (
    (!status || state(item)===status) && item.title.toLowerCase().includes(search.trim().toLowerCase())
  )).sort((a,b)=>phases.indexOf(a.phase)-phases.indexOf(b.phase) || Date.parse(a.opensAt)-Date.parse(b.opensAt))
  return <AdminEditorPageLayout className="registration-roster" title={tr("報名排程與名單")} description={tr("採台灣時間，截止即停止收件。年會提前報名與全面開放後的報名都列入同一份正式名單，審核方式相同。")}
    actions={<>
      {!assigned && !memory?.draft && <Button variant="ghost" onPress={back}>{tr("返回活動總覽")}</Button>}
      {fees && (annualFees || (feeMode==='legacy' && !assigned && props.grants.finance)) && list && !error && !target && !pending && !memory?.draft && <Button variant="secondary" onPress={()=>fees(undefined,undefined,annualFees)}>{tr("年會費用")}</Button>}
      {!assigned && list && !error && !target && !pending && <Button variant="primary" onPress={() => open({state:preset(), names:{}})}>{tr("建立排程")}</Button>}
    </>}>
    {delay>0&&<p role="status">{tr("查詢次數過多，請稍候 {0} 秒。",delay)}</p>}
    {notice && <p role="status">{tr(notice)}</p>}
    {memory && !target && Array.from(memory.pending).map(([id, version]) =>
      <AdminSectionCard key={id} title={tr("待核對排程")}>
        <p role="alert">{tr("無法確認上次套用結果，請先核對排程。請勿重複建立或套用。")}</p>
        <p>{tr("場次編號")} <code>{id}</code>{version && <> {tr("· 原版本")} <code>{version}</code></>}</p>
        {pending === id && list && !list.length && <p>{tr("目前查無此場次，仍無法判定是否已套用。")}</p>}
        <div className="toolbar-actions">
          <Button onPress={() => query(id)}>{tr("重新查詢此場次")}</Button>
          <Button onPress={() => { memory.pending.delete(id); query(memory.pending.keys().next().value) }}>{tr("已人工核對，結束提示")}</Button>
        </div>
      </AdminSectionCard>)}
    {pending && <Button onPress={() => query()}>
      {memory?.draft ? tr("繼續編輯其他排程") : tr("查看全部排程")}</Button>}
    {error ? <><p role="alert">{tr(error)}</p>{!pending && <>
        <Button onPress={() => {
          if (memory?.draft) query()
          else reload(notice)
        }}>{tr("重新載入")}</Button>
        {memory?.draft && <Button onPress={() => reload()}>{tr("放棄未儲存的修改")}</Button>}
      </>}</>
      : !list || target ? <AnnualLoading/> : <>
        {cleanup?.map(c=><p key={c.eventId}>
          {list.find(r=>r.eventId===c.eventId)?.title??c.eventId.slice(0,8)} · {taipei(c.purgeAt,tr.locale)} · {tr({scheduled:'預計清理，請確認未結訂票並處理已下載的離線檔',running:'清理中',complete:'系統資料已清理',failed:'需處理，仍維持封鎖'}[c.status])}
          {c.status === 'complete' && 'entryCount' in c && 'confirmedCount' in c &&
            typeof c.entryCount === 'number' && Number.isSafeInteger(c.entryCount) && c.entryCount >= 0 &&
            typeof c.confirmedCount === 'number' && Number.isSafeInteger(c.confirmedCount) && c.confirmedCount >= 0 &&
            <> {tr("· 正式報名")} {c.entryCount} {tr("筆，核准")} {c.confirmedCount} {tr("人")}</>}
          {c.status==='scheduled' && 'pendingBookings' in c && Number.isSafeInteger(c.pendingBookings) && <> {tr("· 未結訂票")} {String(c.pendingBookings)} {tr("人")}</>}
        </p>)}
        {!pending && !list.length && <p>{tr(annualFees?"本場名單已關閉，可在保存期限內繼續核對年會費用。":"尚無排程。")}</p>}
        {!pending && list.length>0 && <div className="annual-query schedule-query">
          <AnnualSearch label={tr('搜尋場次')} placeholder={tr('搜尋場次')} value={search} onValueChange={setSearch}/>
          <Select hideLabel label={tr('場次狀態')} selectedKey={status||'all'} onSelectionChange={key=>setStatus(key==='all'?'':key)}
            items={[{id:'all',label:tr('全部')},...phases.map(id=>({id,label:tr(phaseLabel[id])})),{id:'intake',label:tr('暫停新報名')}]}/>
          {(search||status)&&<Button variant="ghost" onPress={()=>{setSearch('');setStatus('')}}>{tr('清除條件')}</Button>}
        </div>}
        {!!list.length&&!matches?.length&&<p role="status">{tr('沒有符合條件的場次。')}</p>}
        <ul className="registration-schedules">{matches?.map(item => {
          const editable = !assigned && !memory?.pending.has(item.eventId) && canEdit(item)
          const copyable = !assigned && !memory?.pending.has(item.eventId) && canCopy(item)
          const binding = !assigned && item.globalAdmin && registrationId(item.authorityId)
          const dates = eventDates(item,tr.locale)
          return <li key={item.eventId}>
            <div>
              <h3>{item.title}</h3>
              {dates&&<p>{dates}</p>}
              <p>{windowTimes(item,tr)}</p>
              {memory?.pending.has(item.eventId) && <p>{tr("目前版本")} <code>{item.eventVersion}</code> {tr("· 活動結束")} {taipei(item.endsAt,tr.locale)}</p>}
            </div>
            <span>{tr(state(item)==='intake'?'暫停新報名':phaseLabel[item.phase])}</span>
            <Button onPress={()=>visit(item)}>{tr('管理名單')}</Button>
            {(editable||copyable||binding)&&<details>
              <summary aria-label={tr('更多')}>⋯</summary>
              <div>
                {editable&&<Button variant="ghost" onPress={()=>edit({item,copy:false})}>{tr('更改排程與人員')}</Button>}
                {copyable&&<Button variant="ghost" onPress={()=>edit({item,copy:true})}>{tr('另建新場次')}</Button>}
                {binding&&<details>
                  <summary>{tr('場次綁定資訊')}</summary>
                  <p>{tr('場次編號（eventId）')} <code>{item.eventId}</code></p>
                  <p>{tr('場次版本（eventVersion）')} <code>{item.eventVersion}</code></p>
                </details>}
              </div>
            </details>}
          </li>
        })}</ul>
      </>}
  </AdminEditorPageLayout>
}

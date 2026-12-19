import { useDeskAccess } from './useOfficeAccess'
import { WindowStayDesk } from './WindowStayDesk'
import { WindowOfficeTables, type OfficeApi } from './WindowOfficeTables'
import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import type { RegistrationWindowDeskRow as Row, RegistrationWindowSummary as Summary, RegistrationWindowMode } from '@hallelujahhomechurch/operations-client'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import { WindowManagers } from './WindowManagers'
import type { WindowProps } from './RegistrationWindows'
import { phaseLabel, lastSecond, taipei } from './registration-time'
import { registrationId } from './registration-receipts'

type Action = { row: Row; decision: 'approve' | 'reject' } | 'reset' | 'intake' | 'all' | 'stay'
const state = { pending: '待審查', confirmed: '已核准', rejected: '已拒絕', cancel_pending: '取消待審', canceled: '已取消' }
// Older desk responses use the original form option. Keep explicit requests for contact distinct.
function answer(label: string, value: string) {
  return label.endsWith('這次的機票如何安排？') && value === '自行購票（含海外出發），免填護照資料'
    ? '自行購票或有特殊情況' : value
}

const size = 10
const modes = { live: '正式', trial: '試報' }

export function WindowDesk({ api, event, back, grants, assigned, openRoster }: {
  assigned?: boolean
  openRoster?: boolean
  api: WindowProps['api'] & OfficeApi; grants: WindowProps['grants']; event: Summary & { officeTables?: boolean; intakePaused?: boolean; stayLocked?: boolean }; back: (message?: string) => void
}) {
  const [deadline,setDeadline]=useState('')
  const [mode, setMode] = useState<RegistrationWindowMode>('live')
  const [basicOnly, setBasicOnly]=useState(false)
  const [expanded, expand] = useState<Row>()
  const [stay, setStay] = useState(false)
  const [page, go] = useState(1)
  const [data, load] = useState<Awaited<ReturnType<typeof api.desk>>>()
  const [error, fail] = useState('')
  const [message, notify] = useState('')
  const [action, confirm] = useState<Action>()
  const [busy, setBusy] = useState(false)
  const [version, refresh] = useState(0)
  const request = useRef<AbortController | null>(null)
  const { eventId, eventVersion } = event
  const binding = event.authorityId ? {authorityId:event.authorityId,assignmentId:event.assignmentId} : {}
  const protectedAnnual = event.officeTables === true || typeof event.stayLocked === 'boolean' ||
    ('stayEnabled' in event && event.stayEnabled === true)
  const annual = 'annual' in event ? event.annual === true : protectedAnnual
  const scoped=typeof event.intakePaused==='boolean'
  const roomEnabled=typeof event.stayLocked==='boolean' && typeof api.stayDesk==='function'
  const controls={
    all:[event.paused?'恢復原排程':scoped?'緊急全面暫停':'暫停收件',event.paused?'依原排程和各項限制恢復作業。':'立即停止本場試報和正式報名、補件與名冊查閱。已送出的紀錄會保留。',event.paused],
    intake:[event.intakePaused?'恢復新報名':'暫停新報名','只影響新報名，原單補件與工作台作業維持。',!!event.intakePaused],
    stay:[event.stayLocked?'解除同房鎖定':'鎖定同房','只影響同房調整，報名和補件維持。',!!event.stayLocked],
  } as const
  const canChange = event.controlVersion && (!assigned || !event.paused) && typeof api.pause === 'function'
  const officeEnabled = !basicOnly && registrationId(event.authorityId) && !stay && mode==='live' && event.officeTables && !event.paused && grants.logistics && typeof api.officeView==='function'
  const office = officeEnabled && !!data?.total
  function discard(hidden: boolean) {
    request.current?.abort()
    load(undefined); confirm(undefined); expand(undefined); setBusy(false)
    fail(hidden ? '名單已隱藏，請返回排程重新查詢。' : '無法確認本場最新權限，已隱藏名單。請返回排程重新查詢。')
  }
  const access = useDeskAccess(api, !error && !office && !event.paused ? event : undefined,
    discard, !stay && mode === 'trial')
  function resetRows() {
    access.cancelInteraction()
    expand(undefined)
    load(undefined)
  }
  function cancelConfirmation() {
    if (office || event.paused) confirm(undefined)
    else access.verify(() => confirm(undefined))
  }
  useEffect(() => {
    const c = new AbortController()
    request.current = c
    if (event.paused || stay || error || document.hidden) return () => c.abort()
    api.desk({ authorityId:event.authorityId, assignmentId:event.assignmentId, eventId, mode, page, size }, c.signal).then(result => {
      if (c.signal.aborted) return
      if (result.rows.some(row => row.mode !== mode || !registrationId(row.entryId) || !registrationId(row.entryVersion))) throw Error()
      if (page > 1 && !result.rows.length) go(1)
      // The office loads its own protected rows. Retain only the count for
      // choosing the view, never a hidden copy of the basic desk.
      else load(officeEnabled ? { ...result, rows: [] } : result)
    }).catch(() => { if (!c.signal.aborted) fail('無法核對名單，請返回排程後重新載入。') })
    return () => c.abort()
  }, [api, eventId, event.authorityId,event.assignmentId, event.paused, mode, page, version, stay, error, officeEnabled])

  async function saveDeadline(){
    const signal=request.current?.signal
    if(!event.controlVersion||!deadline||!signal||signal.aborted||busy)return
    setBusy(true)
    try{
      const supplementUntil=new Date(deadline+':00+08:00').toISOString()
      const result=await api.deadline({eventId,eventVersion,...binding,controlVersion:event.controlVersion,action:'deadline',supplementUntil},signal)
      signal.throwIfAborted()
      if(Date.parse(result.supplementUntil)!==Date.parse(supplementUntil))throw Error()
      back('已更新本場補件期限。')
    }catch{if(!signal.aborted)fail('無法確認補件期限，請返回排程核對。')}
    finally{if(!signal.aborted)setBusy(false)}
  }
  async function submit() {
    const signal = request.current?.signal
    if (busy || !action || !signal || signal.aborted) return
    setBusy(true)
    try {
      if (typeof action==='string' && action !== 'reset') {
        if (!canChange || !event.controlVersion) return
        const [label,,wasPaused]=controls[action]
        if (assigned && wasPaused) return
        const body={ ...binding,eventId, controlVersion:event.controlVersion, paused:!wasPaused, ...(action==='all'?{}:{scope:action}) }
        const receipt = await api.pause(body,signal)
        if (receipt.eventId !== eventId || receipt.paused !== body.paused || (action!=='all' && (!('scope' in receipt)||receipt.scope!==action))) throw Error()
        if (!signal.aborted) back(event.title + ' · 已' + label)
        return
      }
      if (action === 'reset') {
        if (mode !== 'trial' || !event.trialVersion) return
        const { removed } = await api.reset({ ...binding,eventId, eventVersion: event.trialVersion }, signal)
        if (!Number.isSafeInteger(removed) || removed < 0) throw Error()
        if (!signal.aborted) back('已清除 ' + removed + ' 筆試報資料。')
        return
      }
      const { row: { entryId, entryVersion }, decision } = action
      const receipt = await api.decide({ ...binding,eventId, entryId, entryVersion, mode, decision }, signal)
      if (signal.aborted) return
      if (receipt.entryId !== entryId || receipt.mode !== mode || receipt.state !== (action.row.state==='cancel_pending' ? (decision==='approve'?'canceled':'confirmed') : decision === 'approve' ? 'confirmed' : 'rejected')) throw Error()
      notify(modes[mode] + '申請' + state[receipt.state] + '。')
      resetRows(); refresh(v => v + 1)
    } catch {
      if (!signal.aborted) fail('無法確認處理結果，請先返回排程核對最新名單，避免重複操作。')
    } finally {
      if (!signal.aborted) { setBusy(false); confirm(undefined) }
    }
  }
  const basic=data && <>
        <h2>{modes[mode]}共 {data.total} 筆</h2>
        {data.rows.map(row => <AdminSectionCard key={row.entryId} title={row.name}
          description={state[row.state] + ' · ' + taipei(row.submittedAt) + ' · ' + row.entryId.slice(0, 8)}>
          {row.answers.length > 0 && <>
            <Button variant="secondary" aria-expanded={expanded === row} onPress={() => {
              if (expanded === row) { access.cancelInteraction(); expand(undefined) }
              else access.verify(() => expand(row))
            }}>{expanded === row ? '收起回答' : '查看回答'}（{row.answers.length}）</Button>
            {expanded === row && row.answers.map(({ label, value }, i) => <p key={i}><strong>{label}</strong>　{answer(label, value)}</p>)}
          </>}
          {(row.state === 'pending' || row.state==='cancel_pending') && <div className="toolbar-actions">
            <Button onPress={() => confirm({ row, decision: 'approve' })}>核准{row.state==='cancel_pending'&&'整單取消'}</Button>
            <Button variant="danger" onPress={() => confirm({ row, decision: 'reject' })}>拒絕{row.state==='cancel_pending'&&'整單取消'}</Button>
          </div>}
        </AdminSectionCard>)}
        {data.total > size && <PaginationBar page={page} totalPages={Math.ceil(data.total / size)} countLabel={data.total + ' 筆'}
          labels={{ previous: '上一頁', next: '下一頁' }} onPageChange={v => { resetRows(); go(v) }} />}
  </>
  function switchDesk(basic:boolean) {
    resetRows(); go(1); setBasicOnly(basic); refresh(n=>n+1)
  }
  return <AdminEditorPageLayout className="registration-roster registration-window-desk" title={event.title + ' · ' + modes[mode] + '名單'}
    description={phaseLabel[event.phase] + " · 台灣時間 " + taipei(event.opensAt) + " 至 " + lastSecond(event.closesAt)}
    actions={<>
      {!error && canChange && !action && (['intake','stay','all'] as const).map(key=>
        (key==='all'||(!event.paused && (key==='stay'?roomEnabled:scoped)))&&!(assigned&&controls[key][2])&&
          <Button key={key} isDisabled={busy} variant="secondary" onPress={()=>confirm(key)}>{controls[key][0]}</Button>)}
      <Button variant="secondary" isDisabled={busy} onPress={() => back()}>返回排程</Button>
    </>}>
    {error ? <p role="alert">{error}</p> : typeof action==='string' && action!=='reset' ? <AdminSectionCard title={controls[action][0]+'「'+event.title+'」？'}>
      <p>{controls[action][1]}</p>
      <div className="toolbar-actions">
        <Button isDisabled={busy} onPress={cancelConfirmation}>取消</Button>
        <Button variant={controls[action][2] ? 'primary':'danger'} isDisabled={busy} onPress={submit}>確認{controls[action][0]}</Button>
      </div>
    </AdminSectionCard> : action ? <AdminSectionCard
      tone={action === 'reset' || action.decision === 'reject' ? 'danger' : 'default'}
      title={action === 'reset' ? '重置「' + event.title + '」的全部試報（目前 ' + data?.total + ' 筆）？' : (action.decision === 'approve' ? '核准' : '拒絕') + action.row.name + '的' + modes[mode] + (action.row.state==='cancel_pending'?'整單取消申請？':'申請？')}>
      <p>{action === 'reset' ? '將清除所有頁面的試報，無法復原。若有新試報，請重新載入再確認。正式報名不受影響。'
        : '送出時間 ' + taipei(action.row.submittedAt) + ' · ' + action.row.entryId.slice(0, 8)}</p>
      <div className="toolbar-actions">
        <Button isDisabled={busy} onPress={cancelConfirmation}>返回核對</Button>
        <Button variant={action !== 'reset' && action.decision === 'approve' ? 'primary' : 'danger'} isDisabled={busy} onPress={submit}>
          {action === 'reset' ? '確認重置試報' : action.decision === 'approve' ? '確認核准' : '確認拒絕'}
        </Button>
      </div>
    </AdminSectionCard> : <>
      {event.authorityId && <p>{[event.globalAdmin && '全域管理員',event.eventAdmin && '單場管理員'].filter(Boolean).join(' · ')}</p>}
      {annual && protectedAnnual && event.authorityId && (event.globalAdmin||event.eventAdmin) && event.controlVersion && !event.paused &&
        <details><summary>補件期限 · {event.supplementUntil?taipei(event.supplementUntil):'尚未設定'}</summary>
          <p>僅影響本場補件。報名時間、住宿與清理期限維持不變。</p>
          <label className="operations-field">補件截止（台灣時間）<input type="datetime-local" value={deadline} onChange={e=>setDeadline(e.target.value)}/></label>
          <Button isDisabled={busy||!deadline} onPress={saveDeadline}>確認設定補件期限</Button>
        </details>}
      {annual && event.globalAdmin && event.authorityId && <WindowManagers api={api} event={event} discard={discard}/>}
      {event.paused ? <p role="status">本場已全面暫停，名單與補件暫不開放。</p> : <>
      <div className="toolbar-actions">{(['live', 'trial'] as const).map(value =>
        <Button key={value} variant={!stay && mode === value ? "primary" : "secondary"} isDisabled={!stay && mode === value} onPress={() => { setBasicOnly(false);setStay(false); resetRows(); go(1); notify(''); setMode(value) }}>
          {modes[value]}名單
        </Button>)}{roomEnabled&&!event.paused&&<Button isDisabled={stay} onPress={()=>{resetRows();setBasicOnly(false);setStay(true)}}>同房需求</Button>}</div>
      {message && <p role="status">{message}</p>}
      {stay?<WindowStayDesk binding={binding} api={api} eventId={eventId}/>:!data ? <p role="status">讀取名單中…</p> : <>
        {office && event.authorityId &&
          <WindowOfficeTables onRevoked={() => discard(false)} binding={{...binding,authorityId:event.authorityId}} key={[eventId, eventVersion, grants.documents, grants.export].join('/')}
            fallback={<Button variant="secondary" onPress={()=>switchDesk(true)}>重新查詢基本審核名單</Button>} onDecided={()=>refresh(n=>n+1)} openRoster={openRoster && page === 1 && !version} api={api} eventId={eventId} eventVersion={eventVersion} grants={grants} />}
        {mode === 'trial' && <p role="note">試報不列入正式名單，開放後請重新報名。</p>}
        {basicOnly && <Button variant="secondary" onPress={()=>switchDesk(false)}>返回正式報名表格</Button>}
        {!office && basic}
        {mode === 'trial' && event.trialVersion && data.total > 0 && <AdminSectionCard tone="danger" title="清除試報資料">
          <Button variant="danger" onPress={() => confirm('reset')}>重置試報</Button>
        </AdminSectionCard>}
      </>}
      </>}
    </>}
  </AdminEditorPageLayout>
}

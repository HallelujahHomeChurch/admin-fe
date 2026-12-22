import { TicketDesk } from '../TicketDesk'
import { Fragment, useMemo, useRef, useState } from 'react'
import { nextSort, sortTableRows, type SortDirection } from '../../../lib/table-sort'
import { Button, SortableColumnHeader } from '@hallelujahhomechurch/ui'
import { Calculator, ChevronDown, ChevronUp, Plane } from 'lucide-react'
import { AdminSectionCard } from '../../../components/patterns'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { taipei } from '../registration-time'
import { ticketPosting, actions, bookingLabels, mayWrite, modes, type Action, type Command, type FeeGrants, type Row, type View } from './ledger'
import { money, originals, statuses } from './statement'
import type { Capture } from './draft'
import { clearFeeDraft,type FeeMemory } from './entry'
import { FeeForm, type Editor } from './FeeForm'
import { FeeMail, MailDetails } from './FeeMail'
import { FeeHistory } from './FeeHistory'
import { bookable } from './ticketHistory'

type Props={
  restrictedTickets?:boolean
  deskEvent?:import('../EditDeadline').AnnualEvent;windows?:import('../RegistrationWindows').WindowProps['api']
  memory:FeeMemory; capture:Capture; tickets?:()=>void; view:View; names?:Map<string,string>; grants:FeeGrants; busy:boolean; blocked:boolean
  refreshMail?:()=>void; locate?:(code:string)=>void; reviewed:boolean; check:()=>void; post:(cmd:Command)=>Promise<void>
}
const columns={person:'人員',fee:'應繳',received:'已收',advanced:'代墊淨額',due:'待收',refund:'待退',balance:'應退補'}
type Column=keyof typeof columns
const stages=['登記','試算','發布通知','收退','結案']
const filters=['全部','待處理','應補','應退','待通知','待人工通知','待本人確認','未結清','已結清'] as const

export function FeePanel({restrictedTickets,deskEvent,windows,memory,capture,tickets,locate,refreshMail,view,names,grants,busy,blocked,reviewed,check,post}:Props) {
  const tr=useStaffCopy()
  const unified=restrictedTickets||deskEvent?.ticketDeskEnabled===true
  const [note,setNote]=useState<string>()
  const [restored,reset]=useState(()=>{
    const draft=memory.draft
    return draft && !(unified&&ticketPosting(draft.input.action)) && draft.version===view.version && draft.expires>Date.now() && !blocked &&
      mayWrite(draft.input.action,grants) ? draft.input : undefined
  })
  const [editor,edit]=useState<(Editor & {version:string})|undefined>(restored?
    {action:restored.action,code:restored.code,original:restored.original,version:view.version}:undefined)
  const [query,search]=useState('')
  const [named,remember]=useState(!!names?.size)
  if (named!==!!names?.size) { remember(!!names?.size); search('') }
  const [filter,select]=useState<typeof filters[number]>('全部')
  const [focused,expand]=useState('')
  const table=useRef<HTMLDivElement>(null)
  function show(filter:typeof filters[number],code='') {
    search(code)
    select(filter)
    expand(code)
    table.current?.scrollIntoView?.({block:'start'})
  }
  const [sort,order]=useState<{key:Column;direction:SortDirection}|null>(null)
  const {rows,status,totals,blockers}=view
  const draft=status==='draft', published=status==='published', closed=status==='closed'
  const ready=!blockers.length && status!=='stale' && !!rows.length
  const showBalance=ready && (!draft||reviewed)
  const unnotified=rows.filter(r=>!r.notified)
  const mailByCode=new Map(view.mail?.rows.map(item=>[item.code,item]))
  const manual=new Set(unnotified.filter(row=>{
    const state=mailByCode.get(row.code)?.state
    return !row.self || state==='failed' || state==='blocked'
  }).map(row=>row.code))
  const outstanding=rows.filter(r=>r.balance!==0)
  const canClose=published && ready && !unnotified.length && !outstanding.length
  const step=closed||canClose?4:published?3:reviewed?2:ready?1:0
  const people=new Map(rows.map(r=>[r.code,r]))
  const affected=new Set(blockers.map(b=>b.split(' ')[0]).filter(code=>people.has(code)))
  const who=(code:string)=>names?.has(code)?names.get(code)+' · '+code:code
  const available=filters.filter(key=>key==='全部'||['待通知','待人工通知','待本人確認'].includes(key)&&published||
    key==='待處理'&&affected.size>0||showBalance&&['應補','應退','未結清','已結清'].includes(key))
  if (!available.includes(filter)) select('全部')
  const matches=rows.filter(r=>who(r.code).toLowerCase().includes(query.trim().toLowerCase()) && (
    filter==='全部' || filter==='待處理'&&affected.has(r.code) ||
    filter==='待通知'&&published&&!r.notified ||
    filter==='待人工通知'&&published&&manual.has(r.code) ||
    filter==='待本人確認'&&published&&!manual.has(r.code)&&!r.notified ||
    showBalance&&(filter==='應補'&&r.balance>0 || filter==='應退'&&r.balance<0 ||
      filter==='未結清'&&r.balance!==0 || filter==='已結清'&&r.balance===0)))
  function charges(row:Row){
    return !showBalance || row.fee===null ? null : row.fee+row.other+row.share+row.personal
  }
  const received=(row:Row)=>row.received+row.collected-row.refunded
  const list=sort?sortTableRows(matches,row=>{
    if (sort.key==='person') return who(row.code)
    if (sort.key==='fee') return charges(row)
    if (sort.key==='received') return received(row)
    if (sort.key==='due') return showBalance?Math.max(0,row.balance):null
    if (sort.key==='refund') return showBalance?Math.max(0,-row.balance):null
    if (!showBalance && sort.key==='balance') return null
    return row[sort.key]
  },sort.direction,tr.locale):matches
  function openEditor(request:Editor) {
    if (busy || blocked || !mayWrite(request.action,grants)) return
    if(unified&&ticketPosting(request.action)){if(request.action==='buy')tickets?.();return}
    reset(undefined)
    edit({...request,version:view.version})
  }
  const history={allowTicketPosting:!unified,view,person:who,grants,disabled:busy||blocked,edit:openEditor}
  const deposits=useMemo(()=>draft&&mayWrite('withdraw',grants)?originals(view.entries,'withdraw'):[],[draft,grants,view])
  const button=(action:Action, code?:string, primary=false)=>mayWrite(action,grants)&&
    <Button key={action} variant={primary?'primary':'secondary'} isDisabled={busy||blocked}
      onPress={()=>openEditor({action,code})}>{action==='buy'&&<Plane size={16} aria-hidden/>}{tr(action==='buy'&&unified?'前往機票':actions[action])}</Button>
  const amount=(row:Row)=>!showBalance?tr(ready?'待試算':'待核對'):row.balance===0?tr('已結清'):
    tr(row.balance>0?'補':'退')+' '+money(Math.abs(row.balance))
  const statusText=(row:Row)=>row.notified?tr('已確認'):tr(manual.has(row.code)?'待人工通知':'待本人確認')
  const totalDue=rows.reduce((s,r)=>s+Math.max(0,r.balance),0)
  const totalBack=rows.reduce((s,r)=>s+Math.max(0,-r.balance),0)
  return <>
    <AdminSectionCard title={tr(statuses[status])} description={view.publishedAt?tr('發布時間')+' '+taipei(view.publishedAt,tr.locale):undefined}
      actions={<div className="fee-actions">
        {draft&&(!unified||tickets)&&button('buy',undefined,!ready)}
        {draft&&<Button variant={ready&&!reviewed?'primary':'secondary'} isDisabled={busy||blocked} onPress={check}>
          <Calculator size={16} aria-hidden/>{tr('試算費用')}</Button>}
        {ready&&reviewed&&draft&&button('publish',undefined,true)}
        {canClose&&button('close',undefined,true)}
        {!draft&&button('reopen')}
      </div>}>
      <ol className="fee-steps">{stages.map((stage,i)=><li key={stage}
        aria-current={status!=='stale'&&i===step?'step':undefined}
        className={status!=='stale'&&(i<step||closed)?'is-past':''}><span>{i+1}</span>{tr(stage)}</li>)}</ol>

      {status!=='stale'&&<dl className="fee-stats">
        <div><dt>{tr('代訂成行')}</dt><dd>{totals.office} <small>/ {totals.people} {tr('人')}</small></dd></div>
        <div><dt>{tr('平台扣款淨額')}</dt><dd>{money(totals.gross-totals.returned)}</dd></div>
        <div><dt>{tr('應補合計')}</dt><dd>{showBalance?money(totalDue):'—'}</dd></div>
        <div><dt>{tr('應退合計')}</dt><dd>{showBalance?money(totalBack):'—'}</dd></div>
      </dl>}
      {draft&&<div className="fee-tools">
        {([['團費與收退',['fee','deposit','withdraw']],['代墊與票款',['payer','change','return']],['更正',['void']]] as const).map(([label,keys])=>
          keys.some(key=>mayWrite(key,grants))&&<details key={label}><summary>{tr(label)}</summary>
            <div className="fee-actions">{keys.map(key=>unified&&ticketPosting(key)?null:button(key))}</div>
          </details>)}
        <details><summary>{tr('分攤方式')}</summary><p className="fee-hint">{tr('團費與其他費按人計，原票淨額只由代訂成行者均攤。')}</p></details>
      </div>}
      {draft&&reviewed&&<p className="fee-hint">{tr('請逐人確認差額。發布後本人可在「我的報名」查閱，其他對象需人工通知。')}</p>}
      {published&&<p>{tr('待確認通知')} {unnotified.length}（{tr('待人工通知')} {manual.size}） · {tr('尚待結清')} {outstanding.length} · {tr('請展開個人明細登記收退及人工通知。')}</p>}
      {published&&view.mail&&!!unnotified.length&&<FeeMail refresh={refreshMail} mail={view.mail} manual={manual.size}
        showManual={()=>show('待人工通知')} disabled={busy||blocked||!ready||editor?.version===view.version}
        remind={mayWrite('remind',grants)?()=>void post({action:'remind',confirmed:true}):undefined}/>}
      {published&&ready&&!canClose&&<div className="fee-actions">
        {!!unnotified.length&&<Button variant="secondary" size="sm" onPress={()=>show('待通知')}>{tr('查看待通知')} · {unnotified.length}</Button>}
        {!!outstanding.length&&<Button variant="secondary" size="sm" onPress={()=>show('未結清')}>{tr('查看未結清')} · {outstanding.length}</Button>}
      </div>}
      {closed&&<p>{tr('所有差額已結清，通知均已確認。')}</p>}
      {rows.some(r=>r.mode==='pending')&&
        <p className="fee-warning">{tr('請在會前回名單核實待審資格，並在機票頁完成出票或異動追蹤，再重新查詢費用。')}</p>}
      {blockers.length>0&&<details className="fee-exceptions" open>
        <summary>{tr('待核對')} · {blockers.length}</summary><ul className="fee-scroll">
          {blockers.map((b,i)=>{
            const code=b.split(' ')[0]
            const row=people.get(code)
            return <li key={i}>{b}
              {row&&<div className="fee-actions">
                {status!=='stale'&&<Button variant="secondary" size="sm" onPress={()=>show('全部',code)}>{tr('逐人明細')} · {who(code)}</Button>}
                {locate&&row.mode!=='payer'&&<Button variant="secondary" size="sm" isDisabled={busy||blocked} onPress={()=>locate(code)}>{tr('回名單核對')} · {code}</Button>}
              </div>}
            </li>
          })}
        </ul>
      </details>}
    </AdminSectionCard>
    {status!=='stale'&&<AdminSectionCard title={tr('逐人明細')} description={names?.size?undefined:tr('以報名代號核帳。從已授權名單進入可比對姓名。')}>
      <div className="fee-find" ref={table}>
        <input type="search" aria-label={tr('查詢人員')} value={query} placeholder={tr(names?.size?'搜尋人員代號或姓名':'搜尋人員代號')} onChange={e=>search(e.target.value)}/>
        <select aria-label={tr('篩選費用狀態')} value={filter} onChange={e=>select(e.target.value as typeof filter)}>
          {available.map(key=><option key={key} value={key}>{tr(key)}</option>)}
        </select>
        <small>{list.length} / {rows.length}</small>
      </div>
      <table className="fee-table"><thead><tr>
        {(Object.keys(columns) as Column[]).map(k=>!showBalance&&k!=='person'&&k!=='received'&&k!=='advanced'
          ? <th key={k} data-sort-excluded="detail">{tr(columns[k])}</th>
          : <SortableColumnHeader key={k} direction={sort?.key===k?sort.direction:undefined}
            onSort={()=>order(nextSort(sort,k))}>{tr(columns[k])}</SortableColumnHeader>)}
      </tr></thead>
      <tbody>{list.map(row=>{
        const open=row.code===focused
        const refundable=open?deposits.filter(e=>e.code===row.code):[]
        const fields=[
          ['應繳',charges(row)===null?'—':money(charges(row)!)],['已收',money(received(row))],
          ['待收',showBalance?money(Math.max(0,row.balance)):'—'],['待退',showBalance?money(Math.max(0,-row.balance)):'—'],
          ['團費',row.fee===null?tr('未設定'):money(row.fee)],['其他費',money(row.other)],['團費已收',money(row.received)],
          ['均攤',showBalance?money(row.share):'—'],['個人改票及取消',money(row.personal)],
          ['代墊淨額',money(row.advanced)],['歷版補款已收',money(row.collected)],['歷版退款已付',money(row.refunded)],
        ]
        return <Fragment key={row.code}>
          <tr className={open?'is-open':''}>
            <th scope="row" data-sort-excluded="detail"><button aria-expanded={open} onClick={()=>expand(open?'':row.code)}>
              {open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}<span>{who(row.code)}
                <small>{tr(row.mode==='independent'&&row.booking==='issued'?'出票後改自訂':modes[row.mode])}
                  {row.mode==='office'?' · '+tr(bookingLabels[row.booking]):''}
                  {!draft&&' · '+statusText(row)}</small>
              </span>
            </button></th>
            <td>{charges(row)===null?'—':money(charges(row)!)}</td>
            <td>{money(received(row))}</td><td>{money(row.advanced)}</td>
            <td>{showBalance?money(Math.max(0,row.balance)):'—'}</td>
            <td>{showBalance?money(Math.max(0,-row.balance)):'—'}</td>
            <td><strong className={!showBalance||!row.balance?'':row.balance>0?'fee-warning':'fee-return'}>{amount(row)}</strong></td>
          </tr>
          {open&&<tr><td colSpan={7} className="fee-expanded">
            <dl>{fields.map(([k,v])=><div key={k}><dt>{tr(k)}</dt><dd>{v}</dd></div>)}</dl>
            {!draft&&<p>{statusText(row)} · {tr(row.self?'本人可查看本版明細。':'請另行人工通知。')}</p>}
            {published&&<MailDetails row={mailByCode.get(row.code)}/>}
            <div className="fee-actions">
              {draft&&row.mode!=='pending'&&row.mode!=='payer'&&<>{button('fee',row.code)}{button('deposit',row.code)}</>}
              {!!refundable.length&&<Button variant="secondary" isDisabled={busy||blocked}
                onPress={()=>openEditor({action:'withdraw',code:row.code,original:refundable.length===1?refundable[0].ref:undefined})}>
                {tr('退回此人團費')}
              </Button>}
              {draft&&!unified&&bookable(row)&&button('buy',row.code)}
              {published&&ready&&row.balance!==0&&button(row.balance>0?'collect':'refund',row.code,true)}
              {published&&ready&&!row.notified&&button('notify',row.code)}
            </div>
            {tickets&&deskEvent&&windows&&row.mode!=='payer'&&(note===row.code?
              <TicketDesk api={windows} event={deskEvent} person={row.code} back={()=>setNote(undefined)}/>:
              <Button onPress={()=>setNote(row.code)}>{tr('同工備註')}</Button>)}
            <FeeHistory key={String(named)} {...history} code={row.code}/>
          </td></tr>}
        </Fragment>
      })}</tbody></table>
      {!list.length&&<p>{tr('沒有符合的人員。')}</p>}
    </AdminSectionCard>}
    <AdminSectionCard>
      <FeeHistory key={String(named)} {...history}/>
    </AdminSectionCard>
    {editor?.version===view.version&&!(unified&&ticketPosting(editor.action))&&<FeeForm key={editor.action} onUsePayer={unified?undefined:payer=>openEditor({action:'buy',payer})} memory={memory} capture={capture} tickets={tickets} named={named} restored={restored} view={view} editor={editor} busy={busy} post={post} person={who} close={()=>{clearFeeDraft(memory); reset(undefined); edit(undefined)}}/>}
  </>
}

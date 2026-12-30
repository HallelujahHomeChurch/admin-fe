import {annualPage,annualPageSize} from '../annual-table-size'
import {AnnualTable,AnnualTableToolbar,AnnualActionHeader,AnnualActionCell} from '../AnnualTable'
import {AnnualPagination} from '../AnnualPagination'
import {uniqueAnnualNames} from '../annual-names'
import {progressLabels} from '../ticket-progress'
import { TicketDesk } from '../TicketDesk'
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {AnnualMore,AnnualUpdating} from '../AnnualControls'
import {AnnualSearch,AppliedFilters} from '../AnnualSearch'
import {AnnualColumns,Sheet} from '../AnnualGrid'
import { nextSort, sortTableRows, type SortDirection } from '../../../lib/table-sort'
import { Button, Menu, SortableColumnHeader, Select } from '@hallelujahhomechurch/ui'
import { ChevronDown, ChevronUp, Plane, ChartNoAxesColumn, Plus } from 'lucide-react'
import { AdminSectionCard } from '../../../components/patterns'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { ticketPosting, actions, entryLabel, bookingLabels, bookingMode, mayWrite, modes, type Action, type PreviewVoid, type Command, type FeeGrants, type Row, type View } from './ledger'
import { money, originals, statuses, unassessed } from './statement'
import type { Capture } from './draft'
import { clearFeeDraft,type FeeMemory } from './entry'
import { FeeForm, type Editor } from './FeeForm'
import { FeeHistory } from './FeeHistory'
import { bookable, ticketHistory } from './ticketHistory'
import { PassengerTicketHistory } from './PassengerTicketHistory'

export type FeePosition={
  query:string; filter:typeof filters[number]; page:number; code:string
  sort:{key:Column;direction:SortDirection}|null
}

type Props={
  previewVoid?:PreviewVoid
  resume?:FeePosition; rememberPosition?:(position:FeePosition)=>void
  restrictedTickets?:boolean
  deskEvent?:import('../EditDeadline').AnnualEvent;windows?:import('../RegistrationWindows').WindowProps['api']
  toolbar?:HTMLDivElement|null; tools?:React.ReactNode
  memory:FeeMemory; capture:Capture; tickets?:(code?:string)=>void; view:View; names?:Map<string,string>; grants:FeeGrants; busy:boolean; blocked:boolean
  locate?:(code:string)=>void; check:()=>Promise<boolean|void>; post:(cmd:Command)=>Promise<void>
}
const columns={person:'人員',fee:'應繳',received:'已收',advanced:'代墊淨額',due:'待收',refund:'待退',balance:'應退補'}
const breakdown={base:'基本團費',share:'機票均攤',extra:'個人費用'}
type Column=keyof typeof columns | keyof typeof breakdown
const stages=['登記','收退','結案']
// Match ticket exceptions exactly. Unknown blockers remain visible for manual review.
const ticketIssues=new Set([
  '已交辦待查單，請確認是否出票。','已出票後異動，請登記原票扣款及實際退票金額。',
  '同一航段有不同訂單，請核對是否重複扣款。','請先核實代訂交辦與出票狀態。',
  '請核對另一航段的登記與代訂票款。','原票扣款未涵蓋完整行程，請核對去回程。',
  '自訂者仍有代訂紀錄，請查明原訂單與退票。','非代訂航段仍有票款，請核對原訂單與退票。',
])
const filters=['全部','待處理','待設定團費','票款待核對','應補','應退','未結清','已結清'] as const

export function FeePanel({previewVoid,resume,rememberPosition,toolbar,tools,restrictedTickets,deskEvent,windows,memory,capture,tickets,locate,view,names,grants,busy,blocked,check,post}:Props) {
  const tr=useStaffCopy()
  const unified=restrictedTickets||deskEvent?.ticketDeskEnabled===true
  const [note,setNote]=useState<{code:string;event:typeof deskEvent}>()
  const allowed=(action:Action,code?:string)=>!view.memberOnly||(code!=='all'&&action!=='close'&&action!=='reopen')
  const [restored,reset]=useState(()=>{
    const draft=memory.draft
    return draft && allowed(draft.input.action,draft.input.code) && !(unified&&ticketPosting(draft.input.action)) && draft.version===view.version && draft.expires>Date.now() && !blocked &&
      mayWrite(draft.input.action,grants) ? draft.input : undefined
  })
  const [editor,edit]=useState<(Editor & {version:string; next?:string})|undefined>(restored?
    {action:restored.action,code:restored.code,original:restored.original,version:view.version}:undefined)
  const [query,search]=useState(resume?.query??'')
  const [named,remember]=useState(!!names?.size)
  if (named!==!!names?.size) { remember(!!names?.size); search('') }
  const [filter,select]=useState<typeof filters[number]>(resume?.filter??'全部')
  const [focused,expand]=useState('')
  const [page,setPage]=useState(resume?.page??1)
  const [target,focusRow]=useState(resume?.code)
  const table=useRef<HTMLDivElement>(null)
  const [narrow,setNarrow]=useState(false)
  const grid=useRef<HTMLTableElement|null>(null)
  function go(next:number){
    const body=grid.current?.parentElement
    if(body)body.scrollTop=0
    setPage(next)
  }
  function show(filter:typeof filters[number],code='') {
    setExpanded(false)
    go(1)
    search(code)
    select(filter)
    expand(code)
    table.current?.scrollIntoView?.({block:'start'})
  }
  const [sort,order]=useState<FeePosition['sort']>(resume?.sort??null)
  const {rows,status,totals,blockers}=view
  const draft=status==='draft', closed=status==='closed'
  const ready=!blockers.length && status!=='stale' && !!rows.length
  const showBalance=ready
  const payable=ready&&!closed
  const outstanding=rows.filter(r=>r.balance!==0)
  const canClose=payable && !outstanding.length
  const step=closed||canClose?2:ready?1:0
  const people=new Map(rows.map(r=>[r.code,r]))
  const missing=new Set(draft?unassessed(view).map(row=>row.code):[])
  const issues=new Map<string,string[]>()
  const globalIssues:string[]=[]
  for(const message of blockers){
    const code=message.split(' ')[0]
    if(!people.has(code)||!message.startsWith(code+' ')){globalIssues.push(message);continue}
    const reason=message.slice(code.length+1)
    issues.set(code,[...issues.get(code)??[],reason==='請核定團費與其他費用。'?'待設定團費':reason])
  }
  const ticketIssue=(r:Row)=>issues.get(r.code)?.some(reason=>ticketIssues.has(reason))
  const issueText=(reason:string)=>tr(unified&&reason==='原票扣款未涵蓋完整行程，請核對去回程。'?'請在機票核對去回程、票款與付款人。':reason)
  const who=(code:string)=>names?.has(code)?names.get(code)+' · '+code:code
  function matchesFilter(row:Row,key:typeof filters[number]){
    switch(key){
      case '全部':return true
      case '待處理':return issues.has(row.code)
      case '待設定團費':return missing.has(row.code)
      case '票款待核對':return ticketIssue(row)
      case '應補':return row.balance>0
      case '應退':return row.balance<0
      case '未結清':return row.balance!==0
      case '已結清':return row.balance===0
    }
  }
  const available=filters.filter(key=>key==='全部'||
    draft&&issues.size>0&&['待處理','待設定團費','票款待核對'].includes(key)||
    showBalance&&['應補','應退','未結清','已結清'].includes(key))
  if (!available.includes(filter)) select('全部')
  const terms=query.normalize('NFKC').trim().toLowerCase().split(/\s+/)
  const found=rows.filter(r=>terms.every(term=>who(r.code).normalize('NFKC').toLowerCase().includes(term)))
  const matches=found.filter(row=>matchesFilter(row,filter))
  function charges(row:Row){
    return !showBalance || row.fee===null ? null : row.balance+row.advanced+received(row)
  }
  const received=(row:Row)=>row.received+row.collected-row.refunded
  function value(row:Row,key:Column){
    switch(key){
      case 'person':return null
      case 'base':return row.fee
      case 'share':return showBalance&&row.mode==='office'&&row.excludedLegs!=='both'?row.share:null
      case 'extra':return row.personal+row.other
      case 'fee':return charges(row)
      case 'received':return received(row)
      case 'due':return showBalance?Math.max(0,row.balance):null
      case 'refund':return showBalance?Math.max(0,-row.balance):null
      case 'balance':return showBalance?row.balance:null
      case 'advanced':return row.advanced
    }
  }
  const list=sort?sortTableRows(matches,row=>sort.key==='person'?who(row.code):value(row,sort.key),sort.direction,tr.locale):matches
  function openEditor(request:Editor) {
    if (busy || blocked || !allowed(request.action,request.code) || !mayWrite(request.action,grants)) return
    if(unified&&ticketPosting(request.action)){if(request.action==='buy')tickets?.();return}
    reset(undefined)
    if(toolbar){setExpanded(false);expand('');setNote(undefined)}
    const {action,code}=request
    let next:string|undefined
    if(toolbar&&payable&&code&&['collect','refund'].includes(action)){
      // Use the currently displayed ordering before a payment changes the sort
      // key or the completed row drops out of the active filter.
      const start=list.findIndex(row=>row.code===code)
      for(let offset=1;start>=0&&offset<list.length;offset++){
        const row=list[(start+offset)%list.length]
        if(action==='collect'?row.balance>0:row.balance<0){
          next=row.code
          break
        }
      }
    }
    edit({...request,version:view.version,next})
  }
  const ticketTotals=useMemo(()=>focused&&status!=='stale'?ticketHistory(view.entries).totals.get(focused):undefined,[focused,status,view])
  const history={allowTicketPosting:!unified,view,person:who,grants,disabled:busy||blocked,edit:openEditor}
  const deposits=useMemo(()=>draft&&mayWrite('withdraw',grants)?originals(view.entries,'withdraw'):[],[draft,grants,view])
  const button=(action:Action, code?:string, primary=false)=>allowed(action,code)&&mayWrite(action,grants)&&
    <Button key={action} variant={primary?'primary':'secondary'} isDisabled={busy||blocked}
      onPress={async()=>{
        if(action==='close'&&!await check()){setExpanded(false);return}
        openEditor({action,code})
      }}>{action==='buy'&&<Plane size={16} aria-hidden/>}{tr(action==='buy'&&unified?'前往機票':entryLabel(action))}</Button>
  const amount=(row:Row)=>!showBalance?tr('待核對'):row.balance===0?tr('已結清'):
    tr(row.balance>0?'補':'退')+' '+money(Math.abs(row.balance))
  const totalDue=rows.reduce((s,r)=>s+Math.max(0,r.balance),0)
  const totalBack=rows.reduce((s,r)=>s+Math.max(0,-r.balance),0)
  const [columnsOpen,configure]=useState(false)
  const [hidden,hideColumns]=useState<Column[]>([])
  const [expanded,setExpanded]=useState(false)
  const unique=uniqueAnnualNames(names?.values()??[])
  const {pages,current,rows:visible}=annualPage(list,page)
  function follow(code:string, destination:(code:string)=>void){
    rememberPosition?.({code,filter,page:current,query,sort})
    destination(code)
  }
  // After a successful posting move to the next person doing the same task,
  // without opening a form or submitting the next transaction.
  if(editor && editor.version!==view.version){
    edit(undefined)
    if(toolbar&&payable&&editor.next)focusRow(editor.next)
  }
  const targetIndex=target?list.findIndex(row=>row.code===target):-1
  const targetPage=Math.floor(targetIndex/annualPageSize)+1
  if(target && (targetIndex<0||page!==targetPage)){
    if(targetIndex<0)focusRow(undefined)
    else setPage(targetPage)
  }
  useLayoutEffect(()=>{
    if(!target || !toolbar || busy)return
    const button=grid.current?.querySelectorAll<HTMLButtonElement>('.fee-person-btn')[targetIndex%annualPageSize]
    if(!button)return
    const frame=requestAnimationFrame(()=>{
      button.focus()
      button.scrollIntoView?.({block:'nearest',inline:'nearest'})
      focusRow(undefined)
    })
    return ()=>cancelAnimationFrame(frame)
  },[target,targetIndex,busy,toolbar])
  const compact=!!toolbar&&status!=='stale'
  const labels={...columns,...breakdown,...(toolbar?{fee:'費用合計',received:'已繳淨額',balance:'差額'}:{})}
  const keys:Column[]=!toolbar?Object.keys(columns) as Column[]:draft&&!ready?['person']:['person','balance']
  const optional:Column[]=['base']
  if(ready)optional.push('share')
  if(rows.some(r=>r.personal||r.other))optional.push('extra')
  optional.push('advanced','received')
  if(ready)optional.push('fee')
  const visibleReason=(reason:string)=>reason!=='待設定團費'||hidden.includes('base')
  const showIssues=toolbar&&draft&&Array.from(issues.values()).some(reasons=>reasons.some(visibleReason))
  const rowActions=toolbar&&!closed&&(payable&&outstanding.length>0||!ready&&rows.some(row=>ticketIssue(row)||issues.has(row.code)&&!missing.has(row.code)))
  const trailing:(Column|'action')[]=toolbar?optional.filter(k=>!hidden.includes(k)):[]
  if(rowActions){
    if(narrow)trailing.unshift('action')
    else trailing.push('action')
  }
  function rowAction(row:Row){
    const cell=(label?:string,run?:()=>void)=><AnnualActionCell key="action" isDisabled={busy||blocked} onPress={run}>{label&&tr(label)}</AnnualActionCell>
    if(draft&&ticketIssue(row)&&tickets)return cell('前往機票',()=>follow(row.code,tickets))
    if(draft&&issues.has(row.code)&&!ticketIssue(row)&&!missing.has(row.code)&&locate&&row.mode!=='payer')
      return cell('回總覽核對',()=>follow(row.code,locate))
    const action=row.balance>0?'collect':'refund'
    if(payable&&row.balance!==0&&mayWrite(action,grants))return cell(entryLabel(action),()=>openEditor({action,code:row.code}))
    return cell()
  }
  const postings=compact&&draft?(['fee','deposit'] as const).filter(k=>mayWrite(k,grants)):[]
  const moreActions=compact&&draft&&!blocked?(['payer','void'] as const).filter(k=>mayWrite(k,grants)):[]
  const setFee=()=>openEditor({action:'fee',code:missing.size&&!view.memberOnly?'all':undefined})
  const primary=draft&&missing.size&&mayWrite('fee',grants)?
    <Button isDisabled={busy||blocked} onPress={setFee}>
      {compact||view.memberOnly?tr('設定團費'):tr('一次設定 {0} 人團費',missing.size)}</Button>:
    canClose?button('close',undefined,true):
    payable&&outstanding.length>0?<Button variant="secondary" onPress={()=>show('未結清')}>{tr('查看未結清')} · {outstanding.length}</Button>:null
  const resetFilters=()=>{search('');select('全部');order(null);expand('');go(1)}
  const stats=<dl className="fee-stats">
        <div><dt>{tr('代訂成行')}</dt><dd>{totals.office} <small>/ {totals.people} {tr('人')}</small></dd></div>
        <div><dt>{tr('機票淨額')}</dt><dd>{money(totals.gross-totals.returned)}</dd></div>
        <div><dt>{tr('應補合計')}</dt><dd>{showBalance?money(totalDue):'—'}</dd></div>
        <div><dt>{tr('應退合計')}</dt><dd>{showBalance?money(totalBack):'—'}</dd></div>
      </dl>
  const find=<AnnualTableToolbar className="fee-find" actions={compact&&<>
      {columnsOpen&&<AnnualColumns columns={optional} label={k=>tr(labels[k])} hidden={hidden} close={()=>configure(false)} save={values=>{
        hideColumns(values)
        if(sort&&values.includes(sort.key)){order(null);go(1)}
      }}/>}
      {!!postings.length&&<Menu label={tr('登記費用')} items={postings.map(id=>({id,label:tr(entryLabel(id))}))}
        trigger={<Button variant="secondary" isDisabled={busy||blocked} aria-label={tr('登記費用')}><Plus size={16} aria-hidden/><span className="annual-tool-label">{tr('登記費用')}</span></Button>}
        onAction={id=>{const action=postings.find(key=>key===id);if(action==='fee')setFee();else if(action)openEditor({action})}}/>}
      <Button variant="secondary" aria-label={tr('帳務摘要')} aria-haspopup="dialog" onPress={()=>setExpanded(true)}><ChartNoAxesColumn size={16} aria-hidden/><span className="annual-tool-label">{tr('帳務摘要')}</span></Button>
      <AnnualMore items={[{id:'columns',label:tr('欄位'),run:()=>configure(true)},
        ...moreActions.map(action=>({id:action,label:tr(actions[action]),run:()=>openEditor({action})}))]} disabled={busy}/>
    </>}>
    <AnnualSearch sharedSearch={!!toolbar} filtered={toolbar?filter!=='全部':undefined} label={tr('查詢人員')} value={query} placeholder={tr(names?.size?'搜尋人員代號或姓名':'搜尋人員代號')} onValueChange={v=>{search(v);go(1)}}>
    <Select hideLabel label={tr('篩選費用狀態')} selectedKey={filter} onSelectionChange={key=>{select(key as typeof filter);go(1)}}
      items={available.map(id=>({id,label:toolbar?tr(id)+' ('+found.filter(row=>matchesFilter(row,id)).length+')':tr(id)}))}/></AnnualSearch>
    {!toolbar&&<small role="status">{list.length} / {rows.length}</small>}
    {toolbar?<AppliedFilters items={[[filter==='全部'?'':tr(filter),()=>{select('全部');go(1)}],
      [sort?tr(labels[sort.key])+(sort.direction==='asc'?' ↑':' ↓'):'',()=>{order(null);go(1)}]]} clear={resetFilters}/>:
      (query||filter!=='全部'||sort)&&<button type="button" className="fee-clear-query" onClick={event=>{
        event.currentTarget.closest('.fee-find')?.querySelector('input')?.focus()
        resetFilters()
      }}>{tr('清除全部條件')}</button>}
  </AnnualTableToolbar>
  const summary=<>
      {status!=='stale'&&stats}
      {draft&&<div className={compact?'fee-allocation':'fee-tools'}>
        {([['團費與收退',['fee','deposit']],['代墊與票款',['payer','change','return']],['更正',['void']]] as const).map(([label,keys])=>
          !compact&&keys.some(key=>(!unified||!ticketPosting(key))&&mayWrite(key,grants))&&<details key={label}><summary>{tr(label)}</summary>
            <div className="fee-actions">{keys.map(key=>(unified&&ticketPosting(key))||(view.memberOnly&&key==='fee'&&missing.size)?null:button(key))}</div>
          </details>)}
        {compact&&!unified&&(['change','return'] as const).map(key=>button(key))}
        <details><summary>{tr('分攤方式')}</summary><p className="fee-hint">{tr('團費與其他費按人計。代訂機票淨額按航段均攤，來回算 2 段，單程算 1 段，自理航段不計。')}</p></details>
      </div>}
      {!compact&&closed&&<p>{tr('所有差額已結清。')}</p>}
      {compact&&<FeeHistory key={String(named)} {...history}/>}
  </>
  return <>
    {status==='stale'&&tools}
    {compact?expanded&&<Sheet title={tr('帳務摘要')} busy={busy} close={()=>setExpanded(false)}>
      <div className="annual-fees fee-summary">
        <div className="fee-summary-head">
          <strong>{tr(canClose?'已結清':payable?'收退中':statuses[status])}</strong>
          <div className="fee-actions">{tools}</div>
        </div>
        {summary}
        <footer>
          {draft&&!unified&&button('buy',undefined,!ready)}
          {primary}
          {!draft&&button('reopen')}
        </footer>
      </div>
    </Sheet>:
    <AdminSectionCard title={tr(statuses[status])}
      actions={<div className="fee-actions">
        {draft&&(!unified||tickets)&&button('buy',undefined,!ready)}
        {primary}
        {!draft&&button('reopen')}
      </div>}>
      <ol className="fee-steps">{stages.map((stage,i)=><li key={stage}
        aria-current={status!=='stale'&&i===step?'step':undefined}
        className={status!=='stale'&&(i<step||closed)?'is-past':''}><span>{i+1}</span>{tr(stage)}</li>)}</ol>
      {summary}
    </AdminSectionCard>}
    {!toolbar&&rows.some(r=>r.mode==='pending')&&
      <p className="fee-warning">{tr('請在會前回總覽核實待審資格，並在機票頁完成出票或異動追蹤，再重新查詢費用。')}</p>}
    {!!globalIssues.length&&<ul className="fee-exceptions">{globalIssues.map((message,i)=><li key={i}>{message}</li>)}</ul>}
    {(!toolbar||status==='stale')&&issues.size>0&&<details className="fee-exceptions" open>
      <summary>{tr('待核對')} · {issues.size}</summary><ul className="fee-scroll">
        {Array.from(issues,([code,reasons])=><li key={code}>{who(code)} · {reasons.map(issueText).join(' ')}
          <div className="fee-actions">
            {status!=='stale'&&<Button variant="secondary" size="sm" onPress={()=>show('全部',code)}>{tr('逐人明細')} · {who(code)}</Button>}
            {locate&&people.get(code)?.mode!=='payer'&&<Button variant="secondary" size="sm" isDisabled={busy||blocked} onPress={()=>locate(code)}>{tr('回總覽核對')} · {code}</Button>}
          </div>
        </li>)}
      </ul>
    </details>}
    {status!=='stale'&&<AdminSectionCard flush={!!toolbar} headerClassName={toolbar&&names?.size?'annual-sr-count':undefined} title={tr('逐人明細')} description={names?.size?undefined:tr('以報名代號核帳。從已授權名單進入可比對姓名。')}>
      <div ref={table}>{toolbar?createPortal(find,toolbar):find}</div>
      <AnnualTable grid={grid} onCompactChange={setNarrow} frameClass="person-grid annual-fee-matrix" className="fee-table" aria-label={tr('逐人明細')}
        footer={<AnnualPagination page={current} totalPages={pages} countLabel={busy?<AnnualUpdating/>:<span>{tr('{0} 人',list.length)}</span>} onPageChange={go}/>}>
      <thead><tr>
        {keys.map(k=>!showBalance&&k!=='person'&&k!=='received'&&k!=='advanced'
          ? <th key={k} scope="col" data-sort-excluded="detail">{tr(labels[k])}</th>
          : <SortableColumnHeader key={k} direction={sort?.key===k?sort.direction:undefined}
            onSort={()=>{order(nextSort(sort,k));go(1)}}>{tr(labels[k])}</SortableColumnHeader>)}
        {showIssues&&<th scope="col" className="fee-text" data-sort-excluded="detail">{tr('待核對')}</th>}
        {trailing.map(k=>k==='action'?<AnnualActionHeader key={k}/>:<SortableColumnHeader key={k} direction={sort?.key===k?sort.direction:undefined}
            onSort={()=>{order(nextSort(sort,k));go(1)}}>{tr(labels[k])}</SortableColumnHeader>)}
      </tr></thead>
      <tbody>{visible.map(row=>{
        const open=row.code===focused
        const refundable=open&&ready&&row.balance<0?deposits.filter(e=>e.code===row.code):[]
        const booking=row.mode==='office' ? [
          tr(bookingMode(row)),
          row.excludedLegs!=='both'&&tr(row.ticketProgress?progressLabels[row.ticketProgress]:bookingLabels[row.booking]),
        ].filter(Boolean).join(' · ') : tr(row.mode==='independent'&&row.booking==='issued'?'出票後改自訂':modes[row.mode])
        const fields=toolbar?[
          [labels.balance,amount(row)],[labels.fee,charges(row)===null?'—':money(charges(row)!)],
          [labels.base,row.fee===null?tr('未設定'):money(row.fee)],[labels.share,ready&&row.mode==='office'&&row.excludedLegs!=='both'?money(row.share):'—'],
          [labels.advanced,money(row.advanced)],[labels.received,money(received(row))],
          ...([['其他費',row.other],['個人改票及取消',row.personal],['預收淨額',row.collected||row.refunded?row.received:0],
            ['歷版補款已收',row.collected],['歷版退款已付',row.refunded]] as const).filter(([,n])=>n).map(([k,n])=>[k,money(n)]),
        ]:[
          ['應繳',charges(row)===null?'—':money(charges(row)!)],['已收',money(received(row))],
          ['待收',showBalance?money(Math.max(0,row.balance)):'—'],['待退',showBalance?money(Math.max(0,-row.balance)):'—'],
          ['團費',row.fee===null?tr('未設定'):money(row.fee)],['其他費',money(row.other)],['預收淨額',money(row.received)],
          ['均攤',showBalance?money(row.share):'—'],['個人改票及取消',money(row.personal)],
          ['代墊淨額',money(row.advanced)],['歷版補款已收',money(row.collected)],['歷版退款已付',money(row.refunded)],
        ]
        const detail=(content:React.ReactNode)=>toolbar?
          editor?.version===view.version?null:createPortal(<Sheet title={who(row.code)} close={()=>{expand('');setNote(undefined)}} busy={busy}><div className="fee-expanded">{content}</div></Sheet>,toolbar):
          <tr><td colSpan={7} className="fee-expanded">{content}</td></tr>
        return <Fragment key={row.code}>
          <tr className={open?'is-open':''}>
            <th scope="row" data-sort-excluded="detail">{toolbar ? (
              <button className="annual-name fee-person-btn" aria-haspopup="dialog" aria-expanded={open} onClick={()=>expand(open?'':row.code)}>
                {names?.get(row.code)?.trim() || row.code}
                {names?.get(row.code)?.trim()&&<small className={unique(names.get(row.code)!)?'annual-secondary-code':undefined}>{row.code}</small>}
              </button>
            ) : (
              <button aria-expanded={open} onClick={()=>expand(open?'':row.code)}>
                {open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}<span>{who(row.code)}
                  <small>{booking}</small>
                </span>
              </button>
            )}</th>
            {!toolbar&&<>
              <td>{charges(row)===null?'—':money(charges(row)!)}</td>
              <td>{money(received(row))}</td><td>{money(row.advanced)}</td>
              <td>{showBalance?money(Math.max(0,row.balance)):'—'}</td>
              <td>{showBalance?money(Math.max(0,-row.balance)):'—'}</td>
            </>}
            {(!toolbar||!draft||ready)&&<td><strong className={!showBalance||!row.balance?'':row.balance>0?'fee-warning':'fee-return'}>{amount(row)}</strong></td>}
            {showIssues&&<td className="fee-text fee-reason">{issues.get(row.code)?.filter(visibleReason).map(issueText).join(' ')||'—'}</td>}
            {trailing.map(k=>{
              if(k==='action')return rowAction(row)
              const n=value(row,k)
              return <td key={k}>{n!==null?money(n):k==='base'&&missing.has(row.code)?tr('未設定'):'—'}</td>
            })}
          </tr>
          {open&&detail(<>
            {toolbar&&<p>{booking}</p>}
            {toolbar&&issues.get(row.code)?.map(reason=><p key={reason}>{issueText(reason)}</p>)}
            <dl>{fields.map(([k,v])=><div key={k}><dt>{tr(k)}</dt><dd>{v}</dd></div>)}</dl>
            {ticketTotals&&<PassengerTicketHistory code={row.code} total={ticketTotals} person={who}/>}
            <div className="fee-actions">
              {draft&&row.mode!=='pending'&&row.mode!=='payer'&&<>{(!toolbar||!missing.has(row.code))&&button('fee',row.code)}{button('deposit',row.code)}</>}
              {!!refundable.length&&<Button variant="secondary" isDisabled={busy||blocked}
                onPress={()=>openEditor({action:'withdraw',code:row.code,original:refundable.length===1?refundable[0].ref:undefined})}>
                {tr(entryLabel('withdraw'))}
              </Button>}
              {draft&&!unified&&bookable(row)&&button('buy',row.code)}
              {!toolbar&&payable&&row.balance!==0&&button(row.balance>0?'collect':'refund',row.code,true)}
              {tickets&&deskEvent&&windows&&row.mode!=='payer'&&(note?.event!==deskEvent||note?.code!==row.code)&&
                <Button variant="secondary" onPress={()=>setNote({code:row.code,event:deskEvent})}>{tr('同工備註')}</Button>}
            </div>
            {tickets&&deskEvent&&windows&&row.mode!=='payer'&&note?.event===deskEvent&&note?.code===row.code&&
              <TicketDesk api={windows} event={deskEvent} person={row.code} back={()=>setNote(undefined)}/>}
            <FeeHistory key={String(named)} {...history} code={row.code}/>
          </>)}
        </Fragment>
      })}</tbody></AnnualTable>
      {!list.length&&<p>{tr('沒有符合的人員。')}</p>}
    </AdminSectionCard>}
    {!compact&&<AdminSectionCard>
      <FeeHistory key={String(named)} {...history}/>
    </AdminSectionCard>}
    {editor?.version===view.version&&!(unified&&ticketPosting(editor.action))&&<FeeForm previewVoid={previewVoid} key={editor.action} onUsePayer={unified?undefined:payer=>openEditor({action:'buy',payer})} memory={memory} capture={capture} tickets={tickets} named={named} restored={restored} view={view} editor={editor} busy={busy} post={post} person={who} close={()=>{clearFeeDraft(memory); reset(undefined); edit(undefined)}}/>}
  </>
}

import { Fragment, useState } from 'react'
import { nextSort, sortTableRows, type SortDirection } from '../../../lib/table-sort'
import { Button, SortableColumnHeader } from '@hallelujahhomechurch/ui'
import { Calculator, ChevronDown, ChevronUp, Plane } from 'lucide-react'
import { AdminSectionCard } from '../../../components/patterns'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { taipei } from '../registration-time'
import { actions, bookingLabels, legs, mayWrite, modes, totalKeys, totalsLabels, type Action, type Command, type FeeGrants, type Row, type View } from './ledger'
import { method, money, reasons, statuses } from './statement'
import type { Capture } from './draft'
import { clearFeeDraft,type FeeMemory } from './entry'
import { FeeForm, type Editor } from './FeeForm'

type Props={
  memory:FeeMemory; capture:Capture; tickets?:()=>void; view:View; names?:Map<string,string>; grants:FeeGrants; busy:boolean; blocked:boolean
  reviewed:boolean; check:()=>void; post:(cmd:Command)=>Promise<void>
}
const columns={person:'人員',fee:'團費及其他',received:'團費實收淨額',advanced:'代墊淨額',share:'均攤',balance:'應退補'}
type Column=keyof typeof columns
const stages=['登記','試算','發布通知','收退','結案']
const filters=['全部','待處理','應補','應退','待通知','待人工通知','待本人確認','已結清'] as const

function History({view,person}:{view:View;person:(code:string)=>string}) {
  const tr=useStaffCopy()
  const [query,search]=useState('')
  const voided=new Set(view.entries.filter(e=>e.action==='void').map(e=>e.original))
  const entries=view.entries.map((cmd,i)=>({...cmd,id:view.operationIds[i]})).reverse()
    .filter(e=>[e.id,e.code,e.ref,e.original,e.order,e.payer,...(e.lines??[]).map(l=>l.code)]
      .some(f=>f?.toLowerCase().includes(query.trim().toLowerCase())))
  return <details className="fee-history">
    <summary>{tr('歷次登記')} · {view.entries.length}</summary>
    <input type="search" value={query} onChange={e=>search(e.target.value)} aria-label={tr('查詢紀錄')}
      placeholder={tr('搜尋交易碼、訂單碼、人員代號或操作編號')}/>
    <div className="fee-scroll">
      {entries.map(e=><details key={e.id}>
        <summary>
          <strong>{tr(actions[e.action])}</strong> {[e.date,e.ref,e.order,e.code==='all'?tr('批次'):e.code&&person(e.code),
            e.amount!==undefined&&money(e.amount),e.ref&&voided.has(e.ref)&&tr('已沖銷')].filter(Boolean).join(' · ')}
        </summary>
        {e.action==='fee'&&<p>{tr('其他費')} · {money(e.other??0)}</p>}
        {e.payer&&<p>{tr('付款人')} · {e.payer==='office'?tr('辦公室'):person(e.payer)}</p>}
        {e.original&&<p>{tr('原交易')} · {e.original}</p>}
        {e.method&&<p>{tr(method[e.method])}</p>}
        {e.reason&&<p>{tr(reasons[e.reason])}</p>}
        {e.lines?.map(l=><p key={l.code+l.leg}>{person(l.code)} · {tr(legs[l.leg])} · {money(l.amount)}</p>)}
        {e.totals&&<p>{totalKeys.map(k=>tr(totalsLabels[k])+' '+money(e.totals![k])).join(' · ')}</p>}
        <small>{tr('操作編號')} · {e.id}</small>
      </details>)}
      {!entries.length&&<p>{tr('沒有符合的紀錄。')}</p>}
    </div>
  </details>
}

export function FeePanel({memory,capture,tickets,view,names,grants,busy,blocked,reviewed,check,post}:Props) {
  const tr=useStaffCopy()
  const [restored,reset]=useState(()=>{
    const draft=memory.draft
    return draft && draft.version===view.version && draft.expires>Date.now() && !blocked &&
      mayWrite(draft.input.action,grants) ? draft.input : undefined
  })
  const [editor,edit]=useState<(Editor & {version:string})|undefined>(restored?
    {action:restored.action,code:restored.code,original:restored.original,version:view.version}:undefined)
  const [query,search]=useState('')
  const [named,remember]=useState(!!names)
  if (named!==!!names) { remember(!!names); search('') }
  const [filter,select]=useState<typeof filters[number]>('全部')
  const [focused,expand]=useState('')
  const [sort,order]=useState<{key:Column;direction:SortDirection}|null>(null)
  const {rows,status,totals,blockers}=view
  const draft=status==='draft', published=status==='published', closed=status==='closed'
  const ready=!blockers.length && status!=='stale' && !!rows.length
  const showBalance=ready && (!draft||reviewed)
  const unnotified=rows.filter(r=>!r.notified)
  const outstanding=rows.filter(r=>r.balance!==0)
  const canClose=published && ready && !unnotified.length && !outstanding.length
  const step=closed||canClose?4:published?3:reviewed?2:ready?1:0
  const affected=new Set(blockers.map(b=>b.split(' ')[0]))
  const who=(code:string)=>names?.has(code)?names.get(code)+' · '+code:code
  const matches=rows.filter(r=>who(r.code).toLowerCase().includes(query.trim().toLowerCase()) && (
    filter==='全部' || filter==='待處理'&&affected.has(r.code) ||
    filter==='待通知'&&published&&!r.notified ||
    filter==='待人工通知'&&published&&!r.self&&!r.notified ||
    filter==='待本人確認'&&published&&r.self&&!r.notified ||
    showBalance&&(filter==='應補'&&r.balance>0 || filter==='應退'&&r.balance<0 || filter==='已結清'&&r.balance===0)))
  const list=sort?sortTableRows(matches,row=>{
    if (sort.key==='person') return who(row.code)
    if (sort.key==='fee') return row.fee===null?null:row.fee+row.other
    if (!showBalance && (sort.key==='share'||sort.key==='balance')) return null
    return row[sort.key]
  },sort.direction,tr.locale):matches
  const button=(action:Action, code?:string, primary=false)=>mayWrite(action,grants)&&
    <Button key={action} variant={primary?'primary':'secondary'} isDisabled={busy||blocked}
      onPress={()=>{reset(undefined); edit({action,code,version:view.version})}}>{action==='buy'&&<Plane size={16} aria-hidden/>}{tr(actions[action])}</Button>
  const amount=(row:Row)=>!showBalance?tr(ready?'待試算':'待核對'):row.balance===0?tr('已結清'):
    tr(row.balance>0?'補':'退')+' '+money(Math.abs(row.balance))
  const statusText=(row:Row)=>row.notified?tr('已確認'):tr(row.self?'待本人確認':'待人工通知')
  const totalDue=rows.reduce((s,r)=>s+Math.max(0,r.balance),0)
  const totalBack=rows.reduce((s,r)=>s+Math.max(0,-r.balance),0)
  return <>
    <AdminSectionCard title={tr(statuses[status])} description={view.publishedAt?tr('發布時間')+' '+taipei(view.publishedAt,tr.locale):undefined}
      actions={<div className="fee-actions">
        {draft&&button('buy',undefined,!ready)}
        {draft&&<Button variant={ready&&!reviewed?'primary':'secondary'} isDisabled={busy||blocked} onPress={check}>
          <Calculator size={16} aria-hidden/>{tr('一鍵結算')}</Button>}
        {ready&&reviewed&&draft&&button('publish',undefined,true)}
        {canClose&&button('close',undefined,true)}
        {!draft&&button('reopen')}
      </div>}>
      <ol className="fee-steps">{stages.map((stage,i)=><li key={stage}
        aria-current={status!=='stale'&&i===step?'step':undefined}
        className={status!=='stale'&&(i<step||closed)?'is-past':''}><span>{i+1}</span>{tr(stage)}</li>)}</ol>
      {draft&&<div className="fee-actions">
        {(['fee','deposit','withdraw','payer','change','return','void'] as const).map(a=>button(a))}
      </div>}
      {status!=='stale'&&<dl className="fee-stats">
        <div><dt>{tr('代訂成行')}</dt><dd>{totals.office} <small>/ {totals.people} {tr('人')}</small></dd></div>
        <div><dt>{tr('平台扣款淨額')}</dt><dd>{money(totals.gross-totals.returned)}</dd></div>
        <div><dt>{tr('應補合計')}</dt><dd>{showBalance?money(totalDue):'—'}</dd></div>
        <div><dt>{tr('應退合計')}</dt><dd>{showBalance?money(totalBack):'—'}</dd></div>
      </dl>}
      {draft&&<p className="fee-hint">{tr(reviewed?'請逐人確認差額。發布後本人可在「我的報名」查閱，其他對象需人工通知。':
        '一鍵結算只會試算。團費與其他費按人計，原票淨額只由代訂成行者均攤。')}</p>}
      {published&&<p>{tr('待確認通知')} {unnotified.length}（{tr('待人工通知')} {unnotified.filter(r=>!r.self).length}） · {tr('尚待結清')} {outstanding.length} · {tr('請展開個人明細登記收退及人工通知。')}</p>}
      {closed&&<p>{tr('所有差額已結清，通知均已確認。')}</p>}
      {rows.some(r=>r.mode==='pending')&&
        <p className="fee-warning">{tr('請在會前回名單核實待審資格，並在訂票頁完成出票或異動追蹤，再重新查詢費用。')}</p>}
      {blockers.length>0&&<details className="fee-exceptions" open>
        <summary>{tr('待核對')} · {blockers.length}</summary><ul className="fee-scroll">
          {blockers.map((b,i)=><li key={i}>{b}</li>)}
        </ul>
      </details>}
    </AdminSectionCard>
    {status!=='stale'&&<AdminSectionCard title={tr('逐人明細')} description={names?.size?tr('依本場已授權名單比對，請核對代號。'):tr('以報名代號核帳。從已授權名單進入可比對姓名。')}>
      <div className="fee-find">
        <input type="search" aria-label={tr('查詢人員')} value={query} placeholder={tr(names?.size?'搜尋人員代號或姓名':'搜尋人員代號')} onChange={e=>search(e.target.value)}/>
        <select aria-label={tr('篩選費用狀態')} value={filter} onChange={e=>select(e.target.value as typeof filter)}>
          {filters.filter(key=>key==='全部'||['待通知','待人工通知','待本人確認'].includes(key)&&published||key==='待處理'&&!ready||showBalance&&['應補','應退','已結清'].includes(key))
            .map(key=><option key={key} value={key}>{tr(key)}</option>)}
        </select>
        <small>{list.length} / {rows.length}</small>
      </div>
      <table className="fee-table"><thead><tr>
        {(Object.keys(columns) as Column[]).map(k=>!showBalance&&(k==='balance'||k==='share')
          ? <th key={k} data-sort-excluded="detail">{tr(columns[k])}</th>
          : <SortableColumnHeader key={k} direction={sort?.key===k?sort.direction:undefined}
            onSort={()=>order(nextSort(sort,k))}>{tr(columns[k])}</SortableColumnHeader>)}
      </tr></thead>
      <tbody>{list.map(row=>{
        const open=row.code===focused
        const fields=[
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
            <td>{row.fee===null?tr('未設定'):money(row.fee+row.other)}</td>
            <td>{money(row.received)}</td><td>{money(row.advanced)}</td><td>{showBalance?money(row.share):'—'}</td>
            <td><strong className={!showBalance||!row.balance?'':row.balance>0?'fee-warning':'fee-return'}>{amount(row)}</strong></td>
          </tr>
          {open&&<tr><td colSpan={6} className="fee-expanded">
            <dl>{fields.map(([k,v])=><div key={k}><dt>{tr(k)}</dt><dd>{v}</dd></div>)}</dl>
            {!draft&&<p>{statusText(row)} · {tr(row.self?'本人可查看本版明細。':'請另行人工通知。')}</p>}
            <div className="fee-actions">
              {draft&&row.mode!=='pending'&&row.mode!=='payer'&&<>{button('fee',row.code)}{button('deposit',row.code)}</>}
              {published&&ready&&row.balance!==0&&button(row.balance>0?'collect':'refund',row.code,true)}
              {published&&ready&&!row.notified&&button('notify',row.code)}
            </div>
          </td></tr>}
        </Fragment>
      })}</tbody></table>
      {!list.length&&<p>{tr('沒有符合的人員。')}</p>}
    </AdminSectionCard>}
    <AdminSectionCard>
      <History key={String(named)} view={view} person={who}/>
    </AdminSectionCard>
    {editor?.version===view.version&&<FeeForm memory={memory} capture={capture} tickets={tickets} named={named} restored={restored} view={view} editor={editor} busy={busy} post={post} person={who} close={()=>{clearFeeDraft(memory); reset(undefined); edit(undefined)}}/>}
  </>
}

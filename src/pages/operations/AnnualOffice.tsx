import { useContext } from 'react'
import { AnnualWorkspace } from './annual-context'
import { useStaffCopy } from '../../preferences/staff-copy'
import { RosterExport } from './AnnualWorkspace'
import { AlignmentPreview,type AlignmentResult } from './AlignmentPreview'
import { useEffect,useCallback,useRef, useState, type ReactNode } from 'react'
import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { classify } from './annual-queue'
import { roomLabel, type FollowUp, type OfficeTable } from './office-rows'
import './annual-office.css'

type Tab='名單'|'訂票'|'住宿'
type Person=ReturnType<typeof classify>&{row:string[]}
type Props={
  table:OfficeTable
  verify:(apply:()=>void,wait?:number)=>void
  original:(id:string,code:string)=>void
  documents:boolean
  resolve:(view:'tickets'|'missing'|'close',code:string)=>void
  download?:()=>void
  hide:()=>void
  openTable?:(view:'tickets'|'missing')=>void
  reviewRooms:()=>void
  track?:(record:FollowUp)=>ReactNode
  allocation?:ReactNode
  inspectAlignment?:(signal:AbortSignal)=>Promise<AlignmentResult>
  globalAdmin:boolean
}
function Sheet({title,close,children}:{title:string;close:()=>void;children:ReactNode}) {
  const tr = useStaffCopy()

  const mount=useCallback((el:HTMLDialogElement|null)=>{
    if(el&&!el.open) el.showModal()
    return ()=>el?.close()
  },[])
  return <dialog className="annual-sheet" aria-label={title} ref={mount} onCancel={e=>{e.preventDefault();close()}}>
    <header><h3>{title}</h3><Button variant="ghost" onPress={close}>{tr("關閉")}</Button></header>
    {children}
  </dialog>
}
export function AnnualOffice({table,verify,original,resolve,documents,download,hide,reviewRooms,openTable,track,allocation,globalAdmin,inspectAlignment}:Props) {
  const {edit}=useContext(AnnualWorkspace)
  const tr = useStaffCopy()

  const [,tick]=useState(0)
  useEffect(()=>{
    const next=Math.min(...Object.values(table.tracking??{}).map(t=>Date.parse(t.followAt??'')).filter(ms=>ms>Date.now()))
    if(!Number.isFinite(next)||next-Date.now()>300000)return
    const timer=setTimeout(()=>tick(n=>n+1),next-Date.now()+1)
    return ()=>clearTimeout(timer)
  })
  const people=table.rows.map(row=>({...classify(table,row),row}))
  const [tab,setTab]=useState<Tab>('名單')
  const [page,go]=useState(1)
  const [scope,filter]=useState('全部')
  const [query,type]=useState('')
  const [term,search]=useState('')
  const [sort,order]=useState('原順序')
  const [focus,select]=useState<string>()
  const [mode,panel]=useState<'preview'|'export'|'allocate'>()
  const tools=useRef<HTMLDetailsElement>(null)
  const preview=mode==='preview'
  const person=people.find(p=>p.code===focus)
  const rooms=tab==='住宿',tickets=tab==='訂票'
  const list=people.filter(p=>rooms?!p.closed&&p.stay&&['已核准','取消待審'].includes(p.row[2]):tickets?
    (p.attention||!p.closed||p.chase)&&(p.row[4]!=='不適用'||p.chase||p.contact):true)
  const predicates:Record<string,(p:Person)=>boolean>={
    '全部':p=>!p.closed||p.attention||tickets&&p.chase,
    '已取消':p=>p.row[2]==='已取消','已退回':p=>p.row[2]==='已退回',
    '待核對':p=>p.review,'可交辦':p=>p.ready,'已交辦':p=>p.ticket.startsWith('已交辦'),
    '已出票':p=>p.ticket.startsWith('已出票'),'異動追蹤':p=>p.chase,
    '調整待審':p=>!!p.stay?.pending,'待配房':p=>!p.stay?.room,'特殊需求':p=>!!table.needs?.[p.code]
  }
  const categories=['待同工核對','待補護照資料','待審核異動','待聯絡','待追蹤異動','待確認聯絡方式','已退件待補正','暫停或資格待確認']
  for (const task of categories) predicates[task]=p=>p.tasks.includes(task)
  const active=categories.filter(k=>scope===k||list.some(predicates[k]))
  const choices=rooms?['全部','調整待審','待配房','特殊需求']:tickets?['全部','異動追蹤','待核對','可交辦',...active.filter(k=>!['待同工核對','待追蹤異動'].includes(k)),'已交辦','已出票']:['全部',...active,'已取消','已退回','特殊需求']
  const limit=rooms||tickets?4:Math.max(4,1+active.length)
  const extra=choices.slice(limit)
  const results=term===query?list.filter(p=>predicates[scope](p)&&[p.code,p.row[1],p.stay?.room,p.stay?.groupId]
    .some(v=>v?.toLowerCase().includes(term.trim().toLowerCase()))):[]
  if(sort!=='原順序')results.sort((a,b)=>a.row[sort==='姓名'?1:0].localeCompare(b.row[sort==='姓名'?1:0],'zh-TW'))
  const pending=results.filter(p=>p.stay?.pending)
  const caseCount=pending.length&&pending.every(p=>table.stayCases?.[p.code])?
    new Set(pending.map(p=>table.stayCases![p.code])).size:0
  const pages=Math.max(1,Math.ceil(results.length/20)), visible=Math.min(page,pages)
  function choose(next:Tab,choice='全部') {
    verify(()=>{setTab(next);filter(choice);go(1);select(undefined);search(query)})
  }
  function action(p:Person) {
    if(p.closed&&!p.chase)return
    if(rooms)return p.stay?.pending?(['審核','original'] as const):undefined
    if(documents && p.row[4]==='已交辦，需追蹤')return ['處理交辦','close'] as const
    if(p.attention&&!p.review&&p.stay&&!p.ticket.startsWith('已出票'))return ['處理異動','original'] as const
    if(!rooms&&documents&&p.review)return ['核對','missing'] as const
    if(!rooms&&documents&&(p.ready||p.ticket==='已交辦'))return [p.ready?'交辦':'處理交辦','tickets'] as const
  }
  function handle(p:Person){
    const task=action(p)
    if(task)verify(()=>{
      select(undefined)
      if(task[1]==='original'&&p.stay)original(p.stay.entryId,p.code)
      else if(task[1]!=='original')resolve(task[1],p.code)
    })
  }
  function open(next:typeof mode) {
    if(tools.current)tools.current.open=false
    verify(()=>panel(next))
  }
  const close=()=>{select(undefined);panel(undefined)}
  return <div className="annual-desk">
    <div className="annual-nav"><nav aria-label={tr("報名作業")}>
      {(['名單','訂票','住宿'] as const).map(key=><button key={key} aria-current={tab===key?'page':undefined} onClick={()=>choose(key)}>{tr(key)}</button>)}
      {edit&&<button onClick={()=>verify(edit)}>{tr("報名表單")}</button>}
    </nav>
    <details ref={tools}><summary>{tr("更多")}</summary><div>
      {openTable&&<button onClick={()=>openTable('missing')}>{tr("補件與核對")}</button>}
      {openTable&&documents&&<button onClick={()=>openTable('tickets')}>{tr("代訂機票表")}</button>}
      {globalAdmin&&<button onClick={()=>open('preview')}>{tr("舊單對齊預覽")}</button>}
      {download&&<RosterExport open={()=>open('export')}/>}
      <button onClick={hide}>{tr("隱藏名單")}</button>
    </div></details></div>
    {rooms&&<div className="toolbar-actions"><Button variant="secondary" onPress={reviewRooms}>{tr("同房審核")}</Button>{allocation&&<Button onPress={()=>open('allocate')}>{tr("安排房間")}</Button>}</div>}
    <div className="annual-query"><input type="search" aria-label={tr("搜尋姓名、編號或房號")} placeholder={tr("搜尋姓名、編號或房號")} autoComplete="off"
      value={query} onChange={e=>{const v=e.target.value;type(v);verify(()=>{search(v);go(1)},250)}}/>
      {extra.length>0&&<select aria-label={tr("其他篩選")} value={extra.includes(scope)?scope:''} onChange={e=>choose(tab,e.target.value||'全部')}>
        <option value="">{tr("其他篩選")}</option>
        {extra.map(key=><option key={key} value={key}>{tr("{0} · {1} 人", tr(key), list.filter(predicates[key]).length)}</option>)}
      </select>}
      <select aria-label={tr("排序")} value={sort} onChange={e=>{const v=e.target.value;verify(()=>{order(v);go(1);search(query)})}}>
        {['原順序','姓名','編號'].map(key=><option key={key} value={key}>{tr(key)}</option>)}
      </select>
    </div>
    <div className="annual-shortcuts">{choices.slice(0,limit).map(k=><button key={k} aria-pressed={scope===k} onClick={()=>choose(tab,k)}>{tr(k)} <b>{list.filter(predicates[k]).length}</b></button>)}

    </div>
    {!rooms&&<small className="annual-hint">{tr("各項為全場人數，同一人可有多項待辦。{0}", query&&term===query && tr("搜尋符合") + results.length + tr("人"))}</small>}
    {rooms&&caseCount>0&&<p>{tr("同房調整待審 {0} 件，涉及 {1} 人", caseCount, pending.length)}</p>}
    <div className="annual-line annual-head"><span>{tr("姓名／編號")}</span><span>{rooms?tr("同房需求"):tr("報名")}</span><span>{rooms?tr("房間安排"):tr("機票進度")}</span><span>{rooms?tr("特殊需求"):tickets?tr("交辦對象"):tr("住宿安排")}</span><span/></div>
    {results.slice((visible-1)*20,visible*20).map(p=>{
      const {row,code,stay}=p
      const primary=action(p)
      const tasks=p.tasks.filter(task=>task!==p.ticket && !(task==='待同工核對'&&p.review) && !(task==='待補護照資料'&&p.ticket==='待補件'))
      return <div className="annual-line" key={code}>
        <button className="annual-name" onClick={()=>verify(()=>select(code))}>{row[1]}<small>{code}</small></button>
        <span>{rooms&&stay?roomLabel({...stay,room:undefined,pending:undefined},tr):tr(row[2])}</span>
        <span data-attention={rooms?!!stay?.pending:p.attention}>{rooms?stay?.room||tr("待配房"):p.ticket==='待補件'?tr("待補護照資料"):p.review?tr("待同工核對"):tr(p.ticket)}{!rooms&&tasks.length>0&&<small>{tasks.map(task=>tr(task)).join(' · ')}</small>}{!rooms&&table.flightRequests?.[code]&&<small>{tr("申請改為{0}", tr(table.flightRequests[code]))}</small>}</span>
        <span>{rooms?(table.needs?.[code]?tr("有需求"):'—'):tickets?p.follow?.recipient||'—':stay?.room||tr("未配房")}{stay?.pending&&<small>{tr("同房調整待審")}</small>}</span>
        {primary&&<button className="annual-action" onClick={()=>handle(p)}>{tr(primary[0])}</button>}
      </div>
    })}
    {!results.length&&<p role="status">{term!==query?tr("搜尋中…"):tr("目前沒有符合的人員。")}{tab!=='名單'&&<button onClick={()=>choose('名單')}>{tr("查全場名單")}</button>}</p>}
    <PaginationBar page={visible} totalPages={pages} countLabel={results.length+' ' + tr("人")} labels={{previous:tr("上一頁"),next:tr("下一頁")}} onPageChange={n=>verify(()=>go(n))}/>
    {person&&<Sheet title={person.row[1]} close={close}>
      <p>{person.code} · {tr(person.row[2])}</p>
      {person.tasks.length>0&&<p>{tr("待辦 · {0}", person.tasks.map(task=>tr(task)).join('、'))}</p>}
      <dl><div><dt>{tr("機票安排")}</dt><dd>{tr(person.row[3])} · {tr(person.ticket)}</dd></div>
        {table.flightRequests?.[person.code]&&<div><dt>{tr("申請變更")}</dt><dd>{tr(table.flightRequests[person.code])}</dd></div>}
        <div><dt>{tr("住宿")}</dt><dd>{person.stay?roomLabel(person.stay,tr):'—'}</dd></div>
        {table.needs?.[person.code]&&<div><dt>{tr("特殊需求")}</dt><dd>{table.needs[person.code]}</dd></div>}
        {table.emergencyContacts?.[person.code] && <><div><dt>{tr("緊急聯絡人")}</dt><dd>{table.emergencyContacts[person.code].name}</dd></div>
          <div><dt>{tr("緊急聯絡電話")}</dt><dd>{table.emergencyContacts[person.code].phone}</dd></div></>}
        {[5,6,7,8,9,10,11].map(i=><div key={i}><dt>{tr(table.headers[i])}</dt><dd>{person.row[i]||'—'}</dd></div>)}
      </dl>
      {person.follow&&person.ticket.startsWith('已出票')&&track?.(person.follow)}
      {person.changed&&<p role="alert">{tr("交付後資料有異動，請停用舊檔。")}</p>}
      <footer>{person.stay&&action(person)?.[1]!=='original'&&<Button variant="secondary" onPress={()=>verify(()=>original(person.stay!.entryId,person.code))}>{tr("查看原單")}</Button>}
      {action(person)&&<Button onPress={()=>handle(person)}>{tr(action(person)?.[0] ?? '')}</Button>}</footer>
    </Sheet>}
    {preview&&<Sheet title={tr("舊單對齊預覽")} close={close}>
      <AlignmentPreview table={table} inspect={inspectAlignment}/>
    </Sheet>}
    {mode==='export'&&download&&<Sheet title={tr("匯出全場")} close={close}><p>{tr("完整 Excel 包含全場 {0} 人及可訂票者的護照資料，不套用目前篩選。", people.length)}</p><Button onPress={()=>{close();download()}}>{tr("確認下載完整 Excel")}</Button></Sheet>}
    {mode==='allocate'&&<Sheet title={tr("安排房間")} close={close}>{allocation}</Sheet>}
  </div>
}

import {AnnualGrid,Sheet} from './AnnualGrid'
import { TicketRoster } from './ticket-roster'
import { affiliation, minor, useAffiliation } from './Affiliation'
import { useContext } from 'react'
import { useTicketPurchases } from './fees/useTicketPurchases'
import { AnnualTabs } from './AnnualTabs'
import { AnnualWorkspace, type AnnualPosition } from './annual-context'
import { useStaffCopy } from '../../preferences/staff-copy'
import { RosterExport } from './AnnualWorkspace'
import { AlignmentPreview,type AlignmentResult } from './AlignmentPreview'
import { useLayoutEffect,useRef, useState, type ReactNode } from 'react'
import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { classify } from './annual-queue'
import { roomIntentLabel, caseLabels, needsOrderDecision, type FollowUp, type OfficeCase, type OfficeTable } from './office-rows'
import { groupLabels, roomProgress, stayChoices } from './annual-stay'
import './annual-office.css'

type Tab='名單'|'訂票'|'住宿'
type Person=ReturnType<typeof classify>&{row:string[]}
const normalize=(value:string)=>value.normalize('NFKC').trim().toLowerCase()
const nameKey=(value:string)=>normalize(value).replace(/\s+/g,'')

function guidance(p:Person,documents:boolean){
  if(p.restricted)return ['作業暫停，請先確認資格。']
  if(p.closed)return []
  const notes:string[]=[]
  if(p.tasks.includes('待確認聯絡方式'))notes.push('請先確認聯絡方式，再聯絡本人。')
  if(p.tasks.includes('已退件待補正'))notes.push('請本人依退件原因補正，重新送出後再核對。')
  else if(p.tasks.includes('待補護照資料'))notes.push('請本人補齊護照資料，送出後再核對。')
  if(p.review&&documents)notes.push('請用「核對護照」查看本人的最新送件。')
  if(p.ready&&documents)notes.push('請先查看機票資料，確認航段與乘客後再訂票。')
  if(p.recheck&&documents)notes.push('資料已變更，請核對異動資料，不要沿用舊檔。')
  return notes
}
// Registration and room decisions remain on the roster. The ticket desk
// receives an explanation, never a second way to approve those requests.
function ticketHold(p:Person) {
  if(p.row[2]!=='已核准')return p.row[2]
  if(p.tasks.includes('待審核異動')){
    if(p.row[4].includes('改自購待審'))return '改自購待審'
    return p.stay?.pending?'住宿異動待審':'購票方式異動待審'
  }
  if(p.recheck)return
  return p.tasks[0]
}

type Props={
  ticketDesk?:(close:()=>void,code?:string,focusCode?:string,onChange?:()=>void,intent?:number)=>ReactNode
  reloadRoster?:()=>void
  table:OfficeTable
  verify:(apply:()=>void,wait?:number)=>void
  original:(id:string,code:string)=>void
  documents:boolean
  resolve:(view:'tickets'|'missing'|'close',code:string)=>void
  download?:()=>void
  hide:()=>void
  openTable?:(view:'missing')=>void
  reviewRooms:()=>void
  track?:(record:FollowUp)=>ReactNode
  followUp?:(code:string,record:OfficeCase,actions:ReactNode,canRelease:boolean)=>ReactNode
  position?:AnnualPosition
  allocation?:(busy:(value:boolean)=>void)=>ReactNode
  finishAllocation?:()=>void
  inspectAlignment?:(signal:AbortSignal)=>Promise<AlignmentResult>
  globalAdmin:boolean
}
export function AnnualOffice({table,ticketDesk,reloadRoster,verify,original,resolve,documents,download,hide,reviewRooms,openTable,track,followUp,allocation,finishAllocation,position,globalAdmin,inspectAlignment}:Props) {
  const {edit,fees,initialTab,onTab}=useContext(AnnualWorkspace)
  const tr = useStaffCopy()

  const people=table.rows.map(row=>({...classify(table,row),row}))
  const names=new Map<string,number>()
  for(const p of people){
    const key=nameKey(p.row[1])
    if(key&&key!=='-'&&key!=='資料待確認')names.set(key,(names.get(key)??0)+1)
  }
  const sameName=(p:Person)=>(names.get(nameKey(p.row[1]))??0)>1
  const groups=groupLabels(Object.values(table.stays??{}))
  const [start]=useState<(Partial<NonNullable<AnnualPosition['place']>>&{external:boolean})|undefined>(()=>{
    const jump=position?.jump
    const saved=position?.place
    if (jump && jump.expires>Date.now()) {
      const matches=people.filter(p=>p.code===jump.code)
      const state=matches.length===1?matches[0].row[2]:undefined
      const scope=state==='已取消'||state==='已退回'?state:'全部'
      return {tab:'名單' as const,scope,code:jump.code,external:true}
    }
    if (saved && saved.expires>Date.now() && saved.tab===(initialTab??saved.tab)) return {...saved,external:false}
  })
  const [tab,setTab]=useState<Tab>(start?.tab??initialTab??'名單')
  const [page,go]=useState(start?.page??1)
  const [scope,filter]=useState(start?.scope??'全部')
  const [query,type]=useState(start?.query??'')
  const [term,search]=useState(start?.query??'')
  const [group,onlyGroup]=useState(start?.group??'')
  const [sort,order]=useState(start?.sort??'原順序')
  const [focus,select]=useState<string>()
  const [mode,panel]=useState<'preview'|'export'|'allocate'>()
  const [intent,refocus]=useState(0)
  const [focusCode,setFocusCode]=useState<string>()
  const dirtyDesk=useRef(false)
  function closeDesk(){
    setDesk(undefined)
    setFocusCode(undefined)
    if(dirtyDesk.current){dirtyDesk.current=false;reloadRoster?.()}
  }
  const [desk,setDesk]=useState<string>()
  const [assigning,setAssigning]=useState(false)
  const tools=useRef<HTMLDetailsElement>(null)
  const preview=mode==='preview'
  const person=people.find(p=>p.code===focus)
  const entry=person?.stay?.entryId
  const companions=entry?people.filter(p=>p.stay?.entryId===entry&&p!==person):[]
  const notes=person?guidance(person,documents):[]
  const rooms=tab==='住宿',tickets=tab==='訂票'
  // Check the same journal when an open order is reached via the roster.
  const journal=useTicketPurchases(tickets || !!(person?.booked&&!person.issued),table,verify)
  const purchase=tickets?journal:undefined
  const payment=person && journal?.paymentState(person.code)
  const canRelease=payment!=='unknown' && payment!=='outstanding'
  const list=people.filter(p=>rooms?!p.closed&&p.stay&&['已核准','取消待審'].includes(p.row[2]):tickets?
    (p.attention||!p.closed||p.chase)&&(p.row[4]!=='不適用'||p.chase||p.contact||!!p.record):true)
  const predicates:Record<string,(p:Person)=>boolean>={
    '全部':p=>!p.closed||p.attention||tickets&&p.chase,
    '已取消':p=>p.row[2]==='已取消','已退回':p=>p.row[2]==='已退回',
    '待核對':p=>p.review,'待購票':p=>p.ready,'訂票中':p=>p.booked&&!p.issued,
    '已購票':p=>p.issued,'異動追蹤':p=>p.chase,
    '調整待審':p=>!!p.stay?.pending,'取消待審':p=>p.row[2]==='取消待審',
    '待成組':p=>!!p.stay&&roomProgress(p.row[2],p.stay)==='待成組',
    '尚無配房紀錄':p=>!!p.stay&&roomProgress(p.row[2],p.stay)==='尚無配房紀錄','特殊需求':p=>!!table.needs?.[p.code]
  }
  const categories=['待聯絡','查原訂單','待同工核對','待追蹤異動','待補護照資料','待審核異動','待確認聯絡方式','已退件待補正','暫停或資格待確認']
  for (const task of categories) predicates[task]=p=>p.tasks.includes(task)
  const active=categories.filter(k=>scope===k||list.some(predicates[k]))
  const choices=rooms?['全部','調整待審','尚無配房紀錄','待成組','取消待審','特殊需求']:tickets?['全部','異動追蹤','待核對','待購票',...active.filter(k=>k!=='待同工核對'),'訂票中','已購票']:['全部',...active,'已取消','已退回','特殊需求']
  const limit=rooms?choices.length:tickets?4:Math.max(4,1+active.length)
  const extra=choices.slice(limit)
  const org=useAffiliation(Object.values(table.affiliations??{}).flat(),verify,()=>{go(1);search(query)})
  const sizes=new Map<string,number>()
  if(rooms)for(const p of list){
    const id=p.stay?.groupId
    if(id)sizes.set(id,(sizes.get(id)??0)+1)
  }
  const words=normalize(term).split(/\s+/)
  function matches(p:Person){
    if(!words[0])return true
    const fields=[p.code,p.row[1],nameKey(p.row[1]),affiliation(table.affiliations?.[p.code]),p.stay?.room,p.stay?.groupId,p.stay?.pending?.groupId,groups.get(p.stay?.groupId??''),groups.get(p.stay?.pending?.groupId??''),p.row[3],tr(p.row[3])].map(v=>normalize(v??''))
    return words.every(word=>fields.some(field=>field.includes(word)))
  }
  const results=term===query?list.filter(p=>predicates[scope](p)&&org.matches(table.affiliations?.[p.code])&&(!group||group===p.stay?.groupId)&&matches(p)):[]
  if(sort==='有效同房組別')results.sort((a,b)=>(a.stay?.groupId??'~').localeCompare(b.stay?.groupId??'~','en')||a.code.localeCompare(b.code))
  else if(sort==='家族／家園')results.sort((a,b)=>affiliation(table.affiliations?.[a.code]).localeCompare(affiliation(table.affiliations?.[b.code]),'zh-TW')||a.code.localeCompare(b.code))
  else if(sort!=='原順序')results.sort((a,b)=>a.row[sort==='姓名'?1:0].localeCompare(b.row[sort==='姓名'?1:0],'zh-TW'))
  const pending=results.filter(p=>p.stay?.pending)
  const caseCount=pending.length&&pending.every(p=>table.stayCases?.[p.code])?
    new Set(pending.map(p=>table.stayCases![p.code])).size:0
  const pages=Math.max(1,Math.ceil(results.length/20)), visible=Math.min(page,pages)
  // The list may have been reordered or the previous task completed.
  // Only focus a uniquely matching row. A fee link must never fall back to another person.
  const [restoring,setRestoring]=useState(!!start)
  const unique=(code?:string)=>code && people.filter(p=>p.code===code).length===1 ? results.findIndex(p=>p.code===code) : -1
  const anchor=restoring?unique(start?.code):-1
  const index=restoring && anchor<0 && !start?.external ? unique(start?.neighbor) : anchor
  const target=useRef<HTMLButtonElement>(null)
  const [unavailable,setUnavailable]=useState(!!start?.external && anchor<0)
  useLayoutEffect(()=>{
    if(!restoring)return
    if(position){position.jump=undefined;position.place=undefined}
    if(start?.external && initialTab!=='名單')onTab?.('名單')
    if(index>=0){
      const next=Math.floor(index/20)+1
      if(next!==visible){go(next);return}
      target.current?.focus()
    }
    setRestoring(false)
  },[position,restoring,index,visible,initialTab,onTab,start])
  function remember(p?:Person) {
    if(!position)return
    const i=p?results.indexOf(p):-1
    const neighbor=i<0?undefined:results[i+1]??results[i-1]
    position.place={tab,scope,sort,group,page:visible,code:p?.code,neighbor:neighbor?.code,
      expires:Math.min(Date.parse(table.until),Date.now()+300000)}
  }
  const anchorCode=results[(visible-1)*20]?.code
  useLayoutEffect(()=>{
    function save(){
      if(!position || Date.parse(table.until)<=Date.now())return
      position.place={tab,scope,sort,group,page:visible,query:term,code:anchorCode,
        expires:Math.min(Date.parse(table.until),Date.now()+300000)}
    }
    function hide(){if(document.hidden)save()}
    document.addEventListener('visibilitychange',hide,true)
    window.addEventListener('pagehide',save,true)
    return ()=>{
      document.removeEventListener('visibilitychange',hide,true)
      window.removeEventListener('pagehide',save,true)
    }
  },[position,tab,scope,sort,group,visible,term,anchorCode,table.until])
  function details(p:Person) {remember(p);select(p.code)}
  function choose(next:Tab,choice='全部') {
    verify(()=>{if(next!==tab&&dirtyDesk.current){dirtyDesk.current=false;reloadRoster?.()}setUnavailable(false);if(next!==tab){org.clear();setFocusCode(undefined)}setTab(next);onTab?.(next);filter(choice);go(1);select(undefined);search(query);onlyGroup('')})
  }
  function showGroup(id:string) {
    verify(()=>{org.clear();setTab('住宿');onTab?.('住宿');onlyGroup(id);filter('全部');type('');search('');go(1);select(undefined)})
  }
  function action(p:Person) {
    if(p.closed&&!p.chase)return
    if(rooms)return p.stay?.pending?(['審核','original'] as const):undefined
    if(p.restricted)return
    if(scope==='待審核異動'&&p.stay&&p.tasks.includes(scope))return ['處理異動','original'] as const
    if((scope==='已退件待補正'||scope==='待確認聯絡方式')&&p.stay&&p.tasks.includes(scope))return ['查看原單','original'] as const
    if(documents&&p.review&&(scope==='待同工核對'||scope==='待核對'))return ['核對','missing'] as const
    if(p.booked&&!p.issued)return [p.record?.kind==='order'?'查原訂單':'查看詳情','details'] as const
    if(p.trackable)return ['處理異動','details'] as const
    if(p.contact)return ['聯絡確認','details'] as const
    if(documents&&p.review)return ['核對','missing'] as const
    if(documents&&p.recheck)return ['核對異動資料','tickets'] as const
    if(p.tasks.includes('待審核異動')&&p.stay)return ['處理異動','original'] as const
    if(p.waiting||p.chase)return ['查看詳情','details'] as const
    if(documents&&p.ready)return ['查看機票資料','tickets'] as const
  }
  function startBooking(p:Person){
    select(undefined)
    if(ticketDesk){
      refocus(n=>n+1)
      setFocusCode(p.code)
      setTab('訂票')
      onTab?.('訂票')
    }
    else resolve('tickets',p.code)
  }
  function handle(p:Person){
    const task=action(p)
    if(task)verify(()=>{
      remember(p)
      if(task[1]==='details'){select(p.code);return}
      select(undefined)
      if(task[1]==='tickets'){startBooking(p);return}
      if(task[1]==='original'&&p.stay)original(p.stay.entryId,p.code)
      else if(task[1]!=='original')resolve(task[1],p.code)
    })
  }
  function open(next:typeof mode) {
    if(tools.current)tools.current.open=false
    verify(()=>{remember();panel(next)})
  }
  const close=()=>{
    select(undefined);panel(undefined)
    if(mode==='allocate') finishAllocation?.()
  }
  const withheld=person?.booked&&!person.issued&&person.record?.kind!=='order'
  const orderActions=person?.booked&&!person.issued&&!person.restricted&&person.record?.kind==='order'&&documents&&!needsOrderDecision(person.record)&&<>
    {person.row[4]==='已交辦'&&!person.chase&&<Button onPress={()=>verify(()=>startBooking(person))}>{tr(ticketDesk?'查看機票紀錄':'確認購票紀錄')}</Button>}
    {table.batchId&&canRelease&&<Button variant="ghost" onPress={()=>verify(()=>resolve('close',person.code))}>{tr(payment==='returned'?'查證原訂票作業已解除':'查證未購票')}</Button>}
  </>
  const searchLabel=tr('搜尋姓名、編號、購票方式、房號或組別')
  return <div className="annual-desk">
    <div className="annual-nav"><AnnualTabs tab={tab} choose={choose}
      fees={fees?()=>verify(()=>fees(table)):undefined} edit={edit?()=>verify(edit):undefined}/>
    <details ref={tools}><summary>{tr("更多")}</summary><div>
      {openTable&&<button onClick={()=>{remember();openTable('missing')}}>{tr("補件與例外")}</button>}
      {globalAdmin&&<button onClick={()=>open('preview')}>{tr("舊單對齊預覽")}</button>}
      {download&&<RosterExport open={()=>open('export')}/>}
      <button onClick={hide}>{tr("隱藏名單")}</button>
    </div></details></div>
    {desk!==undefined&&ticketDesk&&<Sheet title={tr('同工備註')} close={closeDesk}>
      {ticketDesk(closeDesk,desk,undefined,()=>{dirtyDesk.current=true})}
    </Sheet>}
    {tickets&&ticketDesk?<TicketRoster.Provider value={{payers:purchase?.payers,accounts:purchase?.panel,payerPanel:purchase?.payerPanel,extras:list.map(p=>({
      code:p.code,name:p.row[1],groups:table.affiliations?.[p.code],state:'blocked',mine:false,tasks:p.tasks,
      status:p.ticket,blockedReason:ticketHold(p),open:()=>verify(()=>details(p)),
    }))}}>
      {ticketDesk(()=>choose('名單'),undefined,focusCode,()=>{dirtyDesk.current=true},intent)}
    </TicketRoster.Provider>:<>
    {rooms&&<div className="annual-tools">
    {rooms&&<div className="toolbar-actions"><Button variant="secondary" onPress={()=>{remember();reviewRooms()}}>{tr("同房審核")}</Button>{allocation&&<Button onPress={()=>open('allocate')}>{tr("安排房間")}</Button>}</div>}
</div>}
    <div className="annual-query"><input type="search" aria-label={searchLabel} placeholder={tr('姓名、編號、房號... 可用空格組合')} autoComplete="off"
      value={query} onChange={e=>{const v=e.target.value;setUnavailable(false);type(v);verify(()=>{search(v);go(1)},250)}}/>
      {table.affiliations&&org.fields}
      {extra.length>0&&<select aria-label={tr("其他篩選")} value={extra.includes(scope)?scope:''} onChange={e=>choose(tab,e.target.value||'全部')}>
        <option value="">{tr("其他篩選")}</option>
        {extra.map(key=><option key={key} value={key}>{tr("{0} · {1} 人", tr(key), list.filter(predicates[key]).length)}</option>)}
      </select>}
      <select aria-label={tr("排序")} value={sort} onChange={e=>{const v=e.target.value;verify(()=>{order(v);go(1);search(query)})}}>
        {['原順序','姓名','編號','有效同房組別',...(table.affiliations?['家族／家園']:[])].map(key=><option key={key} value={key}>{tr(key)}</option>)}
      </select>
    </div>
    <div className="annual-shortcuts">{choices.slice(0,limit).map(k=><button key={k} aria-pressed={scope===k} onClick={()=>choose(tab,k)}>{tr(k)} <b>{list.filter(predicates[k]).length}</b></button>)}

    <details className="annual-guide"><summary>{tr(rooms?'配房說明':'人數說明')}</summary>
      {tr("各項為全場人數，同一人可有多項待辦。")}
      {rooms&&tr("同房意願含仍有效的取消待審者。未查詢當晚配房前，實配人數未知。房號僅列已正式配房的日期。請到「安排房間」逐晚確認資格及床位。")}
    </details>
    </div>
    {group&&<p className="annual-filter">{tr('有效同房組別')} {groups.get(group)} · {tr('整組 {0} 人，本次符合 {1} 人',sizes.get(group)??0,results.length)}
      <Button variant="ghost" onPress={()=>showGroup('')}>{tr('清除組別篩選')}</Button></p>}
    {(query||org.active)&&term===query&&<small className="annual-hint" role="status">{tr('符合 {0} 人',results.length)}</small>}
    {rooms&&caseCount>0&&<p>{tr("同房調整待審 {0} 件，涉及 {1} 人", caseCount, pending.length)}</p>}
    {unavailable&&<p role="alert">{tr('該筆狀態或權限已變更，請重新查詢。')}</p>}
    {purchase?.panel}
    <AnnualGrid className={table.affiliations?'with-org':''} headers={[
      tr('姓名／編號'),...(table.affiliations?[tr('家族／家園')]:[]),tr(rooms?'同房意願':'購票方式'),
      tr(rooms?'逐晚配房紀錄':'目前進度'),tr(rooms?'特殊需求':purchase?'票款':'住宿安排'),tr('下一步')
    ]}>
    {results.slice((visible-1)*20,visible*20).map(p=>{
      const {row,code,stay}=p
      const primary=action(p)
      const tasks=p.tasks.filter(task=>task!==p.ticket)
      const requested=stay?.pending
      const name=<button className="annual-name" ref={results[index]===p?target:undefined} aria-haspopup="dialog" onClick={()=>verify(()=>details(p))}>
          {row[1]}<small>{code} {minor(table.ages?.[code])}</small>
          {sameName(p)&&<small data-attention="true">{tr('同名 · 請核對編號')}</small>}
          {row[2]!=='已核准'&&<small data-attention="true">{tr(row[2])}</small>}
        </button>
      return <div className="annual-line" key={code}>
        {purchase?<div className="ticket-passenger">{purchase.checkbox(code)}{name}</div>:name}
        {table.affiliations&&<span data-label={tr('家族／家園')}>{affiliation(table.affiliations[code])||'—'}</span>}
        {rooms?<span data-label={tr('同房意願')}>
          {!stay?'—':<>
          {stay.groupId?<button className="annual-group" onClick={()=>showGroup(stay.groupId!)}>{groups.get(stay.groupId)}</button>:
            tr(stay.choice==='office'?'由辦公室安排':'待成組')}
          {stay.groupId&&<small>{tr('同房意願整組 {0} 人',sizes.get(stay.groupId)??0)}</small>}
          {stay.choice!=='office'&&<small>{tr(stayChoices[stay.choice])}</small>}
          {requested&&<small className="annual-pending">{tr('申請改為')} {tr(stayChoices[requested.choice])}{roomIntentLabel(requested,tr)} {requested.groupId&&<span>{groups.get(requested.groupId)}</span>}</small>}
          </>}
        </span>:<span data-label={tr('購票方式')}>
          {tr(row[3]==='請辦公室協助訂票'?'辦公室代訂':row[3]||'—')}
        </span>}
        {rooms?<span data-label={tr('逐晚配房紀錄')} data-attention={!!requested||row[2]==='取消待審'}>
          {stay?tr(roomProgress(row[2],stay)):'—'}{stay?.room&&<small className="annual-room">{stay.room}</small>}
        </span>:<span data-label={tr('目前進度')}>
          <span className="annual-chip" data-attention={p.tasks.includes(p.ticket)}>{tr(p.ticket)}</span>
          {tasks.map(task=><span key={task} className="annual-chip" data-attention="true">{tr(task)}</span>)}
          {(p.record?.outcome==='paid'||p.record?.outcome==='issued')&&<small>{tr(caseLabels[p.record.outcome])}</small>}
          {table.flightRequests?.[code]&&<small>{tr("申請改為{0}", tr(table.flightRequests[code]))}</small>}
        </span>}
        <span className={rooms&&!table.needs?.[code]?'empty-need':undefined} data-label={tr(rooms?'特殊需求':purchase?'票款':'住宿安排')}>
          {rooms?(table.needs?.[code]?tr("有需求"):'—'):purchase?null:stay?stay.room||tr(roomProgress(row[2],stay)):'—' }
          {purchase?.summary(code)}
          {!rooms&&stay?.pending&&<small>{tr("同房調整待審")}</small>}
        </span>
        {primary?<button className={primary[0]==='查看詳情'?'annual-action annual-view':'annual-action'} onClick={()=>handle(p)}>{tr(primary[0])}</button>:
          <button className="annual-action annual-view" onClick={()=>verify(()=>details(p))}>{tr('查看詳情')}</button>}
      </div>
    })}
    </AnnualGrid>
    {!results.length&&<p role="status">{term!==query?tr("搜尋中…"):tr("目前沒有符合的人員。")}{tab!=='名單'&&<button onClick={()=>verify(()=>{org.clear();type('');search('');onlyGroup('');filter('全部');setTab('名單');onTab?.('名單');setUnavailable(false);go(1)})}>{tr("查全場名單")}</button>}</p>}
    {results.length>5&&purchase?.continueBelow}
    <PaginationBar page={visible} totalPages={pages} countLabel={results.length+' ' + tr("人")} labels={{previous:tr("上一頁"),next:tr("下一頁")}} onPageChange={n=>verify(()=>go(n))}/>
    </>}
    {person&&<Sheet title={person.row[1]} code={person.code} close={close}>
      <section className="annual-identity">
        <strong>{tr(person.row[2])}</strong>
        {sameName(person)&&<p>{tr('名冊有同名者，請核對完整編號再辦理。')}</p>}
        {entry&&<p>{tr('原單')} {entry.slice(0,8).toUpperCase()} · {person.code}</p>}
        {companions.length>0&&<details>
          <summary>{tr('同單其他成員')} · {companions.length}</summary>
          <p>{tr('同單不代表同房。正式房號請逐晚核對。')}</p>
          {companions.map(p=><p key={p.code}>{p.row[1]} · {p.code} · {tr(p.row[2])}</p>)}
        </details>}
      </section>
      {notes.map(note=><p key={note} className="annual-hint">{tr(note)}</p>)}
      {person.tasks.length>0&&<p>{tr("待辦 · {0}", person.tasks.map(task=>tr(task)).join('、'))}</p>}
      <dl><div><dt>{tr("機票安排")}</dt><dd>{tr(person.row[3])}{person.row[3]!==person.ticket&&' · '+tr(person.ticket)}</dd></div>
        {person.row[4]&&person.row[4]!=='不適用'&&person.row[4]!==person.ticket&&<div><dt>{tr('機票／護照狀態')}</dt><dd>{tr(person.row[4])}</dd></div>}
        {table.flightRequests?.[person.code]&&<div><dt>{tr("申請變更")}</dt><dd>{tr(table.flightRequests[person.code])}</dd></div>}
        {person.stay&&<>
          <div><dt>{tr('同房意願')}</dt><dd>{tr(stayChoices[person.stay.choice])}</dd></div>
          {person.stay.groupId&&<div><dt>{tr('有效同房組別')}</dt><dd>
            <button className="annual-group" onClick={()=>showGroup(person.stay!.groupId!)}>{groups.get(person.stay.groupId)}</button>
          </dd></div>}
          {person.stay.pending&&<div><dt>{tr("同房調整待審")}</dt><dd>{tr(stayChoices[person.stay.pending.choice])}{roomIntentLabel(person.stay.pending,tr)} {person.stay.pending.groupId&&groups.get(person.stay.pending.groupId)}</dd></div>}
          <div><dt>{tr('逐晚配房紀錄')}</dt><dd>{person.stay.room||tr('尚無配房紀錄')}</dd></div>
        </>}
        {table.needs?.[person.code]&&<div><dt>{tr("特殊需求")}</dt><dd>{table.needs[person.code]}</dd></div>}
        {table.emergencyContacts?.[person.code] && <><div><dt>{tr("緊急聯絡人")}</dt><dd>{table.emergencyContacts[person.code].name}</dd></div>
          <div><dt>{tr("緊急聯絡電話")}</dt><dd>{table.emergencyContacts[person.code].phone}</dd></div></>}
        {[5,6,7,8,9,10,11].map(i=><div key={i}><dt>{tr(table.headers[i])}</dt><dd>{person.row[i]||'—'}</dd></div>)}
      </dl>
      {ticketDesk&&<Button onPress={()=>verify(()=>{select(undefined);setDesk(person.code)})}>{tr('同工備註')}</Button>}
      {purchase?.payment(person.code,close)}
      {person.booked&&!person.issued&&<>
        {payment==='unknown'&&<p role="status">{tr('票款尚未核對，請先查帳再解除訂票。')}
          {journal?.error&&<Button isDisabled={!!journal.delay} onPress={journal.retry}>{tr('重新查詢票款')}</Button>}</p>}
        {payment==='outstanding'&&<p>{tr('已登記扣款，請核對原訂單及購票狀態。款項未退清前請勿解除訂票。')}</p>}
        {payment==='returned'&&<p>{tr('已登記過扣款，平台已全退。仍須查證原訂單已解除且沒有有效機票。')}</p>}
      </>}
      {(person.chase&&(person.changed||person.booked))&&<p role="alert">{tr("交付後資料有異動，請停用舊檔。")}</p>}
      {person.review&&!documents&&<p>{tr('請其他有權同工核對')}</p>}
      {person.contact&&!person.record&&<p>{tr('請聯絡本人確認購票方式，未確認前請勿代訂。')}</p>}
      {withheld&&<p>{tr('這筆訂票目前僅供查看，請其他有權同工核實原訂單。')}</p>}
      {person.booked&&!person.issued&&person.chase&&<p>{tr('請查證原訂單。若已付款或已購票，請聯絡平台處理變更，不可重複下單。')}</p>}
      {!person.restricted&&person.record&&(person.contact||person.booked&&!person.issued)&&followUp?followUp(person.code,person.record,orderActions,canRelease):orderActions}
      {person.follow&&person.trackable&&track?.(person.follow)}
      <footer>{person.stay&&<Button variant="secondary" onPress={()=>verify(()=>original(person.stay!.entryId,person.code))}>{tr("查看原單")}</Button>}
        {documents&&person.review&&!person.restricted&&<Button onPress={()=>verify(()=>resolve('missing',person.code))}>{tr('核對護照')}</Button>}
        {documents&&person.recheck&&<Button onPress={()=>verify(()=>startBooking(person))}>{tr('核對異動資料')}</Button>}
        {documents&&person.ready&&<Button onPress={()=>verify(()=>startBooking(person))}>{tr('查看機票資料')}</Button>}</footer>
    </Sheet>}
    {preview&&<Sheet title={tr("舊單對齊預覽")} close={close}>
      <AlignmentPreview table={table} inspect={inspectAlignment}/>
    </Sheet>}
    {mode==='export'&&download&&<Sheet title={tr("匯出全場")} close={close}><p>{tr("完整 Excel 包含全場 {0} 人及可訂票者的護照資料，不套用目前篩選。", people.length)}</p><Button onPress={()=>{close();download()}}>{tr("確認下載完整 Excel")}</Button></Sheet>}
    {mode==='allocate'&&<Sheet title={tr("安排房間")} close={close} busy={assigning}>{allocation?.(setAssigning)}</Sheet>}
  </div>
}

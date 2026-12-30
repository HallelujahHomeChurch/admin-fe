import { useContext, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { AnnualWorkspace } from '../annual-context'
import type { OfficeTable } from '../office-rows'
import { registrationFailureStatus } from '../registration-receipts'
import { useOfficeCooldown } from '../useOfficeCooldown'
import { stillReadable } from '../useOfficeAccess'
import { clearFeeDraft } from './entry'
import { FeeForm, type Editor } from './FeeForm'
import { voidPreview, ticketPosting, actions, active, ledger, readScopes, sameAccess, type Command, type Scope, type View } from './ledger'
import { OfficeLedger, postEntry } from './posting'
import { money, statuses } from './statement'
import { bookable, ticketHistory } from './ticketHistory'
import { TicketReceipts } from './TicketReceipts'
import './ticket-costs.css'

type Account = { scope:Scope; view:View }
type Verify = (apply:()=>void)=>void

// The roster owner already monitors the live assignment and unmounts the
// workspace on expiry or loss of visibility. No extra passport proof or poll.
export function useTicketPurchases(tickets:boolean, table:OfficeTable, verify:Verify) {
  const access=useContext(OfficeLedger)
  const {billingEvent:event,fees}=useContext(AnnualWorkspace)
  const tr=useStaffCopy()
  const {waiting,stop}=useOfficeCooldown()
  const delay=waiting('fees')
  const enabled=!!(tickets && access && fees && event?.authorityId && table.view==='roster' &&
    event.eventId===table.eventId && stillReadable(event,table,{authorityId:event.authorityId,assignmentId:event.assignmentId}))
  const [account,show]=useState<Account>()
  const [selection,select]=useState<string[]>([])
  const [receipt,detail]=useState<string>()
  const [editor,edit]=useState<Editor>()
  const [busy,working]=useState(false)
  const [error,fail]=useState('')
  const [notice,tell]=useState('')
  const [revision,refresh]=useState(0)
  const owner=useRef<AbortController|null>(null)
  const recorded=useRef<Command|undefined>(undefined)
  const capture=useRef<(()=>void)|null>(null)
  const retry=()=>refresh(n=>n+1)
  const current=useEffectEvent(()=>waiting('fees'))
  const limited=useEffectEvent((e:unknown)=>stop('fees',e))
  const unified=event&&'ticketDeskEnabled' in event&&event.ticketDeskEnabled===true
  const api=access?.api, client=access?.client, memory=access?.memory
  useLayoutEffect(()=>{
    show(undefined); detail(undefined); fail(''); tell(''); edit(undefined); working(false); select([])
    if (!enabled || !event || !api || !client || !memory) return
    if(current()) { fail('請稍後重新查詢票款。'); return }
    const controller=new AbortController()
    owner.current=controller
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])
    const query=async()=>{
      const scopes=await readScopes(api,signal,true)
      const scope=scopes.find(s=>sameAccess(event,s))
      if (!scope) throw Error()
      const view=await ledger(client,scope,signal,undefined,api)
      if (!signal.aborted && !document.hidden && active(table.until)) {
        const draft=memory.draft
        if(draft&&unified&&ticketPosting(draft.input.action)){
          clearFeeDraft(memory)
          tell('票務作業已調整，未恢復舊票款表單。')
        }else if (draft && (!sameAccess(draft.source,scope) || draft.version!==view.version || draft.expires<=Date.now())) {
          clearFeeDraft(memory)
          tell('原帳或權限已變更，未恢復上次輸入。')
        }
        show({scope,view})
      }
    }
    query().catch(e=>{
      if(controller.signal.aborted)return
      limited(e)
      fail('無法核對票款，請重新查詢。')
    }).finally(()=>{if(owner.current===controller) owner.current=null})
    return ()=>{
      controller.abort()
      owner.current?.abort()
      owner.current=null
      // Leave a suspended financial editor for the existing identity-keyed
      // recovery path. Ordinary tab changes never auto-open an old editor.
      if(!document.hidden && !memory.draft && !memory.interrupted) memory.location=undefined
    }
  },[enabled,event,api,client,memory,table,revision,unified])

  const view=account?.view
  const history=useMemo(()=>ticketHistory(view?.entries??[]),[view])
  const aliases=useMemo(()=>new Map(table.rows.map(row=>[row[0],row[1]])),[table])
  const candidates=useMemo(()=>new Set(view?.rows.filter(bookable).map(r=>r.code)),[view])
  if(!enabled || !event || !access || !fees || !memory) return
  const person=(code:string)=>code==='office'?tr('辦公室'):aliases.has(code)?aliases.get(code)+' · '+code:code
  const draft=memory.draft
  const canEdit=view?.status==='draft' && !memory.interrupted && !busy && !draft && !delay
  const toggle=(code:string)=>{
    if (!canEdit || !candidates.has(code)) return
    select(old=>old.includes(code)?old.filter(v=>v!==code):old.length>=100?old:[...old,code])
  }
  const open=(next:Editor,dismiss?:()=>void)=>{
    if((unified&&ticketPosting(next.action)) || !canEdit || !account || next.passengers?.some(code=>!candidates.has(code)))return
    verify(()=>{
      if(!active(account.view.expiresAt) || !active(table.until) || memory.interrupted || memory.draft) return
      const {eventId,eventVersion,authorityId,assignmentId}=account.scope
      memory.location={eventId,eventVersion,authorityId,assignmentId,office:true,endsAt:event.endsAt}
      dismiss?.();tell('');detail(undefined);edit(next)
    })
  }
  const close=()=>{edit(undefined);memory.location=undefined}
  const post=async(command:Command)=>{
    if((unified&&ticketPosting(command.action)) || !account || !canEdit || owner.current || document.hidden || !active(table.until) ||
      !sameAccess(event,account.scope) || !['buy','change','return','void','payer'].includes(command.action))return
    const controller=new AbortController()
    owner.current=controller
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])
    working(true); tell('')
    try {
      const next=await postEntry(access.client,memory,account.scope,account.view,command,signal,access.api)
      if(signal.aborted || document.hidden)return
      recorded.current=command
      show({...account,view:next})
      if(command.action!=='payer' || selection.some(code=>!next.rows.some(r=>r.code===code&&bookable(r))))select([])
      close()
      tell(tr(actions[command.action])+' · '+(command.ref??command.code??command.original)+' · '+tr('已記錄'))
    } catch(e) {
      if(controller.signal.aborted || document.hidden)return
      const status=registrationFailureStatus(e)
      if(status===422 && e instanceof Error && 'code' in e && e.code==='invalid_settlement')throw Error(e.message)
      stop('fees',e)
      close();show(undefined);select([])
      fail(memory.interrupted?'未能確認登記結果，請重查原帳，勿重複登記。':
        status===409?'名單或帳目已變更，請重新查詢後核對。':'無法核對票款，請重新查詢。')
    } finally {
      if(owner.current===controller){owner.current=null;working(false)}
    }
  }
  const openLedger=()=>verify(()=>fees(table))
  const prompt=memory.interrupted&&!busy
  const register=()=>open({action:'buy',passengers:selection})
  const continueBelow=!unified && selection.length>0 && canEdit && <div className="ticket-continue">
    <Button variant="primary" onPress={register}>{tr('登記已選 {0} 人的票款',String(selection.length))}</Button>
  </div>
  const panel=<section className="ticket-costs sentry-block" data-sentry-block="" aria-label={tr('實際票款')}>
    {notice&&<p role="status">{tr(notice)}</p>}
    {error&&<p role="alert">{tr(error)}</p>}
    {!!delay&&<p role="status">{tr('查詢次數較多，請{0} 秒後再試。',String(delay))}</p>}
    {prompt?<Button onPress={openLedger}>{tr('核對上次操作')}</Button>:
      error?<Button isDisabled={!!delay} onPress={retry}>{tr('重新查詢票款')}</Button>:
      !view?<p role="status">{tr('正在核對票款…')}</p>:
      draft?<div className="ticket-tools"><Button onPress={openLedger}>{tr('繼續填寫上次費用')}</Button>
        <Button variant="ghost" onPress={()=>{clearFeeDraft(memory); retry()}}>{tr('放棄暫存')}</Button></div>:
      <>
        <div className="ticket-tools">
          {view.status==='draft'?<>
            {!unified&&<><b>{tr('已選')} {selection.length} {tr('人')}</b>
            <Button variant="primary" isDisabled={!selection.length||!canEdit} onPress={register}>{tr('登記購票')}</Button></>}
            {!unified&&<Button variant="secondary" isDisabled={!canEdit} onPress={()=>open({action:'payer'})}>{tr('新增代墊人')}</Button>}
          </>:<Button onPress={openLedger}>{tr(statuses[view.status])} · {tr('前往費用')}</Button>}
          <Button variant="secondary" isDisabled={busy} onPress={()=>verify(()=>detail(''))}>{tr('歷次票款')} · {history.receipts.length}</Button>
          <Button variant="ghost" isDisabled={busy||!!delay||!!selection.length} onPress={retry}>{tr('更新票款')}</Button>
        </div>
        {selection.length>0&&<div className="ticket-chosen">{selection.map(c=>
          <button key={c} type="button" disabled={busy} onClick={()=>toggle(c)} aria-label={tr('移除')+' '+c}>{person(c)} ×</button>)}
          <Button size="sm" variant="ghost" isDisabled={busy} onPress={()=>select([])}>{tr('清除選取')}</Button></div>}
        {receipt!==undefined&&<TicketReceipts allowTicketPosting={!unified} history={history} view={view} person={person} focus={receipt}
          close={()=>detail(undefined)} edit={canEdit?open:undefined}/>}
      </>}
    {editor&&view&&!(unified&&ticketPosting(editor.action))&&<FeeForm previewVoid={account&&voidPreview(access.client,account.scope,view.version,access.api)} key={editor.action} {...{view,editor,busy,memory,person,capture,post,close}} named={!!aliases.size}
      onUsePayer={unified?undefined:payer=>open({action:'buy',payer,passengers:selection.length?selection:undefined})}/>}
  </section>
  function checkbox(code:string) {
    if(unified || !canEdit || !candidates.has(code))return null
    return <input type="checkbox" aria-label={tr('選取乘客')+' '+code} checked={selection.includes(code)}
      disabled={selection.length>=100&&!selection.includes(code)} onChange={()=>toggle(code)}/>
  }
  function summary(code:string) {
    if(!view)return null
    const total=history.totals.get(code)
    if(!total)return candidates.has(code)?<small>{tr('尚未登記票款')}</small>:null
    const paid=[...total.paid].filter(([,amount])=>amount>0)
    return <button type="button" className="ticket-amount" aria-label={tr('查詢票款')+' '+code}
      onClick={()=>verify(()=>detail(code))}>{!total.paid.size?tr('已沖銷'):!total.amount?tr('已全退'):
      <>{tr('實扣淨額')} {money(total.amount)}<br/>{tr('付款人')} · {paid.map(([payer,value])=>
        person(payer)+(paid.length>1?' '+money(value):'')).join('、')}</>}</button>
  }
  function payment(code:string,dismiss:()=>void) {
    if (!view) return null
    const total=history.totals.get(code)
    if (total) return <Button variant="secondary" onPress={()=>verify(()=>{dismiss();detail(code)})}>
      {tr('歷次票款')} · {tr('實扣淨額')} {money(total.amount)}
    </Button>
    if(!unified && canEdit && candidates.has(code)) return <Button variant="secondary"
      onPress={()=>open({action:'buy',passengers:[code]},dismiss)}>{tr('登記購票')}</Button>
    return null
  }
  const paymentState=(code:string)=>{
    if(!view || memory.interrupted || !view.rows.some(r=>r.code===code))return 'unknown'
    const total=history.totals.get(code)
    if(total?.amount)return 'outstanding'
    return total?.paid.size?'returned':'clear'
  }
  function payerPanel(pick:(code:string)=>void) {
    if(!view||!memory||!canEdit&&!editor)return panel
    return <>
      <Button variant="secondary" isDisabled={!canEdit} onPress={()=>open({action:'payer'})}>{tr('查詢或新增代墊人')}</Button>
      {editor?.action==='payer'&&<FeeForm {...{view,editor,busy,memory,person,capture,close}} named={!!aliases.size}
        onUsePayer={code=>{close();pick(code)}}
        post={async command=>{await post(command);if(command.code&&recorded.current===command)pick(command.code)}}/>}
    </>
  }
  const payers=new Map(view?.rows.filter(r=>r.mode!=='pending'&&r.mode!=='payer'&&aliases.has(r.code)).map(r=>[r.code,aliases.get(r.code)!]))
  const advances=view?.rows.filter(r=>r.mode==='payer').map(r=>r.code)??[]
  return {payers,advances,payerPanel,showPayer:canEdit||editor?.action==='payer',panel,continueBelow,checkbox,summary,payment,paymentState,error,retry,delay}
}

import { useFeeDraft,type Capture } from './draft'
import type { FeeInput, FeeMemory } from './entry'
import { useEffect, useEffectEvent, useMemo, useState, type FormEvent } from 'react'
import { Button, Drawer, Radio } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { actions, cashPosting, duplicateReference, entryLabel, legs, ticketPosting, type Action, type Command, type Line, type PreviewVoid, type VoidBalances, type View } from './ledger'
import { method, money, originals, reasons, today, unassessed } from './statement'
import { bookable } from './ticketHistory'
import { checkAgainst, nextCode, readReceipts, validSelection } from './transactions'
import { TicketFields } from './TicketFields'
import { PayerLookup } from './PayerLookup'

export type Editor = {action:Action; code?:string; original?:string; passengers?:string[]; segments?:Line[]; order?:string; payer?:string}
type FormProps = {
  previewVoid?:PreviewVoid
  view:View; busy:boolean; editor:Editor; memory:FeeMemory; capture:Capture; tickets?:()=>void; restored?:FeeInput; named:boolean; person:(code:string)=>string
  post:(command:Command)=>Promise<void>; close:()=>void; onUsePayer?:(code:string)=>void
}
const numeric='[0-9]{1,8}'
function FeeBalance({name,label,amount}:{name?:string;label:string;amount:number}) {
  return <div className="fee-balance">
    {name&&<strong>{name}</strong>}
    <div><span>{label}</span><strong className={amount<0?'fee-return':amount>0?'fee-warning':''}>NT$ {money(Math.abs(amount))}</strong></div>
  </div>
}

function VoidImpact({view,balances,person,selected}:{view:View;selected?:string;balances:VoidBalances;person:FormProps['person']}) {
  const tr=useStaffCopy()
  if(!balances)return <p role="status">{tr('沖銷後仍有待核對項目，暫時無法計算餘額。')}</p>
  const changed=view.rows.filter(row=>view.blockers.length||row.balance!==balances[row.code])
  if(!changed.length)return <p role="status">{tr('沖銷後餘額不變。')}</p>
  return <div className="fee-impact" aria-live="polite">{changed.map(({code})=>{
    const amount=balances[code]
    return <FeeBalance key={code} name={changed.length===1&&selected===code?undefined:person(code)} amount={amount}
      label={tr(amount>0?'沖銷後應收':amount<0?'沖銷後應退':'沖銷後已結清')}/>
  })}</div>
}

export function FeeForm({view,previewVoid,editor,person,busy,post,close,memory,restored,named,capture,tickets,onUsePayer}:FormProps) {
  const tr=useStaffCopy()
  const {action}=editor
  const [original,choose]=useState(editor.original??'')
  const fields=original===(restored?.original??'') ? restored?.fields : undefined
  const [confirmed,confirm]=useState(false)
  const [entered,setAmount]=useState(fields ? fields.amount??'' : undefined)
  const [error,fail]=useState('')
  const [code,pick]=useState(editor.code??'')
  const [externalCode,setExternalCode]=useState(fields?.code??'')
  const {form,save}=useFeeDraft(capture,memory,view,action,code,original)
  const ticket=ticketPosting(action), cash=cashPosting(action)
  const originalRequired=['change','return','withdraw','void'].includes(action)
  const options=originalRequired?originals(view.entries,action).filter(item=>action!=='withdraw'||!code||item.code===code):[]
  const source=options.find(item=>item.ref===original)
  // A partially refunded deposit has a smaller available amount than the original receipt.
  const deposits=action==='withdraw'?new Map(view.entries.filter(e=>e.action==='deposit').map(e=>[e.ref,e.amount])):undefined
  const receipt=(item:Command)=>[item.date,item.method&&tr(method[item.method]),'NT$ '+money(deposits?.get(item.ref)??item.amount!)].filter(Boolean).join(' · ')
  const labels=options.map(o=>ticket ? [o.ref,tr(actions[o.action]),o.order,o.date,money(o.amount!)].filter(Boolean).join(' · ') :
    [o.code&&person(o.code),action==='void'&&tr(actions[o.action]),o.order,receipt(o)].filter(Boolean).join(' · '))
  const counts=new Map<string,number>()
  const occurrence=labels.map(label=>{
    const n=(counts.get(label)??0)+1
    counts.set(label,n)
    return n
  })
  const reversal=action==='void'
  const [impact,setImpact]=useState<{balances:VoidBalances}|'error'>()
  const loadPreview=useEffectEvent(async(ref:string,signal:AbortSignal)=>{
    if(!previewVoid)throw Error()
    return previewVoid(ref,AbortSignal.any([signal,AbortSignal.timeout(15000)]))
  })
  const target=reversal?source?.ref:undefined
  useEffect(()=>{
    if(!target)return
    const owner=new AbortController()
    loadPreview(target,owner.signal).then(balances=>{
      if(!owner.signal.aborted)setImpact({balances})
    }).catch(()=>{if(!owner.signal.aborted)setImpact('error')})
    return ()=>owner.abort()
  },[target])
  const refund=action==='refund'||action==='withdraw'
  const row=view.rows.find(r=>r.code===(action==='withdraw'?source?.code:code))
  const balance=cash&&row&&!view.blockers.length ? Math.max(0,refund?-row.balance:row.balance) : 0
  // A refund against a specific deposit cannot exceed what remains on that receipt.
  const remaining=action==='withdraw'?Math.min(balance,source?.amount??0):balance
  const amount=entered??(remaining?String(remaining):'')
  const submitLabel=action==='deposit'?'確認預收':action==='withdraw'?'確認退回':reversal?'確認沖銷':
    cash?(refund?'確認退款':'確認收款'):['close','reopen'].includes(action)?actions[action]:'確認登記'
  const receipts=useMemo(()=>ticket || action==='void'?readReceipts(view):[],[view,ticket,action])
  const eligible:Line[]=action==='buy'?view.rows.filter(bookable).map(r=>({code:r.code,leg:r.excludedLegs==='out'?'back':r.excludedLegs==='back'?'out':'both',amount:0})):source?.lines??[]
  const passengers=editor.passengers??(code?[code]:[])
  const seed:Line[]=action==='buy'?
    editor.segments?.map(({code,leg})=>({code,leg,amount:0}))??passengers.map(code=>({code,leg:eligible.find(l=>l.code===code)?.leg??'both',amount:0})):
    eligible.filter(l=>l.code===code).map(l=>({...l,amount:0}))
  const initial=restored?.parts??seed
  const carried=new Set(seed.map(l=>l.code))
  const mismatch=editor.segments && (!seed.length || !!editor.passengers &&
    (carried.size!==passengers.length || passengers.some(code=>!carried.has(code)) || new Set(passengers).size!==passengers.length))
  const invalid=ticket && (!validSelection(initial,eligible,action==='buy') ||
    !restored && (!!code && !seed.length || editor.passengers?.length===0 || !!mismatch))
  const needsConfirmation=['close','reopen','void'].includes(action)
  const locked=busy || !receipts || invalid || (originalRequired&&!source) ||
    (reversal&&(!impact||impact==='error')) || (action==='withdraw'&&!remaining)
  const reference=ticket&&<label>{tr('交易碼')}<input required name="ref" defaultValue={fields?.ref??nextCode(view.entries,'T')}
    pattern="T-[0-9]{4,8}" placeholder="T-0001"/></label>
  const date=(cash||ticket)&&<label>{tr('交易日（台灣）')}<input required name="date" type="date" defaultValue={fields?.date??today()} max={today()} min={source?.date}/></label>
  const amountField=<label>{tr('本筆金額（元）')}<input required pattern={numeric} name="amount" inputMode="numeric" value={amount}
    onChange={e=>{if(/^\d{0,8}$/.test(e.target.value))setAmount(e.target.value)}}/></label>
  const payment=ticket&&<>
    <div className="fee-pair">{reference}{date}</div>
    <small>{tr(action==='buy'?'每筆實際扣款只登記一次。多人共用一筆扣款時，請在同一筆分攤。':'建議交易碼可修改，每筆實際收付使用不同交易碼。')}</small>
    {amountField}
  </>
  const bulk=action==='fee'&&!view.memberOnly?unassessed(view):[]
  const included=new Set(bulk.map(row=>row.code))
  const skipped=code==='all'?view.rows.filter(row=>!included.has(row.code)):[]
  const submit=async (event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault()
    if (locked || !receipts || needsConfirmation&&!confirmed) return
    fail('')
    const data=new FormData(event.currentTarget)
    const get=(key:string)=>String(data.get(key)??'').trim()
    const cmd:Command={action}
    if (cash || ticket) {
      cmd.ref=cash?nextCode(view.entries,'T'):get('ref')
      if (ticket && view.entries.some(e=>e.ref===cmd.ref)) {
        const input=event.currentTarget.querySelector<HTMLInputElement>('input[name=ref]')
        input?.focus()
        return fail(duplicateReference)
      }
      cmd.amount=Number(get('amount'))
      cmd.date=get('date')
      if (!cmd.amount || cmd.amount>99999999 || (source?.date && cmd.date<source.date) || cmd.date>today())
        return fail('請核對交易日與新台幣整元金額。')
    }
    if (originalRequired) cmd.original=original
    if (cash) {
      cmd.method=get('method') as Command['method']
      cmd.code=action==='withdraw'?source?.code:code
      if (action!=='deposit' && cmd.amount!>remaining) return fail('金額不可超過本次可收退的餘額。')
    }
    if (ticket) {
      if (action==='buy') cmd.order=get('order')
      if (action!=='return') {
        cmd.payer=get('payer')
        if (cmd.payer!=='office' && !view.rows.some(r=>r.code===cmd.payer && r.mode!=='pending'))
          return fail('請核對本場付款人。')
      }
      const parts=data.getAll('part'), segments=data.getAll('leg')
      cmd.lines=data.getAll('passenger').map((p,i)=>({code:String(p),leg:String(segments[i]) as Line['leg'],amount:Number(parts[i])}))
      if (!validSelection(cmd.lines,eligible,action==='buy')) return fail('請重新核對乘客資格及航段。')
      if (!cmd.lines.length || cmd.lines.some(l=>!l.amount) || cmd.lines.reduce((a,l)=>a+l.amount,0)!==cmd.amount)
        return fail('請選取乘客並核對分攤金額，合計須等於本筆交易。')
      if (action==='return' && cmd.lines.some(l=>l.amount>(source?.lines?.find(c=>c.code===l.code&&c.leg===l.leg)?.amount??0)))
        return fail('各乘客與航段的退款不可超過原扣款餘額。')
      if (checkAgainst(receipts,action,cmd.order??'',original,cmd.lines).length && !get('separate'))
        return fail('已有相關交易，請先核對原始憑證。')
    }
    if (action==='fee') {
      if (!(code==='all'?bulk.length:row&&row.mode!=='payer'&&row.mode!=='pending') ||
          !/^\d{1,8}$/.test(get('fee')) || !/^\d{1,8}$/.test(get('other'))) return fail('請核對適用對象及金額，免收請填 0。')
      cmd.code=code; cmd.amount=Number(get('fee')); cmd.other=Number(get('other'))
    }
    if (action==='payer') {
      cmd.code=get('code')
      if (!/^P-[0-9]{4,8}$/.test(cmd.code) || view.rows.some(r=>r.code===cmd.code) ||
          !data.has('checkedNames') || !data.has('checkedCodes'))
        return fail('請先核對本場報名名單與既有外部代號。')
    }
    if (action==='void'){
      const reason=get('reason')
      if(reason!=='mistake'&&reason!=='duplicate')return
      cmd.reason=reason
    }
    if (action==='reopen') cmd.reason='correction'
    if (['reopen','close'].includes(action)) cmd.confirmed=true
    try {await post(cmd)} catch(reason) {fail(reason instanceof Error?reason.message:'請重新核對資料。')}
  }
  return <Drawer isOpen fullScreenOnMobile placement="right" title={tr(entryLabel(action))} closeLabel={tr('關閉')}
    isDismissable={!busy} onOpenChange={open=>{if(!busy&&!open)close()}}>
    <form ref={form} className={'fee-form sentry-block'+(cash||reversal?' fee-transaction':'')} data-sentry-block="" autoComplete="off" onSubmit={submit}
      onChangeCapture={()=>{if(error) fail('')}} onClickCapture={e=>{
        if(error && e.target instanceof Element && e.target.closest('button[type="button"]')) fail('')
      }}>
      <fieldset disabled={busy}>
        {!receipts&&<p role="alert">{tr('無法核對票款明細，請查原帳。')}</p>}
        {invalid&&<p role="alert">{tr('帶入的乘客或航段無法完整核對，請關閉後重新選擇。')}</p>}
        {restored&&<p role="status">{tr('已重新確認權限，恢復未送出的輸入。請核對代號、金額與收退方式。')}</p>}
        {ticket&&<p>{tr('請用代號登記已核實的交易。勿將姓名、卡號或平台原始編號寫入帳本。')}</p>}
        {action==='payer'&&<PayerLookup key={String(named)} rows={view.rows} named={named} person={person}
          onSelectPayer={busy?undefined:onUsePayer} create={{code:externalCode,setCode:setExternalCode,busy}}/>}
        {action==='fee'&&<>
          {editor.code!=='all'&&<label>{tr('適用對象')}<select required value={code} onChange={e=>pick(e.target.value)}>
            <option value="">{tr('請選擇')}</option>
            {!!bulk.length&&<option value="all">{tr('全部尚未核費的成行者')} · {bulk.length}</option>}
            {view.rows.filter(r=>r.mode!=='payer' && r.mode!=='pending').map(r=><option key={r.code} value={r.code}>{person(r.code)}</option>)}
          </select></label>}
          {code==='all'&&<div className="fee-targets">
            <p>{tr('套用至全場尚未設定團費的成行者，包含篩選外的人員。')}</p>
            <details><summary>{tr('本次設定 {0} 人',bulk.length)}</summary><p>{bulk.map(r=>person(r.code)).join('、')}</p></details>
            {!!skipped.length&&<details><summary>{tr('略過 {0} 人',skipped.length)}</summary><p>{skipped.map(r=>person(r.code)).join('、')}</p></details>}
          </div>}
          {code==='all'&&<p>{tr('團費不含機票，代訂票款與已繳款會自動計算。')}</p>}
          <div key={code} className={code==='all'?undefined:'fee-pair'}>
            <label>{tr('團費')}<input name="fee" required inputMode="numeric" pattern={numeric} defaultValue={(code===restored?.code?fields?.fee:undefined) ?? row?.fee ?? ''}/></label>
            {code==='all'&&!Number(fields?.other)?<input type="hidden" name="other" value="0"/>:<label>{tr('其他費')}<input name="other" required inputMode="numeric" pattern={numeric} defaultValue={(code===restored?.code?fields?.other:undefined) ?? row?.other ?? 0}/></label>}
          </div>
          <small>{tr('每人新台幣整元，免收請填 0。')}</small>
        </>}
        {originalRequired&&<>
          <label>{tr('原交易')}<select required disabled={!!editor.original} value={original} onChange={e=>{choose(e.target.value);setImpact(undefined);setAmount(undefined);fail('');confirm(false)}}>
            <option value="">{tr('請選擇')}</option>
            {options.map((o,i)=><option value={o.ref} key={o.ref}>
              {counts.get(labels[i])!>1&&occurrence[i]+'. '}
              {!ticket&&o===source?(o.code?person(o.code):[tr(actions[o.action]),o.order].filter(Boolean).join(' · ')):labels[i]}
            </option>)}
          </select></label>
          {(!options.length || !!original&&!source)&&<p>{tr('沒有可處理的原交易，請確認是否已退清、沖銷或仍被引用。')}</p>}
          {source&&!ticket&&<p>{reversal&&tr(actions[source.action])+' · '}{receipt(source)}</p>}
          {source?.payer&&<p>{tr('原付款人')} · {source.payer==='office'?tr('辦公室'):person(source.payer)}</p>}
          {reversal&&source&&<>
            {source.lines?.length&&<div className="fee-overlap">
              <strong>{tr('整筆沖銷，包含以下所有乘客。')}</strong>
              {source.lines.map(line=><p key={line.code+line.leg}>{person(line.code)} · {tr(legs[line.leg])} · {money(line.amount)}</p>)}
            </div>}
            {impact==='error'?<p role="alert">{tr('無法核對沖銷結果，請關閉並重新查詢。')}</p>:
              impact?<VoidImpact selected={source.code} balances={impact.balances} view={view} person={person}/>:<p role="status">{tr('正在試算沖銷結果…')}</p>}
          </>}
        </>}
        <fieldset key={original}>
        {action==='void'&&<label>{tr('沖銷原因')}<select required name="reason" onChange={()=>confirm(false)}><option value="">{tr('請選擇')}</option>
          <option value="mistake">{tr(reasons.mistake)}</option><option value="duplicate">{tr(reasons.duplicate)}</option></select></label>}
        {action==='deposit'&&<label>{tr('團費歸屬人')}<select required value={code} onChange={e=>{pick(e.target.value);setAmount(undefined)}}>
          <option value="">{tr('請選擇')}</option>
          {view.rows.filter(r=>r.mode!=='payer'&&r.mode!=='pending').map(r=><option key={r.code} value={r.code}>{person(r.code)}</option>)}
        </select></label>}
        {cash&&<>
          {row&&!view.blockers.length&&remaining>0&&<FeeBalance amount={refund?-remaining:remaining}
            name={action==='collect'||action==='refund'?person(row.code):undefined}
            label={tr(action==='withdraw'?'本筆可退金額':refund?'應退金額':'應收金額')}/>}
          {amountField}
          <fieldset className="fee-method" key={code}>
            <legend>{tr(refund?'退款方式':'收款方式')}</legend>
            <label><Radio required name="method" value="cash"/>{tr(method.cash)}</label>
            <label><Radio required name="method" value="transfer"/>{tr(method.transfer)}</label>
          </fieldset>
          {date}
        </>}
        {ticket&&receipts&&!invalid&&(!originalRequired||source)&&
          <TicketFields {...{action,view,person,named,source,initial,eligible,receipts,restored}} initialPayer={editor.payer} amount={Number(amount)} fill={setAmount}
            order={fields?.order??editor.order??nextCode(view.entries,'O')}>{payment}</TicketFields>}
        {needsConfirmation&&<label className="fee-confirm"><input required type="checkbox" disabled={reversal&&locked} checked={confirmed} onChange={e=>confirm(e.target.checked)}/>
          {tr(action==='close'?'全員差額已結清，確認結案。':
            action==='reopen'?'重新開帳後可更正帳目，既有收退紀錄會保留。':
            '我已確認這筆交易需要沖銷')}</label>}
        {reversal&&<small>{tr('只更正帳務，不會實際退款。')}</small>}
        </fieldset>
      </fieldset>
      {(action!=='payer'||error)&&<footer>
        {error&&<p role="alert">{tr(error)}</p>}
        {ticket&&tickets&&!invalid&&receipts&&<><small>{tr('限查資料，訂票或帳目變更後需重新填寫。')}</small>
          <Button type="button" variant="secondary" isDisabled={busy}
          onPress={()=>{save();tickets()}}>{tr('暫存並回機票（5 分鐘）')}</Button></>}
        {action!=='payer'&&<Button type="submit" variant={action==='void'||action==='reopen'?'danger':'primary'} isDisabled={locked||needsConfirmation&&!confirmed}>
          {tr(busy?'登記中…':submitLabel)}</Button>}
      </footer>}
    </form>
  </Drawer>
}

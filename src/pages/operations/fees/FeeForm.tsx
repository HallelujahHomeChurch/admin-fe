import { useFeeDraft,type Capture } from './draft'
import type { FeeInput, FeeMemory } from './entry'
import { useMemo, useState, type FormEvent } from 'react'
import { Button, Drawer } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { actions, legs, totalKeys, totalsLabels, type Action, type Command, type Line, type Totals, type View } from './ledger'
import { method, money, originals, reasons, today, unassessed } from './statement'
import { bookable } from './ticketHistory'
import { checkAgainst, nextCode, readReceipts, validSelection } from './transactions'
import { TicketFields } from './TicketFields'
import { PayerLookup } from './PayerLookup'

export type Editor = {action:Action; code?:string; original?:string; passengers?:string[]; segments?:Line[]; order?:string; payer?:string}
type FormProps = {
  view:View; busy:boolean; editor:Editor; memory:FeeMemory; capture:Capture; tickets?:()=>void; restored?:FeeInput; named:boolean; person:(code:string)=>string
  post:(command:Command)=>Promise<void>; close:()=>void; onUsePayer?:(code:string)=>void
}
const isTicket=(action:Action)=>['buy','change','return'].includes(action)
const isCash=(action:Action)=>['withdraw','collect','refund','deposit'].includes(action)
const numeric='[0-9]{1,8}'

function ControlTotals({view,values}:{view:View;values?:Record<string,string>}) {
  const tr=useStaffCopy()
  const [input,fill]=useState<Partial<Record<keyof Totals,string>>>(values??{})
  return <fieldset className="fee-controls">
    <legend>{tr('依原始憑證逐項輸入')}</legend>
    <p>{tr('請獨立核對人數、筆數與金額。無此項目仍須輸入 0。')}</p>
    {totalKeys.map(k=><label key={k} className="fee-line"><span>{tr(totalsLabels[k])}</span>
      <input name={k} defaultValue={values?.[k]} required inputMode="numeric" pattern="[0-9]{1,12}" aria-label={tr(totalsLabels[k])}
        onChange={e=>fill({...input,[k]:e.target.value})}/>
      {!!input[k]&&<small className={Number(input[k])===view.totals[k]?'':'fee-warning'}>
        {tr(Number(input[k])===view.totals[k]?'相符':'不符')}</small>}
    </label>)}
  </fieldset>
}

export function FeeForm({view,editor,person,busy,post,close,memory,restored,named,capture,tickets,onUsePayer}:FormProps) {
  const tr=useStaffCopy()
  const {action}=editor
  const [original,choose]=useState(editor.original??'')
  const fields=original===(restored?.original??'') ? restored?.fields : undefined
  const [amount,setAmount]=useState(fields?.amount??'')
  const [error,fail]=useState('')
  const [code,pick]=useState(editor.code??'')
  const [externalCode,setExternalCode]=useState(fields?.code??'')
  const {form,save}=useFeeDraft(capture,memory,view,action,code,original)
  const ticket=isTicket(action), cash=isCash(action)
  const originalRequired=['change','return','withdraw','void'].includes(action)
  const options=originalRequired?originals(view.entries,action).filter(item=>action!=='withdraw'||!code||item.code===code):[]
  const source=options.find(item=>item.ref===original)
  const row=view.rows.find(r=>r.code===code)
  const receipts=useMemo(()=>ticket || action==='void'?readReceipts(view):[],[view,ticket,action])
  const eligible:Line[]=action==='buy'?view.rows.filter(bookable).map(r=>({code:r.code,leg:'both',amount:0})):source?.lines??[]
  const passengers=editor.passengers??(code?[code]:[])
  const seed:Line[]=action==='buy'?
    editor.segments?.map(({code,leg})=>({code,leg,amount:0}))??passengers.map(code=>({code,leg:'both',amount:0})):
    eligible.filter(l=>l.code===code).map(l=>({...l,amount:0}))
  const initial=restored?.parts??seed
  const carried=new Set(seed.map(l=>l.code))
  const mismatch=editor.segments && (!seed.length || !!editor.passengers &&
    (carried.size!==passengers.length || passengers.some(code=>!carried.has(code)) || new Set(passengers).size!==passengers.length))
  const invalid=ticket && (!validSelection(initial,eligible,action==='buy') ||
    !restored && (!!code && !seed.length || editor.passengers?.length===0 || !!mismatch))
  const locked=busy || !receipts || invalid || (originalRequired&&!source)
  const payment=(ticket||cash)&&<>
    <div className="fee-pair">
      <label>{tr('交易碼')}<input required name="ref" defaultValue={fields?.ref??nextCode(view.entries,'T')} pattern="T-[0-9]{4,8}" placeholder="T-0001"/></label>
      <label>{tr('交易日（台灣）')}<input required name="date" type="date" defaultValue={fields?.date??today()} max={today()} min={source?.date}/></label>
    </div>
    <small>{tr(action==='buy'?'每筆實際扣款只登記一次。多人共用一筆扣款時，請在同一筆分攤。':'建議交易碼可修改，每筆實際收付使用不同交易碼。')}</small>
    <label>{tr('本筆金額（元）')}<input required pattern={numeric} name="amount" inputMode="numeric" value={amount}
      onChange={e=>{if(/^\d{0,8}$/.test(e.target.value))setAmount(e.target.value)}}/></label>
  </>
  const bulk=unassessed(view)
  const submit=async (event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault()
    if (locked || !receipts) return
    fail('')
    const data=new FormData(event.currentTarget)
    const get=(key:string)=>String(data.get(key)??'').trim()
    const cmd:Command={action}
    if (cash || ticket) {
      cmd.ref=get('ref')
      if (view.entries.some(e=>e.ref===cmd.ref)) return fail('交易碼已使用，請核對原始憑證，勿重複登記。')
      cmd.amount=Number(get('amount'))
      cmd.date=get('date')
      if (!cmd.amount || cmd.amount>99999999 || (source?.date && cmd.date<source.date) || cmd.date>today())
        return fail('請核對交易日與新台幣整元金額。')
    }
    if (originalRequired) cmd.original=original
    if (cash) {
      cmd.method=get('method') as Command['method']
      cmd.code=action==='withdraw'?source?.code:code
      if ((action==='collect'||action==='refund') && cmd.amount!>Math.abs(row?.balance??0) ||
        action==='withdraw' && cmd.amount!>source!.amount!) return fail('金額不可超過本次可收退的餘額。')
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
    if (action==='fee') {cmd.code=code; cmd.amount=Number(get('fee')); cmd.other=Number(get('other'))}
    if (action==='payer') {
      cmd.code=get('code')
      if (!/^P-[0-9]{4,8}$/.test(cmd.code) || view.rows.some(r=>r.code===cmd.code) ||
          !data.has('checkedNames') || !data.has('checkedCodes'))
        return fail('請先核對本場報名名單與既有外部代號。')
    }
    if (action==='void') cmd.reason=get('reason') as Command['reason']
    if (action==='notify') cmd.code=code
    if (action==='reopen') cmd.reason='correction'
    if (['publish','notify','reopen','close'].includes(action)) cmd.confirmed=true
    if (action==='publish') {
      if (totalKeys.some(k=>!get(k) || Number(get(k))!==view.totals[k])) return fail('數量或金額不符，請核對原始憑證。')
      cmd.totals=Object.fromEntries(totalKeys.map(k=>[k,Number(get(k))])) as Totals
    }
    try {await post(cmd)} catch(reason) {fail(reason instanceof Error?reason.message:'請重新核對資料。')}
  }
  return <Drawer isOpen fullScreenOnMobile placement="right" title={tr(actions[action])} closeLabel={tr('關閉')}
    isDismissable={!busy} onOpenChange={open=>{if(!busy&&!open)close()}}>
    <form ref={form} className="fee-form sentry-block" data-sentry-block="" autoComplete="off" onSubmit={submit}
      onChangeCapture={()=>{if(error) fail('')}} onClickCapture={e=>{
        if(error && e.target instanceof Element && e.target.closest('button[type="button"]')) fail('')
      }}>
      <fieldset disabled={busy}>
        {!receipts&&<p role="alert">{tr('無法核對票款明細，請查原帳。')}</p>}
        {invalid&&<p role="alert">{tr('帶入的乘客或航段無法完整核對，請關閉後重新選擇。')}</p>}
        {restored&&<p role="status">{tr('已重新確認權限，恢復未送出的輸入。請核對代號、金額與收退方式。')}</p>}
        {(ticket||cash)&&<p>{tr('請用代號登記已核實的交易。勿將姓名、卡號或平台原始編號寫入帳本。')}</p>}
        {action==='payer'&&<PayerLookup key={String(named)} rows={view.rows} named={named} person={person}
          onSelectPayer={busy?undefined:onUsePayer} create={{code:externalCode,setCode:setExternalCode,busy}}/>}
        {action==='fee'&&<>
          <label>{tr('適用對象')}<select required value={code} onChange={e=>pick(e.target.value)}>
            <option value="">{tr('請選擇')}</option>
            {!!bulk.length&&<option value="all">{tr('全部尚未核費的成行者')} · {bulk.length}</option>}
            {view.rows.filter(r=>r.mode!=='payer' && r.mode!=='pending').map(r=><option key={r.code} value={r.code}>{person(r.code)}</option>)}
          </select></label>
          <div key={code} className="fee-pair">
            <label>{tr('團費')}<input name="fee" required inputMode="numeric" pattern={numeric} defaultValue={code===restored?.code&&fields?.fee || row?.fee || (row?.fee===0?0:'')}/></label>
            <label>{tr('其他費')}<input name="other" required inputMode="numeric" pattern={numeric} defaultValue={code===restored?.code&&fields?.other || row?.other || 0}/></label>
          </div>
          <small>{tr('每人新台幣整元，免收請填 0。批次設定會略過已核費者。')}</small>
        </>}
        {originalRequired&&<>
          <label>{tr('原交易')}<select required disabled={!!editor.original} value={original} onChange={e=>{choose(e.target.value);setAmount('');fail('')}}>
            <option value="">{tr('請選擇')}</option>
            {options.map(o=><option value={o.ref} key={o.ref}>{[o.ref,tr(actions[o.action]),o.order,o.code&&person(o.code),o.date,money(o.amount!)].filter(Boolean).join(' · ')}</option>)}
          </select></label>
          {(!options.length || !!original&&!source)&&<p>{tr('沒有可處理的原交易，請確認是否已退清、沖銷或仍被引用。')}</p>}
          {source?.payer&&<p>{tr('原付款人')} · {source.payer==='office'?tr('辦公室'):person(source.payer)}</p>}
          {action==='withdraw'&&source&&<Button type="button" variant="secondary" onPress={()=>setAmount(String(source.amount))}>{tr('帶入可退餘額')} {money(source.amount!)}</Button>}
          {action==='void'&&source&&<div className="fee-overlap">
            <strong>{tr('沖銷會更正整筆交易，包含所有人員。')} {money(source.amount!)} {tr('元')}</strong>
            {source.lines?.map(line=><p key={line.code+line.leg}>{person(line.code)} · {tr(legs[line.leg])} · {money(line.amount)}</p>)}
          </div>}
        </>}
        <fieldset key={original}>
        {action==='void'&&<label>{tr('沖銷原因')}<select required name="reason"><option value="">{tr('請選擇')}</option>
          <option value="mistake">{tr(reasons.mistake)}</option><option value="duplicate">{tr(reasons.duplicate)}</option></select></label>}
        {action==='deposit'&&<label>{tr('團費歸屬人')}<select required value={code} onChange={e=>pick(e.target.value)}>
          <option value="">{tr('請選擇')}</option>
          {view.rows.filter(r=>r.mode!=='payer'&&r.mode!=='pending').map(r=><option key={r.code} value={r.code}>{person(r.code)}</option>)}
        </select></label>}
        {action==='collect'||action==='refund'||action==='notify'?<strong>{person(code)} · {tr('尚待結清')} {money(Math.abs(row?.balance??0))}</strong>:null}
        {(action==='collect'||action==='refund')&&row&&<Button size="sm" variant="secondary"
          onPress={()=>setAmount(String(Math.abs(row.balance)))}>{tr('帶入全部未結金額')}</Button>}
        {cash&&payment}
        {ticket&&receipts&&!invalid&&(!originalRequired||source)&&
          <TicketFields {...{action,view,person,named,source,initial,eligible,receipts,restored}} initialPayer={editor.payer} amount={Number(amount)} fill={setAmount}
            order={fields?.order??editor.order??nextCode(view.entries,'O')}>{payment}</TicketFields>}
        {cash&&<label>{tr('收退方式')}<select required name="method">
          <option value="">{tr('請選擇')}</option><option value="cash">{tr(method.cash)}</option><option value="transfer">{tr(method.transfer)}</option>
        </select></label>}
        {action==='publish'&&<ControlTotals view={view} values={fields}/>}
        {['publish','close','reopen','notify','void'].includes(action)&&<label className="fee-confirm"><input required type="checkbox"/>
          {tr(action==='publish'&&view.mail?.enabled===true?'已核對每人差額，確認發布站內通知。系統會自動排程寄送 Email 給符合資格的本人，無法寄送者請另行人工通知。':
            action==='publish'?'已核對每人差額，確認發布站內通知。本場若已啟用 Email，系統也會自動通知符合資格的本人。其他人請另行人工通知。':
            action==='close'?'已逐一核對通知與收退款，確認結案。':
            action==='reopen'?'已確認須更正帳目。重新發布前暫停本人查閱，保留歷版收退，發布後須重新確認通知。':
            action==='notify'?'已向本筆對象核實通知內容。此操作不會送出訊息。':
            '確認沖銷選定的錯帳。這項更正不會執行實際退款。')}</label>}
        </fieldset>
      </fieldset>
      {(action!=='payer'||error)&&<footer>
        {error&&<p role="alert">{tr(error)}</p>}
        {ticket&&tickets&&!invalid&&receipts&&<><small>{tr('限查資料，訂票或帳目變更後需重新填寫。')}</small>
          <Button type="button" variant="secondary" isDisabled={busy}
          onPress={()=>{save();tickets()}}>{tr('暫存並回機票（5 分鐘）')}</Button></>}
        {action!=='payer'&&<Button type="submit" variant={action==='void'||action==='reopen'?'danger':'primary'} isDisabled={locked}>
          {tr(busy?'登記中…':['publish','close','reopen','notify','void'].includes(action)?actions[action]:'確認登記')}</Button>}
      </footer>}
    </form>
  </Drawer>
}

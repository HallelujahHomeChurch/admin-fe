import { useFeeDraft,type Capture } from './draft'
import type { FeeInput, FeeMemory } from './entry'
import { useState, type FormEvent } from 'react'
import { Button, Drawer } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { actions, bookingLabels, legs, totalKeys, totalsLabels, type Action, type Command, type Line, type Totals, type View } from './ledger'
import { method, money, originals, reasons, today, unassessed } from './statement'

export type Editor = {action:Action; code?:string; original?:string}
type FormProps = {
  view:View; busy:boolean; editor:Editor; memory:FeeMemory; capture:Capture; tickets?:()=>void; restored?:FeeInput; named:boolean; person:(code:string)=>string
  post:(command:Command)=>Promise<void>; close:()=>void
}
const keys = Object.keys(legs) as Line['leg'][]
const isTicket=(action:Action)=>['buy','change','return'].includes(action)
const isCash=(action:Action)=>['withdraw','collect','refund','deposit'].includes(action)
const numeric='[0-9]{1,8}'

function TripLines({view,person,source,amount,action,restored,named}:Pick<FormProps,'view'|'person'|'restored'|'named'> & {
  source?:Command; amount:number; action:Action
}) {
  const tr=useStaffCopy()
  const [segment,choose]=useState<Line['leg']>('both')
  const [query,search]=useState('')
  const [hadNames,remember]=useState(named)
  if (hadNames!==named) {remember(named); search('')}
  const [selected,select]=useState<Line[]>(restored?.parts??[])
  const choices=action==='buy'?view.rows.filter(row=>
    row.mode==='office' && row.booking!=='none' || row.mode==='cancelled' ||
    row.mode==='independent' && row.booking==='issued'
  ).map(row=>({code:row.code,leg:segment,amount:0})):source?.lines??[]
  const available=choices.filter(line=>person(line.code).toLowerCase().includes(query.trim().toLowerCase()))
  function toggle(line:Line) {
    if (selected.some(l=>l.code===line.code && l.leg===line.leg))
      select(selected.filter(l=>l.code!==line.code || l.leg!==line.leg))
    else select([...selected,{...line,amount:0}])
  }
  function split() {
    select(selected.map((l,i)=>({...l,amount:Math.floor(amount/selected.length)+(i<amount%selected.length?1:0)})))
  }
  const sum=selected.reduce((a,l)=>a+l.amount,0)
  return <fieldset className="fee-lines">
    <legend>{tr('乘客與航段')}</legend>
    {action==='buy'&&<>
      <select aria-label={tr('航段')} value={segment} onChange={e=>choose(e.target.value as Line['leg'])}>
        {keys.map(k=><option key={k} value={k}>{tr(legs[k])}</option>)}
      </select>
      <small>{tr('全程含單程特例。分開購買時，依原單分別登記去程、回程。核實出票請回訂票頁。')}</small>
      {view.rows.some(r=>r.mode==='cancelled'||r.mode==='independent'&&r.booking==='issued')&&
        <small>{tr('已取消或出票後改自訂者仍要登記原代訂票及平台實退，未退金額列入個人費用。')}</small>}
    </>}
    {choices.length>5&&<input type="search" aria-label={tr('找乘客')} placeholder={tr('搜尋乘客代號或姓名')} value={query} onChange={e=>search(e.target.value)}/>}
    <div className="fee-picks">
      {available.map(line=>{
        const same=selected.filter(l=>l.code===line.code)
        const checked=same.some(l=>l.leg===line.leg)
        const row=view.rows.find(r=>r.code===line.code)
        return <button type="button" key={line.code+line.leg} aria-pressed={checked}
          disabled={!checked&&(selected.length>=100 || same.some(l=>l.leg==='both'||line.leg==='both'))}
          onClick={()=>toggle(line)}>{checked?'✓ ':''}{person(line.code)} · {tr(legs[line.leg])}
          {action==='buy'&&row&&<small>{tr(row.mode==='cancelled'?'已取消':row.mode==='independent'?'出票後改自訂':bookingLabels[row.booking])}</small>}
        </button>
      })}
      {!available.length&&<p>{tr(action==='buy'?'沒有符合的乘客。代訂者請先完成交辦。':'請選擇原交易及要處理的乘客。')}</p>}
    </div>
    {selected.length>0&&<>
      <div className="fee-line">
        <strong>{tr('本筆實際分攤')}</strong>
        {action!=='return'&&<Button size="sm" isDisabled={amount<selected.length} onPress={split}>{tr('平分本筆')}</Button>}
      </div>
      {selected.map((l,i)=>{
        const limit=choices.find(c=>c.code===l.code&&c.leg===l.leg)?.amount
        return <div className="fee-line" key={l.code+l.leg}>
          <label htmlFor={'part-'+i}>{person(l.code)} · {tr(legs[l.leg])}
            {action==='return'&&<small>{tr('可退上限')} {money(limit??0)}</small>}
          </label>
          <input type="hidden" name="passenger" value={l.code}/>
          <input type="hidden" name="leg" value={l.leg}/>
          <input required pattern={numeric} inputMode="numeric" name="part" id={'part-'+i} value={l.amount||''}
            onChange={e=>{if (/^\d{0,8}$/.test(e.target.value))select(selected.map((x,j)=>j===i?{...l,amount:Number(e.target.value)}:x))}}/>
          <button type="button" className="fee-link" aria-label={tr('移除')+' '+person(l.code)+' '+tr(legs[l.leg])} onClick={()=>toggle(l)}>×</button>
        </div>
      })}
      <p className={amount!==sum?'fee-warning':''}>{tr('明細合計')} {money(sum)} · {tr('尚差')} {money(amount-sum)}</p>
    </>}
  </fieldset>
}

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

export function FeeForm({view,editor,person,busy,post,close,memory,restored,named,capture,tickets}:FormProps) {
  const tr=useStaffCopy()
  const {action}=editor
  const fields=restored?.fields
  const [original,choose]=useState(editor.original??'')
  const [amount,setAmount]=useState(fields?.amount??'')
  const [error,fail]=useState('')
  const [code,pick]=useState(editor.code??'')
  const {form,save}=useFeeDraft(capture,memory,view,action,code,original)
  const ticket=isTicket(action), cash=isCash(action)
  const originalRequired=['change','return','withdraw','void'].includes(action)
  const options=originalRequired?originals(view.entries,action):[]
  const source=options.find(item=>item.ref===original)
  const row=view.rows.find(r=>r.code===code)
  const locked=busy || (originalRequired&&!source)
  const bulk=unassessed(view)
  const submit=async (event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault()
    if (locked) return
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
      if (action!=='return') cmd.payer=get('payer')
      const parts=data.getAll('part'), segments=data.getAll('leg')
      cmd.lines=data.getAll('passenger').map((p,i)=>({code:String(p),leg:String(segments[i]) as Line['leg'],amount:Number(parts[i])}))
      if (!cmd.lines.length || cmd.lines.some(l=>!l.amount) || cmd.lines.reduce((a,l)=>a+l.amount,0)!==cmd.amount)
        return fail('請選取乘客並核對分攤金額，合計須等於本筆交易。')
      if (action==='return' && cmd.lines.some(l=>l.amount>(source?.lines?.find(c=>c.code===l.code&&c.leg===l.leg)?.amount??0)))
        return fail('各乘客與航段的退款不可超過原扣款餘額。')
    }
    if (action==='fee') {cmd.code=code; cmd.amount=Number(get('fee')); cmd.other=Number(get('other'))}
    if (action==='payer') cmd.code=get('code')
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
    <form ref={form} className="fee-form sentry-block" data-sentry-block="" autoComplete="off" onSubmit={submit}>
      <fieldset disabled={busy}>
        {restored&&<p role="status">{tr('已重新確認權限，恢復未送出的輸入。請核對代號、金額與收退方式。')}</p>}
        {(ticket||cash||action==='payer')&&<p>{tr('只記錄已核實的事實。使用同工編號，勿輸入姓名、卡號或平台原始編號。')}</p>}
        {action==='payer'&&<label>{tr('代墊人代號')}<input name="code" defaultValue={fields?.code} required placeholder="P-0001" pattern="P-[0-9]{4,8}"/></label>}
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
          <label>{tr('原交易')}<select required value={original} onChange={e=>{choose(e.target.value);setAmount('')}}>
            <option value="">{tr('請選擇')}</option>
            {options.map(o=><option value={o.ref} key={o.ref}>{[o.ref,tr(actions[o.action]),o.order,o.code&&person(o.code),o.date,money(o.amount!)].filter(Boolean).join(' · ')}</option>)}
          </select></label>
          {!options.length&&<p>{tr('沒有可處理的原交易，請確認是否已退清、沖銷或仍被引用。')}</p>}
          {source?.payer&&<p>{tr('原付款人')} · {source.payer==='office'?tr('辦公室'):person(source.payer)}</p>}
          {action==='withdraw'&&source&&<p>{tr('可退上限')} {money(source.amount!)}</p>}
        </>}
        {action==='void'&&<label>{tr('沖銷原因')}<select required name="reason"><option value="">{tr('請選擇')}</option>
          <option value="mistake">{tr(reasons.mistake)}</option><option value="duplicate">{tr(reasons.duplicate)}</option></select></label>}
        {action==='buy'&&<label>{tr('訂單碼')}<input required name="order" defaultValue={fields?.order} pattern="O-[0-9]{4,8}" placeholder="O-0001"/></label>}
        {action==='deposit'&&<label>{tr('團費歸屬人')}<select required value={code} onChange={e=>pick(e.target.value)}>
          <option value="">{tr('請選擇')}</option>
          {view.rows.filter(r=>r.mode!=='payer'&&r.mode!=='pending').map(r=><option key={r.code} value={r.code}>{person(r.code)}</option>)}
        </select></label>}
        {action==='collect'||action==='refund'||action==='notify'?<strong>{person(code)} · {tr('尚待結清')} {money(Math.abs(row?.balance??0))}</strong>:null}
        {(action==='collect'||action==='refund')&&row&&<Button size="sm" variant="secondary"
          onPress={()=>setAmount(String(Math.abs(row.balance)))}>{tr('帶入全部未結金額')}</Button>}
        {ticket&&action!=='return'&&<label>{tr('付款人')}<select required name="payer" defaultValue={fields?.payer}>
          <option value="">{tr('請選擇')}</option><option value="office">{tr('辦公室')}</option>
          {view.rows.filter(r=>r.mode!=='pending').map(r=><option key={r.code} value={r.code}>{person(r.code)}</option>)}
        </select></label>}
        {(ticket||cash)&&<>
          <div className="fee-pair">
            <label>{tr('交易碼')}<input required name="ref" defaultValue={fields?.ref} pattern="T-[0-9]{4,8}" placeholder="T-0001"/></label>
            <label>{tr('交易日（台灣）')}<input required name="date" type="date" defaultValue={fields?.date??today()} max={today()} min={source?.date}/></label>
          </div>
          <label>{tr('本筆金額（元）')}<input required pattern={numeric} name="amount" inputMode="numeric" value={amount}
            onChange={e=>{if(/^\d{0,8}$/.test(e.target.value))setAmount(e.target.value)}}/></label>
        </>}
        {cash&&<label>{tr('收退方式')}<select required name="method">
          <option value="">{tr('請選擇')}</option><option value="cash">{tr(method.cash)}</option><option value="transfer">{tr(method.transfer)}</option>
        </select></label>}
        {ticket&&<TripLines key={original} restored={original===(restored?.original??'')?restored:undefined} {...{view,person,source,action,named}} amount={Number(amount)}/>}
        {action==='publish'&&<ControlTotals view={view} values={fields}/>}
        {['publish','close','reopen','notify','void'].includes(action)&&<label className="fee-confirm"><input required type="checkbox"/>
          {tr(action==='publish'?'已核對每人差額，確認發布站內通知。無本人收件權者另行人工通知。':
            action==='close'?'已逐一核對通知與收退款，確認結案。':
            action==='reopen'?'已確認須更正帳目。重新發布前暫停本人查閱，保留歷版收退，發布後須重新確認通知。':
            action==='notify'?'已向本筆對象核實通知內容。此操作不會送出訊息。':
            '確認沖銷選定的錯帳。這項更正不會執行實際退款。')}</label>}
      </fieldset>
      <footer>
        {error&&<p role="alert">{tr(error)}</p>}
        {ticket&&tickets&&<><small>{tr('限查資料，訂票或帳目變更後需重新填寫。')}</small>
          <Button type="button" variant="secondary" isDisabled={busy}
          onPress={()=>{save();tickets()}}>{tr('暫存並回訂票（5 分鐘）')}</Button></>}
        <Button type="submit" variant={action==='void'||action==='reopen'?'danger':'primary'} isDisabled={locked}>
          {tr(busy?'登記中…':['publish','close','reopen','notify','void'].includes(action)?actions[action]:'確認登記')}</Button>
      </footer>
    </form>
  </Drawer>
}

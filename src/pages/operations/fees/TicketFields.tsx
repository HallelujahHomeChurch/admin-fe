import { useState, type ReactNode } from 'react'
import { SearchInput, Button } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../../preferences/staff-copy'
import type { FeeInput } from './entry'
import { bookingLabels, legs, type Action, type Command, type Line, type View } from './ledger'
import { money } from './statement'
import { allowsLeg, checkAgainst, overlaps, splitLines, type Receipts } from './transactions'
import { PayerLookup } from './PayerLookup'

const keys=Object.keys(legs) as Line['leg'][]
type Props={
  action:Action; view:View; person:(code:string)=>string; named:boolean; amount:number; fill:(value:string)=>void
  source?:Command; order:string; initial:Line[]; eligible:Line[]; receipts:Receipts; restored?:FeeInput; children:ReactNode; initialPayer?:string
}

export function TicketFields({action,view,person,named,amount,fill,source,initial,eligible,receipts,restored,children,...props}:Props) {
  const tr=useStaffCopy()
  const buy=action==='buy', refund=action==='return'
  const [segment,choose]=useState<Line['leg']>(()=>initial.length&&initial.every(l=>l.leg===initial[0].leg)?initial[0].leg:'both')
  const [query,search]=useState('')
  const [hadNames,remember]=useState(named)
  if (hadNames!==named) {remember(named); search('')}
  const [order,setOrder]=useState(props.order)
  const [payer,pay]=useState(restored?.fields.payer??props.initialPayer??'')
  const [confirmed,confirm]=useState(false)
  const [manual,adjust]=useState(!!restored)
  const [lines,select]=useState(initial)
  const codes=[...new Set(lines.map(l=>l.code))]
  const oneEach=codes.length===lines.length
  const sameLeg=lines.every(l=>l.leg===lines[0].leg)
  const automatic=!manual && buy && oneEach && sameLeg
  const selected=automatic ? splitLines(lines,amount) : lines
  const sum=selected.reduce((a,l)=>a+l.amount,0)
  const allows=(code:string,leg:Line['leg'])=>eligible.some(p=>p.code===code&&allowsLeg(p.leg,leg))
  const choices=buy ? eligible.filter(p=>allowsLeg(p.leg,segment)).map(p=>({...p,leg:segment})) : eligible
  const available=choices.filter(line=>person(line.code).toLowerCase().includes(query.trim().toLowerCase()))
  const matches=checkAgainst(receipts,action,order,source?.ref??'',selected)
  function change(next:Line[]) {
    confirm(false)
    select(next)
  }
  function toggle(line:Line) {
    const exact=(p:Line)=>p.code===line.code && p.leg===line.leg
    if (lines.some(exact)) change(lines.filter(l=>!exact(l)))
    else change([...lines,{...line,amount:0}])
  }
  function edit(i:number,amount:number) {
    adjust(true)
    change(selected.map((line,j)=>j===i?{...line,amount}:line))
  }
  function useRemainder() {
    const parts=selected.map(l=>({...l,amount:eligible.find(p=>p.code===l.code && p.leg===l.leg)?.amount??0}))
    change(parts)
    fill(String(parts.reduce((sum,l)=>sum+l.amount,0)))
  }
  const add=<>
    {buy&&<label>{tr('新增乘客的航段')}
      <select aria-label={tr('航段')} value={segment} onChange={e=>choose(e.target.value as Line['leg'])}>
        {keys.map(k=><option key={k} value={k}>{tr(legs[k])}</option>)}
      </select>
    </label>}
    {choices.length>5&&<SearchInput hideLabel clearLabel={tr('清除搜尋')} label={tr('找乘客')} placeholder={tr('搜尋乘客代號或姓名')} value={query} onChange={search}/>}
    <div className="fee-picks">
      {available.map(line=>{
        const checked=lines.some(l=>l.code===line.code && l.leg===line.leg)
        const row=view.rows.find(r=>r.code===line.code)
        return <button type="button" key={line.code+line.leg} aria-pressed={checked}
          disabled={!checked&&(lines.length>=100 || lines.some(l=>overlaps(l,line)))}
          onClick={()=>toggle(line)}>{checked?'✓ ':''}{person(line.code)} · {tr(legs[line.leg])}
          {buy&&row&&<small>{tr(row.mode==='cancelled'?'已取消':row.mode==='independent'?'出票後改自訂':bookingLabels[row.booking])}</small>}
        </button>
      })}
      {!available.length&&<p>{tr(buy?'沒有符合的乘客。代訂者請先開始訂票。':'請選擇原交易及要處理的乘客。')}</p>}
    </div>
  </>
  return <fieldset onChangeCapture={e=>{
    if (e.target instanceof HTMLInputElement && ['separate','search'].includes(e.target.name||e.target.type)) return
    confirm(false)
  }}>
    {buy&&<label>{tr('訂單碼')}<input required name="order" value={order} onChange={e=>setOrder(e.target.value)}
      pattern="O-[0-9]{4,8}" placeholder="O-0001"/></label>}
    {!refund&&<>
      <label>{tr('付款人')}<select required name="payer" value={payer} onChange={e=>pay(e.target.value)}>
        <option value="">{tr('請選擇')}</option><option value="office">{tr('辦公室')}</option>
        {view.rows.filter(r=>r.mode!=='pending').map(r=><option key={r.code} value={r.code}>{person(r.code)}</option>)}
      </select></label>
      <details className="payer-existing">
        <summary>{tr(named?'搜尋付款人姓名或代號':'搜尋付款人代號')}</summary>
        <PayerLookup key={String(named)} rows={view.rows} person={person} named={named}
          onSelectPayer={code=>{pay(code);confirm(false)}}/>
        <small>{tr('若為新的外部代墊人，請先回頁面選「新增代墊人」。關閉表單後需重新填寫。')}</small>
      </details>
      {!!codes.length&&<div className="fee-picks fee-shortcuts">
        <small>{tr('乘客付款')}</small>
        {codes.filter(code=>view.rows.some(row=>row.code===code && row.mode!=='pending')).map(code=>
          <button type="button" key={code} aria-pressed={payer===code} onClick={()=>{pay(code);confirm(false)}}>
            {person(code)} · {tr('付款')}
          </button>)}
      </div>}
    </>}
    {children}
    <fieldset className="fee-lines">
      <legend>{tr('乘客與航段')} · {codes.length} {tr('人')} · {selected.length} / 100 {tr('列')}</legend>
      {buy&&<>
        <small>{tr('只登記代訂航段。分開購買時，依原單分別登記去程、回程。')}</small>
        {view.rows.some(r=>r.mode==='cancelled'||r.mode==='independent'&&r.booking==='issued')&&
          <small>{tr('已取消或出票後改自訂者仍要登記原代訂票及平台實退，未退金額列入個人費用。')}</small>}
        {oneEach&&!!selected.length&&<label>{tr('套用全部乘客')}
          <select value={sameLeg?selected[0].leg:''} onChange={e=>{
            const leg=e.target.value as Line['leg']
            choose(leg)
            change(lines.map(l=>({...l,leg})))
          }}>
            {!sameLeg&&<option value="" disabled>{tr('不同航段')}</option>}
            {keys.map(k=><option key={k} value={k} disabled={!codes.every(code=>allows(code,k))}>{tr(legs[k])}</option>)}
          </select>
        </label>}
      </>}
      {initial.length?<details className="fee-add"><summary>{tr('調整乘客或另加航段')}</summary>{add}</details>:add}
      {selected.length>0&&<>
        <div className="fee-line">
          <strong>{tr('本筆實際分攤')}</strong>
          {refund&&<Button type="button" size="sm" onPress={useRemainder}>{tr('帶入所選可退餘額')}</Button>}
        </div>
        <small>{tr(refund?'按原付款人、乘客和航段登記平台實退，不會付款給本人。':
          automatic?'已按人平分，餘數從第一列起每列加 1 元。可直接修改分項。':
          '請依實際金額逐列填寫。')}</small>
        {selected.map((l,i)=>{
          const limit=choices.find(c=>c.code===l.code&&c.leg===l.leg)?.amount
          return <div className="fee-line fee-part" key={l.code+l.leg}>
            <div>
              <label htmlFor={'part-'+i}>{person(l.code)} · {tr(legs[l.leg])}</label>
              {refund&&<small>{tr('可退上限')} {money(limit??0)}</small>}
              {buy&&codes.length>1&&oneEach&&<select aria-label={person(l.code)+' · '+tr('調整航段')} value={l.leg}
                onChange={e=>change(lines.map((p,j)=>j===i?{...p,leg:e.target.value as Line['leg']}:p))}>
                {keys.map(k=><option key={k} value={k} disabled={!allows(l.code,k)}>{tr(legs[k])}</option>)}
              </select>}
            </div>
            <input type="hidden" name="passenger" value={l.code}/>
            <input type="hidden" name="leg" value={l.leg}/>
            <input required pattern="[0-9]{1,8}" inputMode="numeric" name="part" id={'part-'+i} value={l.amount||''}
              onChange={e=>{if (/^\d{0,8}$/.test(e.target.value))edit(i,Number(e.target.value))}}/>
            <button type="button" className="fee-link" aria-label={tr('移除')+' '+person(l.code)+' '+tr(legs[l.leg])} onClick={()=>toggle(l)}>×</button>
          </div>
        })}
        <p className={amount!==sum||!amount?'fee-warning':''} role="status">{tr('明細合計')} {money(sum)} · {tr(amount<sum?'超出':'尚差')} {money(Math.abs(amount-sum))}
          {amount>0&&amount<lines.length&&<small>{tr('每列至少需要 1 元，請核對列數和總額。')}</small>}
        </p>
      </>}
    </fieldset>
    {!!matches.length&&<div className="fee-overlap">
      <strong>{tr(buy?'同訂單或乘客航段已有扣款。':'同訂單有相同乘客航段的紀錄。')}</strong>
      {matches.map(item=><p key={item.ref}>{item.order} · {item.ref} · {item.original&&tr('原交易')+' '+item.original+' · '}{item.date} · {item.payer==='office'?tr('辦公室'):person(item.payer)} · {money(item.amount)} {tr('元')}
        <small>{item.lines.map(line=>person(line.code)+' '+tr(legs[line.leg])+' '+money(line.amount)).join('、')}</small></p>)}
      <label className="fee-confirm"><input type="checkbox" name="separate" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>
        {tr(refund?'已核對原始憑證，確認為另一筆平台實退。':'已核對原始憑證，確認為另一筆扣款。')}</label>
    </div>}
  </fieldset>
}

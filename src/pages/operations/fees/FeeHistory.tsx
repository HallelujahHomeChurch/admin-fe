import { useMemo, useState } from 'react'
import { SearchInput, Button } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { ticketPosting, actions, legs, mayWrite, totalKeys, totalsLabels, type Action, type Command, type FeeGrants, type View } from './ledger'
import { method, money, originals, reasons } from './statement'
import { readReceipts, transactionHistory } from './transactions'
import type { Editor } from './FeeForm'
import { bookable } from './ticketHistory'

type Props={
  allowTicketPosting:boolean; view:View; person:(code:string)=>string; code?:string; grants:FeeGrants; disabled:boolean; edit:(editor:Editor)=>void
}

function targets(view:View, grants:FeeGrants) {
  const byRef=new Map<string,{action:Action; source:Command}[]>()
  if (view.status!=='draft') return byRef
  for (const action of ['change','return','void'] as const) {
    if (!mayWrite(action,grants)) continue
    for (const source of originals(view.entries,action)) {
      const list=byRef.get(source.ref!)??[]
      list.push({action,source})
      byRef.set(source.ref!,list)
    }
  }
  return byRef
}

export function FeeHistory({allowTicketPosting,view,person,code,grants,disabled,edit}:Props) {
  const tr=useStaffCopy()
  const [query,search]=useState('')
  const [open,show]=useState(false)
  const history=useMemo(()=>transactionHistory(view,readReceipts(view)??[]),[view])
  const links=useMemo(()=>open?targets(view,grants):undefined,[open,view,grants])
  const canSelect=new Set(view.rows.filter(bookable).map(r=>r.code))
  const entries=history.filter(e=>!code || e.related.includes(code))
  const needle=query.trim().toLowerCase()
  const visible=needle?entries.filter(e=>[e.id,...e.related].some(f=>f?.toLowerCase().includes(needle))):entries
  return <details className="fee-history" onToggle={event=>show(event.currentTarget.open)}>
    <summary>{tr(code?'此人歷次登記':'歷次登記')} · {entries.length}</summary>
    {!code&&<SearchInput hideLabel clearLabel={tr('清除搜尋')} label={tr('查詢紀錄')} placeholder={tr('搜尋人員代號、訂單碼或操作編號')} value={query} onChange={search}/>}
    <div className="fee-scroll">
      {visible.map(({item:e,target,id,order,payer,voided})=>{
        const passengers=[...new Set(e.lines?.map(line=>line.code))]
        return <details key={id}>
        <summary>
          <strong>{tr(actions[e.action])}</strong> {[target?.date,order,target?.code==='all'?tr('批次'):target?.code&&person(target.code),
            target?.amount!==undefined&&money(target.amount),target?.method&&tr(method[target.method]),voided&&tr('已沖銷')].filter(Boolean).join(' · ')}
        </summary>
        {e.action==='fee'&&<p>{tr('其他費')} · {money(e.other??0)}</p>}
        {payer&&<p>{tr('付款人')} · {payer==='office'?tr('辦公室'):person(payer)}</p>}
        {e.original&&<p>{tr('原交易')} · {e.original}</p>}
        {e.ref&&<p>{tr('交易碼')} · {e.ref}</p>}
        {e.reason&&<p>{tr(reasons[e.reason])}</p>}
        {e.lines?.map(l=><p key={l.code+l.leg}>{person(l.code)} · {tr(legs[l.leg])} · {money(l.amount)}</p>)}
        {e.totals&&<p>{totalKeys.map(k=>tr(totalsLabels[k])+' '+money(e.totals![k])).join(' · ')}</p>}
        <small>{tr('操作編號')} · {id}</small>
        {open&&e.ref&&!voided&&<div className="fee-actions">
          {allowTicketPosting&&e.action==='buy'&&view.status==='draft'&&mayWrite('buy',grants)&&passengers.length>0&&passengers.every(p=>canSelect.has(p))&&
            <Button size="sm" variant="secondary" isDisabled={disabled}
              onPress={()=>edit({action:'buy',order,passengers,segments:e.lines})}>{tr('補登另一筆實扣款')}</Button>}
          {links?.get(e.ref)?.map(({action,source})=>{
            if(!allowTicketPosting&&ticketPosting(action))return null
            const byPassenger=code && e.lines?.some(l=>l.code===code) && action!=='void'
            if (byPassenger && !source.lines?.some(l=>l.code===code)) return null
            return <Button key={action} size="sm" variant="secondary" isDisabled={disabled}
              onPress={()=>edit({action,original:e.ref,code:byPassenger?code:undefined})}>
              {tr(actions[action])}
            </Button>
          })}
        </div>}
      </details>})}
      {!visible.length&&<p>{tr('沒有符合的紀錄。')}</p>}
    </div>
  </details>
}

import { useState, useId, type ReactNode } from 'react'
import { Field, Radio, SearchableSelect, Select } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'

export function TicketPayment({ codes, names, manager, payerPanel, locked, mode, payer, select, pick }: {
  codes: string[]
  names: Map<string,string>
  manager: boolean
  payerPanel?: (use:(code:string)=>void)=>ReactNode
  locked?: string
  mode: string
  payer: string
  select: (mode:string)=>void
  pick: (code:string)=>void
}) {
  const tr = useStaffCopy()
  const group = useId()
  const [query, search] = useState('')
  const label = (id:string) => names.has(id) ? names.get(id)+' · '+id : id
  if (locked) return <Field label={tr('付款人')} isReadOnly value={locked==='office'?tr('辦公室'):label(locked)}/>
  const single = codes.length===1
  const items = Array.from(names.keys()).filter(id=>!codes.includes(id))
    .map(id=>({id,label:label(id)})).filter(item=>item.label.toUpperCase().includes(query.trim().toUpperCase()))
  return <fieldset className="ticket-payment">
    <legend>{tr('付款方式')}</legend>
    <div className="annual-query">
      {[[single?codes[0]:'passenger',single?'本人刷卡':'乘客付款'],['office','辦公室付款'],['external','他人代墊']].map(([id,text])=>
        <label key={id}><Radio name={group} value={id} checked={mode===id} onChange={()=>select(id)}/>{tr(text)}</label>)}
    </div>
    {!single&&mode==='passenger'&&<Select label={tr('實際付款人')} placeholder={tr('請選擇乘客')}
      items={codes.map(id=>({id,label:label(id)}))} selectedKey={payer||undefined} onSelectionChange={pick}/>}
    {mode==='external'&&<>
      {manager&&<SearchableSelect label={tr('搜尋其他報名者')} placeholder={tr('姓名或報名編號')}
        inputValue={query} onInputChange={search} items={items} selectedKey={names.has(payer)?payer:null}
        selectedLabel={names.has(payer)?label(payer):undefined} onSelectionChange={pick}
        emptyText={tr('查無報名者')} loadingText={tr('查詢中')}/>}
      {manager&&payerPanel? (payer&&!names.has(payer)&&<p>{tr('付款人')} · {payer}</p>) : <Field label={tr('代墊人代號')} value={payer} isRequired pattern={manager?'P-[0-9]{4,8}|[A-Z0-9]{8}-[0-9]{2,3}':'P-[0-9]{4,8}'}
        placeholder="P-0001" onChange={v=>pick(v.toUpperCase())}/>}
      {manager&&payerPanel?.(pick)}
    </>}
  </fieldset>
}

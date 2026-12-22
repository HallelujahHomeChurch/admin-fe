import { useState, type ReactNode } from 'react'
import { Button, Checkbox } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'
import { needsOrderDecision, type CaseUpdate, type OfficeCase, type OrderDecision } from './office-rows'

export function OfficeFollowUp({code,record,changed,documents,save,children,canRelease=true}:{
  canRelease?:boolean
  code:string; record:OfficeCase; changed:boolean; documents:boolean; save:(update:CaseUpdate)=>void; children?:ReactNode
}) {
  const tr = useStaffCopy()
  const [choice,choose] = useState<OrderDecision|''>('')
  const [checked,confirm] = useState(false)
  const legacy = needsOrderDecision(record)
  if (record.kind==='contact') return record.outcome==='independent'?null:<section className="annual-case">
    <p>{tr('請確認本次購票安排。紀錄不會改變訂票委託或傳送通知。')}</p>
    <Button onPress={()=>{
      if(!document.hidden)save({code,version:record.version,outcome:'independent'})
    }}>{tr('確認自行安排')}</Button>
  </section>
  if (!documents) return <p>{tr('請有文件權限的同工核實原訂單。')}</p>
  const decision=legacy?choice:changed?'verifiedIssued':''
  const allowed=decision==='verifiedIssued'||decision==='voided'&&legacy&&canRelease
  return <section className="annual-case">
    <h4>{tr('查原訂單')}</h4>
    <p>{tr('請先查原平台，結果不明時請勿重複下單。')}</p>
    {legacy&&<label>{tr('本次結果')}<select value={choice} onChange={e=>{choose(e.target.value as typeof choice);confirm(false)}}>
      <option value="">{tr('請選擇')}</option>
      <option value="verifiedIssued">{tr('核實已購票')}</option>
      {canRelease&&<option value="voided">{tr('確認原訂票作業已解除')}</option>}
    </select></label>}
    {allowed&&<><p>{tr('這會更新訂票狀態，不會向平台下單、扣款或退款。')}</p>
      <label><Checkbox checked={checked} onChange={e=>confirm(e.target.checked)}/>
        {tr(decision==='verifiedIssued'?'已逐人查驗原訂單和出票證明，確認此人已購票。':'已逐人查驗原平台，確認訂單已作廢或查無訂單，且沒有未結清款項。')}</label>
      <Button isDisabled={!checked} onPress={()=>{
        if(checked&&!document.hidden&&decision&&allowed)save({code,version:record.version,outcome:decision,confirmed:true})
      }}>{tr(decision==='verifiedIssued'?'確認核實已購票':'確認解除原訂票作業')}</Button>
    </>}
    {!checked&&children}
  </section>
}

export function CloseAssignment({onClose}:{onClose:()=>void}) {
  const tr = useStaffCopy()
  const [checked,setChecked] = useState(false)
  return <section className="annual-case">
    <p>{tr('請確認未購票或原訂單已作廢並退清。若尚有扣款、有效機票或結果不明，請保留訂票紀錄，繼續追蹤。')}</p>
    <label><Checkbox checked={checked} onChange={e=>setChecked(e.target.checked)}/> {tr('已向原平台查證，確定沒有有效機票或未結清款項')}</label>
    <Button variant="secondary" isDisabled={!checked} onPress={()=>{if(checked)onClose()}}>{tr('確認結束本次訂票')}</Button>
  </section>
}

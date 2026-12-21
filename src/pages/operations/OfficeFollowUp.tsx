import { useState, type ReactNode } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'
import { taipei } from './registration-time'
import { caseLabels, needsOrderDecision, type CaseUpdate, type CaseOutcome, type OfficeCase, type OrderDecision } from './office-rows'

export function OfficeFollowUp({code,record,endsAt,documents,save,children,canRelease=true}:{
  canRelease?:boolean
  code:string; record:OfficeCase; endsAt:string; documents:boolean; save:(update:CaseUpdate)=>void; children?:ReactNode
}) {
  const tr = useStaffCopy()
  const order = record.kind==='order'
  const [choice,choose] = useState<CaseOutcome|OrderDecision|''>('')
  const [checked,confirm] = useState(false)
  const [when,date] = useState('')
  const canDecide = documents && needsOrderDecision(record)
  const decision = choice==='verifiedIssued' || choice==='voided'
  const due = Date.parse(when+':00+08:00')
  const valid = choice && (choice==='independent' || (due>Date.now() && due<=Date.parse(endsAt)))
  const options:CaseOutcome[] = !order ? ['office','member','independent'] : !documents ? ['office','member'] : record.outcome==='issued' ? ['issued'] :
    record.outcome==='paid' ? ['paid','issued'] : ['office','member','paid','issued']
  return <section className="annual-case">
    <h4>{tr(order?'查原訂單':'聯絡確認')}</h4>
    <p>{record.outcome?tr(caseLabels[record.outcome]):tr('尚無紀錄')}
      {record.recordedAt&&' · '+taipei(record.recordedAt,tr.locale)}</p>
    {record.followAt&&<p>{tr('下次追蹤（台灣時間）')} {taipei(record.followAt,tr.locale)}</p>}
    <p>{tr(order?'請先查原平台，結果不明時請勿重複下單。記錄查單結果不代表已出票。':'請確認本次購票安排。紀錄不會改變訂票委託或傳送通知。')}</p>
    {order&&!documents&&<p>{tr('請有文件權限的同工核實原訂單。')}</p>}
    {(!needsOrderDecision(record)||documents)&&<>
    <label>{tr('本次結果')}<select value={choice} onChange={e=>{choose(e.target.value as typeof choice);confirm(false)}}>
      <option value="">{tr('請選擇')}</option>
      {options.map(key=><option key={key} value={key}>{tr(caseLabels[key])}</option>)}
      {canDecide&&<optgroup label={tr('核實原訂單')}>
        <option value="verifiedIssued">{tr('核實已出票')}</option>
        {canRelease&&<option value="voided">{tr('確認原訂票作業已解除')}</option>}
      </optgroup>}
    </select></label>
    {decision&&canDecide?<><p>{tr('這會更新訂票狀態，不會向平台下單、扣款或退款。')}</p>
      <label><input type="checkbox" checked={checked} onChange={e=>confirm(e.target.checked)}/>
        {tr(choice==='verifiedIssued'?'已逐人查驗原訂單和出票證明，確認此人已出票。資料異動仍須追蹤。':'已逐人查驗原平台，確認訂單已作廢或查無訂單，且沒有未結清款項。')}</label>
      <Button isDisabled={!checked||choice==='voided'&&!canRelease} onPress={()=>{
        if(checked&&!document.hidden&&(choice!=='voided'||canRelease))save({code,version:record.version,outcome:choice,confirmed:true})
      }}>{tr(choice==='verifiedIssued'?'確認核實已出票':'確認解除原訂票作業')}</Button>
    </>:<>
    {choice && choice!=='independent'&&<>
      <label>{tr('下次追蹤（台灣時間）')}<input type="datetime-local" value={when} onChange={e=>date(e.target.value)}/></label>
      {!valid&&<p>{tr('請選擇現在之後、活動結束前的時間。')}</p>}
    </>}
    <Button isDisabled={!valid} onPress={()=>{
      if (!choice || decision || document.hidden || choice!=='independent'&&!(due>Date.now() && due<=Date.parse(endsAt))) return
      save({code,version:record.version,outcome:choice,...(choice==='independent'?{}:{followAt:new Date(due).toISOString()})})
    }}>{tr('儲存本次結果')}</Button></>}
    {!choice&&children}
    </>}
  </section>
}

export function CloseAssignment({onClose}:{onClose:()=>void}) {
  const tr = useStaffCopy()
  const [checked,setChecked] = useState(false)
  return <section className="annual-case">
    <p>{tr('請確認未購票或原訂單已作廢並退清。若尚有扣款、有效機票或結果不明，請保留訂票紀錄，繼續追蹤。')}</p>
    <label><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> {tr('已向承辦人和原平台查證，確定沒有有效機票或未結清款項')}</label>
    <Button variant="secondary" isDisabled={!checked} onPress={()=>{if(checked)onClose()}}>{tr('確認結束本次訂票')}</Button>
  </section>
}

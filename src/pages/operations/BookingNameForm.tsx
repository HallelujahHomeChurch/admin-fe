import {useState} from 'react'
import {Button, Checkbox, Field} from '@hallelujahhomechurch/ui'
import {useStaffCopy} from '../../preferences/staff-copy'
import {identifier, platformName} from './ticket-draft'
import {legs} from './fees/ledger'

export type BookingNameConfirmation = {
  document: string
  platform: string
  order: string
  bookingCode: string
  leg: keyof typeof legs
  surname: string
  givenNames: string
  source: string
  segments: string
  allSegmentsConfirmed: true
}
export type BookingNameInstruction = BookingNameConfirmation & {id:string;confirmedAt:string}

export function BookingNameForm({document,value,save}:{document:string;value?:BookingNameInstruction;save:(input:BookingNameConfirmation)=>void}){
  const tr=useStaffCopy()
  const [checked,check]=useState(false)
  const [error,setError]=useState('')
  return <form className="ticket-confirm" autoComplete="off" onSubmit={e=>{
    e.preventDefault()
    const data=new FormData(e.currentTarget)
    const read=(key:string)=>String(data.get(key)??'').trim()
    const platform=read('platform'),order=read('order'),source=read('source'),segments=read('segments')
    const bookingCode=read('bookingCode')
    const leg=read('leg')
    const surname=read('surname'),givenNames=read('givenNames')
    if(!platformName.test(platform)||!identifier.test(order)||!identifier.test(bookingCode)||
      (leg!=='out'&&leg!=='back'&&leg!=='both')||!source||!segments||!checked||!surname&&!givenNames){
      setError(tr('請核對出票方、訂單、訂位代號、適用航段和訂位姓名，至少填寫一個姓名欄位。'))
      return
    }
    setError('')
    save({document,platform,order,bookingCode,leg,surname,givenNames,source,segments,allSegmentsConfirmed:true})
  }}>
    <h4>{tr('出票方確認的姓名填法')}</h4>
    <p>{tr('只用於這筆訂位。請照出票方回覆填寫，護照資料維持原樣。')}</p>
    <div className="annual-query">
      <Field label={tr('購票平台')} name="platform" maxLength={48} defaultValue={value?.platform} isRequired />
      <Field label={tr('平台訂單編號')} name="order" maxLength={64} defaultValue={value?.order} isRequired />
      <Field label={tr('訂位代號')} name="bookingCode" maxLength={64} defaultValue={value?.bookingCode} isRequired />
      <label>{tr('航段')} <select name="leg" required defaultValue={value?.leg??''}>
        <option value="">{tr('請選擇')}</option>
        {Object.entries(legs).map(([id,label])=><option key={id} value={id}>{tr(label)}</option>)}
      </select></label>
      <Field label={tr('訂位姓氏')} name="surname" maxLength={128} defaultValue={value?.surname} />
      <Field label={tr('訂位名字')} name="givenNames" maxLength={128} defaultValue={value?.givenNames} />
      <Field label={tr('確認來源')} name="source" maxLength={200} defaultValue={value?.source} isRequired />
      <Field label={tr('適用的實際承運航段（含轉機）')} name="segments" maxLength={400} defaultValue={value?.segments} isRequired />
    </div>
    <label><Checkbox checked={checked} onChange={e=>check(e.target.checked)} />
      {tr('我已向出票方確認這個填法適用於所列的所有航段。')}
    </label>
    {error&&<p role="alert">{error}</p>}
    <div className="ticket-footer">
      <Button type="submit" isDisabled={!checked}>{tr('儲存訂位填法')}</Button>
    </div>
  </form>
}

import { Button } from '@hallelujahhomechurch/ui'
import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useStaffCopy } from '../../preferences/staff-copy'
import { passportNameParts, type PassportNameParts } from './passport-name'

export function CopyField({value,label}:{value:string;label:string}){
  const tr=useStaffCopy()
  const [state,setState]=useState<'idle'|'copied'|'failed'>('idle')
  useEffect(()=>{
    if(state!=='copied')return
    const timer=setTimeout(()=>setState('idle'),2500)
    return ()=>clearTimeout(timer)
  },[state])
  const copied=state==='copied'
  return <>
    <Button type="button" size="sm" variant="ghost" className="ticket-copy"
      aria-label={tr(label)} data-copied={copied} onPress={async()=>{
        setState('idle')
        try{await navigator.clipboard.writeText(value);setState('copied')}
        catch{setState('failed')}
      }}>
      {copied?<Check aria-hidden size={19} strokeWidth={2.5}/>:<Copy aria-hidden size={17}/>}
    </Button>
    <span role="status" className={state==='failed'?'copy-error':'hhc-sr-only'}>{state==='failed'?tr('請選取文字複製'):copied?tr('已複製'):''}</span>
  </>
}

export function PassportNameRows({name, parts, copy = true}:{
  name?: string; parts?: PassportNameParts; copy?: boolean
}) {
  const tr=useStaffCopy()
  const split=passportNameParts(parts)
  if(!split)return <div><dt>{tr('護照英文姓名')}</dt><dd>{name||'—'}
    {copy&&name&&name!=='—'&&name!=='-'&&<CopyField value={name} label="複製護照英文姓名"/>}</dd></div>
  return <>
    <div><dt>{tr('護照英文姓')}</dt><dd>{split.surname||tr('護照原本留白')}
      {copy&&split.surname&&<CopyField value={split.surname} label="複製護照英文姓"/>}</dd></div>
    <div><dt>{tr('護照英文名')}</dt><dd>{split.givenNames||tr('護照原本留白')}
      {copy&&split.givenNames&&<CopyField value={split.givenNames} label="複製護照英文名"/>}</dd></div>
  </>
}

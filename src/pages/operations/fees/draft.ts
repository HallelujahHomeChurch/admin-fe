import { useCallback, useImperativeHandle, useLayoutEffect, useRef, type RefObject } from 'react'
import { clearFeeDraft, type FeeInput, type FeeMemory } from './entry'
import { legs, totalKeys, type Action, type Line, type View } from './ledger'

// Read only allowed input fields from the open drawer. In particular, no
// unvalidated free text, search, submitted command, or confirmation survives.
export function draftInput(data:FormData, view:View, action:Action, code:string, original:string):FeeInput {
  const fields:Record<string,string>={}
  const get=(key:string)=>String(data.get(key)??'')
  const known=(v:string)=>view.rows.some(row=>row.code===v)
  for(const key of ['fee','other','amount',...totalKeys]) {
    if (/^\d{1,12}$/.test(get(key))) fields[key]=get(key)
  }
  if (/^O-\d{4,8}$/.test(get('order'))) fields.order=get('order')
  if (/^T-\d{4,8}$/.test(get('ref'))) fields.ref=get('ref')
  if (/^P-\d{4,8}$/.test(get('code'))) fields.code=get('code')
  if (/^\d{4}-\d\d-\d\d$/.test(get('date'))) fields.date=get('date')
  if (get('payer')==='office'||known(get('payer'))) fields.payer=get('payer')
  const parts:Line[]=[]
  const segments=data.getAll('leg'), values=data.getAll('part')
  data.getAll('passenger').forEach((p,i)=>{
    const leg=String(segments[i]) as Line['leg']
    if(known(String(p)) && Object.hasOwn(legs,leg) && /^\d{0,8}$/.test(String(values[i])))
      parts.push({code:String(p),leg,amount:Number(values[i])})
  })
  return {action,fields,parts,code:code==='all'||known(code)?code:undefined,
    original:original && view.entries.some(e=>e.ref===original)?original:undefined}
}

export type Capture=RefObject<(()=>void)|null>
export function useFeeDraft(capture:Capture,memory:FeeMemory,view:View,action:Action,code:string,original:string) {
  const form=useRef<HTMLFormElement>(null)
  const save=useCallback(()=>{
    if (!form.current || !memory.location?.office || memory.interrupted ||
        ['notify','close','reopen','void'].includes(action)) return
    const expires=Math.min(Date.now()+300000,Date.parse(view.expiresAt))
    const input=draftInput(new FormData(form.current),view,action,code,original)
    clearFeeDraft(memory)
    memory.draft={input,version:view.version,expires,source:memory.location}
    memory.expired=false
    memory.expiry=setTimeout(()=>{clearFeeDraft(memory);memory.expired=true},Math.max(0,expires-Date.now()))
  },[action,code,memory,original,view])
  useImperativeHandle(capture,()=>save,[save])
  useLayoutEffect(()=>{
    function hide(){ if(document.hidden) save() }
    function leave(){ save() }
    document.addEventListener('visibilitychange',hide,true)
    window.addEventListener('pagehide',leave,true)
    return ()=>{
      document.removeEventListener('visibilitychange',hide,true)
      window.removeEventListener('pagehide',leave,true)
    }
  },[save])
  return {form,save}
}

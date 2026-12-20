import {useRef,useState,useEffect} from 'react'
import {Button} from '@hallelujahhomechurch/ui'
import type {OfficeTable} from './office-rows'
import {failure} from './office-rows'
import {previewAlignment} from './annual-queue'

type Totals={orders:number;people:number;assigned:number;confirmed:number;independent:number;missing:number;eligible:number;exceptions:number}
export type AlignmentResult={eventId:string;eventVersion:string;until:string;view:'alignment';totals:Totals}
export function validTotals(v:Totals){
  return !!v&&[v.orders,v.people,v.assigned,v.confirmed,v.independent,v.missing,v.eligible,v.exceptions].every(n=>Number.isSafeInteger(n)&&n>=0)&&
    v.orders<=v.people&&v.people===v.assigned+v.confirmed+v.independent+v.missing+v.eligible+v.exceptions
}
export function AlignmentPreview({table,inspect}:{table:OfficeTable;inspect?:(signal:AbortSignal)=>Promise<AlignmentResult>}) {
  const initial=previewAlignment(table)
  const [verified,set]=useState<Totals>()
  const [message,tell]=useState('')
  const active=useRef<AbortController|null>(null)
  const expire=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  useEffect(()=>()=>{active.current?.abort();clearTimeout(expire.current)},[])
  async function check(){
    if(!inspect||active.current||document.hidden)return
    const controller=new AbortController()
    active.current=controller
    tell('核實中…')
    try{
      const result=await inspect(controller.signal)
      const until=Date.parse(result.until)
      if(controller.signal.aborted||document.hidden)return
      if(result.view!=='alignment'||result.eventId!==table.eventId||result.eventVersion!==table.eventVersion||
        !(until>Date.now())||!validTotals(result.totals))throw Error()
      set(result.totals);tell('')
      expire.current=setTimeout(()=>{set(undefined);tell('結果已過期，請重查名單。')},Math.min(until-Date.now(),300000))
    }catch(e){if(!controller.signal.aborted)tell(failure(e,'無法核實舊單，請重新查詢。未更新任何報名。'))}
    finally{active.current=null}
  }
  const {people,orders}=verified??initial
  const counts=verified?{'已交辦或出票':verified.assigned,'已核對':verified.confirmed,'自行安排':verified.independent,
    '需補件':verified.missing,'符合舊單對齊':verified.eligible,'其他例外':verified.exceptions}:initial.counts
  return <>
    <p>本場已核准 {people} 人{orders!==undefined?'，涉及 '+orders+' 張報名單':''}。{verified?'已核實，尚未套用。':'僅依目前名單初篩，未更新任何紀錄。'}</p>
    <dl>{Object.entries(counts).map(([name,n])=><div key={name}><dt>{name}</dt><dd>{n} 人</dd></div>)}</dl>
    <p>限 2026/12/20 13:21:18（台灣時間）前送出的本人代訂申請。排除代理、退件、已交辦及資料異動。預填文字不代表本人已核對。</p>
    {!verified&&<p>候選人仍須核實當次委託、護照效期及版本。</p>}
    {!verified&&inspect&&!message&&<Button onPress={check}>核實候選人數</Button>}
    {message&&<p role="status">{message}</p>}
  </>
}

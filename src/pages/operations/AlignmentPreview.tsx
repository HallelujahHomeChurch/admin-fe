import { useStaffCopy } from '../../preferences/staff-copy'
import {useAuth} from '../../auth/auth-context'
import type {AnnualEvent} from './EditDeadline'
import type {WindowProps} from './RegistrationWindows'
import {registrationId} from './registration-receipts'
import {useRef,useState,useEffect} from 'react'
import {Button} from '@hallelujahhomechurch/ui'
import type {OfficeTable} from './office-rows'
import {useOfficeCooldown} from './useOfficeCooldown'
import {previewAlignment} from './annual-queue'

export type Totals={reasons?:Record<string,number>;orders:number;people:number;assigned:number;confirmed:number;independent:number;missing:number;eligible:number;exceptions:number}
export type AlignmentResult={eventId:string;eventVersion:string;until:string;view:'alignment';totals:Totals}
export function validTotals(v:Totals){
  return !!v&&[v.orders,v.people,v.assigned,v.confirmed,v.independent,v.missing,v.eligible,v.exceptions].every(n=>Number.isSafeInteger(n)&&n>=0)&&
    v.orders<=v.people&&v.people===v.assigned+v.confirmed+v.independent+v.missing+v.eligible+v.exceptions
}
export function useAlignmentRequest(api:WindowProps['api'], event?:AnnualEvent){
  const {api:account}=useAuth()
  const issuer=account&&'registrationOffice' in account?account.registrationOffice:undefined
  if(!issuer||!event?.globalAdmin||event.assignmentId||!event.canPreviewAlignment||
    !registrationId(event.authorityId)||typeof api.officeView!=='function')return undefined
  const scope={eventId:event.eventId,eventVersion:event.eventVersion,authorityId:event.authorityId}
  return async (signal:AbortSignal)=>{
    const proofId=await issuer.challenge({...scope,action:'roster'},signal)
    signal.throwIfAborted()
    if(!registrationId(proofId)||document.hidden)throw Error()
    const preview=api.officeView as unknown as (body:typeof scope&{proofId:string;view:'alignment'},signal:AbortSignal)=>Promise<AlignmentResult>
    return preview({...scope,proofId,view:'alignment'},signal)
  }
}

const reasonLabels: Record<string,string> = {
  unavailable:'帳戶目前無法提供資料',contactPending:'代理聯絡資料待補',returned:'已退回處理',
  deliveryChanged:'交付資料已變更',ticketChange:'機票變更待審',contactOffice:'報名時選擇洽辦公室',
  companion:'同行家屬尚待個別核對',delegate:'已變更代理人',changedFlight:'曾變更機票安排或退回',
  afterCutoff:'合併確認上線後送出，仍待核對',otherReviewer:'需要其他授權同工核對',
  replacement:'文件已換版',mandate:'原始委託或文件未通過舊單條件',
}
export function AlignmentCounts({totals}:{totals:Totals}){
  const tr = useStaffCopy()

  const counts={'訂票中或已購票':totals.assigned,'資料齊備':totals.confirmed,'自行安排':totals.independent,
    '需補件':totals.missing,'符合舊單對齊':totals.eligible,'其他例外':totals.exceptions}
  return <>
    <CountList counts={counts}/>
    {!!totals.exceptions&&totals.reasons&&<>
      <h3>{tr("例外原因")}</h3>
      <ul>{Object.entries(totals.reasons).map(([key,n])=><li key={key}>{tr("{0} · {1} 人", tr(reasonLabels[key]) ?? tr("待查明"), n)}</li>)}</ul>
    </>}
  </>
}
function CountList({counts}:{counts:Record<string,number>}){
  const tr = useStaffCopy()

  return <dl>{Object.entries(counts).map(([name,n])=><div key={name}><dt>{tr(name)}</dt><dd>{tr("{0} 人", n)}</dd></div>)}</dl>
}

export function AlignmentPreview({table,inspect,cooldown}:{
  table:OfficeTable|AnnualEvent
  inspect?:(signal:AbortSignal)=>Promise<AlignmentResult>
  cooldown?:ReturnType<typeof useOfficeCooldown>
}) {
  const tr = useStaffCopy()

  // The counts page shares the roster deadline with its comparison form.
  // The roster drawer also works as a stand-alone preview.
  const local=useOfficeCooldown()
  const {waiting,stop}=cooldown??local
  const delay=waiting('roster')
  const [busy,working]=useState(false)
  const initial='rows' in table?previewAlignment(table):undefined
  const [verified,set]=useState<Totals>()
  const [message,tell]=useState('')
  const active=useRef<AbortController|null>(null)
  const expire=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  useEffect(()=>()=>{active.current?.abort();clearTimeout(expire.current)},[])
  async function check(){
    if(!inspect||active.current||document.hidden||delay)return
    const controller=new AbortController()
    active.current=controller
    working(true);tell(tr("核實中…"))
    try{
      const result=await inspect(controller.signal)
      const until=Date.parse(result.until)
      if(controller.signal.aborted||document.hidden)return
      if(result.view!=='alignment'||result.eventId!==table.eventId||result.eventVersion!==table.eventVersion||
        !(until>Date.now())||!validTotals(result.totals))throw Error()
      set(result.totals);tell('')
      expire.current=setTimeout(()=>{set(undefined);tell(tr("結果已過期，請重查名單。"))},Math.min(until-Date.now(),300000))
    }catch(error){
      if(!controller.signal.aborted) {
        stop('roster',error)
        tell(tr('無法核實舊單，請重新查詢。未更新任何報名。'))
      }
    }finally{active.current=null;working(false)}
  }
  const controls=<>
    {!verified&&inspect&&<Button isDisabled={busy||!!delay} onPress={check}>{tr("核實候選人數")}</Button>}
    {message&&<p role="status">{tr(message)}</p>}
    {delay>0&&<p role="status">{tr('查詢次數較多，請{0} 秒後再試。',String(delay))}</p>}
  </>
  if(!verified&&!initial)return <>
    <p>{tr("只查詢本場已核准報名統計，不載入個人名單，也不更新報名或護照核對紀錄。")}</p>
    {controls}
  </>
  const {people,orders}=verified??initial!
  return <>
    <p>{tr("本場已核准 {0} 人{1}。{2}", people, orders!==undefined ? tr("，涉及") + orders + tr("張報名單") : '', verified ? tr("已核實，本次查詢未變更資料。") : tr("僅依目前名單初篩，未更新任何紀錄。"))}</p>
    {verified?<AlignmentCounts totals={verified}/>:<CountList counts={initial!.counts}/>}
    <p>{tr("購票分類依報名單的選項統計。海外或特殊狀況即使已確認自行安排，仍列入其他例外。最新聯絡結果請看工作名單。")}</p>
    <p>{tr("限 2026/12/20 13:21:18（台灣時間）前送出的本人代訂申請。排除代理、退件、已開始訂票及資料異動。預填文字不代表本人已核對。")}</p>
    {!verified&&<p>{tr("候選人仍須核實當次委託、護照效期及版本。")}</p>}
    {controls}
  </>
}

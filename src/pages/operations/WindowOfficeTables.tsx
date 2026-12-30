import {annualRenewalLead,runAnnualRead,temporaryReadFailure} from './annual-read'
import {AnnualSearch,AppliedFilters} from './AnnualSearch'
import {annualPage,annualPageSize as size} from './annual-table-size'
import {AnnualTable,AnnualTableToolbar} from './AnnualTable'
import {AnnualPagination} from './AnnualPagination'
import { annualPassportAccess, overseasManagement } from './usePassports'
import { AnnualLoading, AnnualReturn } from './AnnualControls'
import { passportDocumentParts, passportName, ticketFields, ticketTable } from './passport-name'
import { PassportNameRows } from './PassportNameRows'
import {OfficeClock,officeViewLimit,useVisibleOffice} from './office-session'
import { useStaffCopy } from '../../preferences/staff-copy'
import { TicketTracking } from './TicketTracking'
import { CloseAssignment, OfficeFollowUp } from './OfficeFollowUp'
import { useAlignmentRequest } from './AlignmentPreview'
import { AnnualRooms } from './AnnualRooms'
import { annualRoomManagement } from './annual-room-feature'
import { AnnualWorkspace, type AnnualPosition } from './annual-context'
import { AnnualOffice } from './AnnualOffice'
import {AnnualWorkbookDialog,type AnnualWorkbookPort} from './AnnualWorkbookDialog'
import {AnnualWorkbookActionError,annualWorkbookCloudPort} from './annual-workbook-api'
import {AnnualWorkbookOAuthContext,AnnualWorkbookOAuthSession} from './annual-workbook-oauth-session'
import { annualFlightLabel } from './annual-flight-copy'
import { classify } from './annual-queue'
import type { AnnualEvent } from './EditDeadline'
import './office-sort.css'
import '../../features/registration/registration.css'
import {createRegistrationRefresh} from '@hallelujahhomechurch/operations-client'
import type { BookingCommand,OfficeAuthority,components } from '@hallelujahhomechurch/operations-client'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { Button, PaginationBar, SortableColumnHeader, passportCountryName } from '@hallelujahhomechurch/ui'
import { Fragment, useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AdminSectionCard } from '../../components/patterns'
import { TicketDesk } from './TicketDesk'
import { useAuth } from '../../auth/auth-context'
import type { ReadContact, Contact } from './EmergencyContact'
import { registrationId } from './registration-receipts'
import { useOfficeCooldown } from './useOfficeCooldown'
import { useDeskAccess, useOfficeAccess } from './useOfficeAccess'
import { WindowApplication } from './WindowApplication'
import { rosterStatus, documentReady, failure, filters, matchesCaseUpdate, matchesFilter, needsOrderDecision, roomLabel, validExtras, type CaseUpdate, type Filter, type OfficeTable } from './office-rows'
import type { WindowProps } from './RegistrationWindows'

const labels = { roster: '報名總表', tickets: '代訂機票', missing: '補件與例外' }
type View = keyof typeof labels
type Scope = { eventId: string; eventVersion: string }
type Request = Scope & { proofId: string; workingRoster?: true }
type TicketCommand = BookingCommand | (Extract<BookingCommand,{action:'assign'}>&{confirmUpdated:true})
type Table = OfficeTable
type Target = components['schemas']['RegistrationOfficeTarget']
type ReviewLink = {code:string;entryId:string;subjectId:string}
type DeskTarget = ReviewLink | {code:string;expectedState:'已交辦'|'可訂票'}
type OfficeResult = components['schemas']['RegistrationWindowOfficeResult']
type CheckResult = OfficeResult & {Document: (NonNullable<OfficeResult['Document']> & {NameNeedsCorrection?:boolean}) | null}
type Check = components['schemas']['RegistrationWindowOfficeCheck']
// Capability check for the staged operations-client rollout.
export type OfficeApi = {
  officeCheck?: (body: Check, signal?: AbortSignal) => Promise<CheckResult>
  officeView?: (body: Request & { view: View; followUp?:CaseUpdate }, signal?: AbortSignal) => Promise<Table>
  officeDownload?: (body: Request, signal?: AbortSignal) => Promise<Blob>
}

// The workbook also contains two historical form answers (12 and 13).
// Neither is a reliable signal of missing documents or staff verification.
// Older office responses use a language-specific label for the participant name.
const officeHeader = (label: string) => label === '中文姓名' ? '姓名' : label
const rosterColumns = [1, 0, 2, 3, 4]
const detailColumns = [5, 6, 7, 8, 9, 10, 11]

// Match the freshly authorised batch against the exact roster selection.
// Never expose a different passenger or assume an unknown column layout.
function checkTicket(roster:Table|undefined,result:Table,row:string[]) {
  if(roster?.view!=='roster'||Date.parse(roster.until)<=Date.now())throw Error()
  const selected=roster.rows.filter(r=>r[0]===row[0])
  if(selected.length!==1||row[11]!=='可訂票'||result.tracking?.[row[0]])throw Error()
  const {ready,recheck}=classify(roster,selected[0])
  if(!ready&&!recheck)throw Error()
  const [,name,,,,,,phone,email,gender,birthday]=selected[0]
  if(!ticketFields.every((field,i)=>result.headers[i+2]===field&&row[i+2].trim()) ||
    name!==row[1] || birthday!==row[3] || gender!==row[4] || phone!==row[9] || email!==row[10])throw Error()
  return recheck||!!result.deliveryChanged?.includes(row[0])
}
function rosterValue(table: Table, row: string[], key: string, tr: (source: string) => string = text => text) {
  if (key === '2') return tr(rosterStatus(table,row[0],row[2]))
  if (key === '4' && table.flightRequests?.[row[0]]) return tr(row[4].replace(/^已交辦/,'訂票中')) + ' · ' + tr('申請改為') + ' ' + tr(annualFlightLabel(table.flightRequests[row[0]]))
  if (key === 'stay') {
    const stay = table.stays?.[row[0]]
    return stay ? roomLabel(stay,tr) : '—'
  }
  if (key === '3') return tr(annualFlightLabel(row[3]))
  return key==='4' ? tr(row[4].replace(/^已交辦/,'訂票中')) : row[Number(key)]
}

export function WindowOfficeTables({ modern, annual = !!modern, workbookOnly, event, reviewRooms, api, grants, eventId, eventVersion, binding,openRoster, workbook, onDecided, onRevoked, fallback }: Scope & {
  annual?:boolean; modern?:boolean; workbookOnly?:boolean; event?:AnnualEvent; reviewRooms?:()=>void; workbook?:AnnualWorkbookPort
  binding:OfficeAuthority & {authorityId:string}
  onRevoked: () => void
  openRoster?: boolean
  fallback: React.ReactNode; onDecided:()=>void
  api: OfficeApi & WindowProps['api']; grants: WindowProps['grants']
}) {
  const tr = useStaffCopy()

  const visibleOffice=useVisibleOffice()
  const clock=useContext(OfficeClock)
  const workspace=useContext(AnnualWorkspace)
  const {fees}=workspace
  const [localPosition]=useState<AnnualPosition>({})
  const position=workspace.position??localPosition
  const changedRooms=useRef(false)
  const inspectAlignment = useAlignmentRequest(api,event)
  const { api: account, profile } = useAuth()
  const issuer = account && 'registrationOffice' in account ? account.registrationOffice : undefined
  const [booking,setBooking]=useState<{code:string;name:string;state:string;recheck?:boolean}>()
  const [checkedNew,confirmNew]=useState(false)
  const [batch,setBatch]=useState('')
  const [recipient,setRecipient]=useState('')
  const [selected, select] = useState<{code:string; label:string; target:Target; result?:CheckResult}>()
  const [applicationBusy,setApplicationBusy]=useState(false)
  const [entry, open] = useState<{id:string;code:string;review?:ReviewLink;tools?:boolean}>()
  const passportRegion = useRef<HTMLDivElement>(null)
  const assignment = useRef<HTMLFieldSetElement>(null)
  const listHeading = useRef<HTMLHeadingElement>(null)
  const returnTo = useRef<string | null>(null)
  const [task, setTask] = useState<Filter>('全部')
  const [table, show] = useState<Table>()
  const [fallbackExportOpen,setFallbackExportOpen]=useState(false)
  const [sort, setSort] = useState<{ key: string; direction: SortDirection } | null>(null)
  const [search, filter] = useState<string | undefined>('')
  const [query, typeQuery] = useState('')
  const [expanded, expand] = useState<{ code: string; panel: 'needs' | 'details' }>()
  const [page, go] = useState(1)
  const {waiting,stop}=useOfficeCooldown()
  const [expired,setExpired]=useState(false)
  const [notice, tell] = useState('')
  const [busy, working] = useState(false)
  const current = useRef<AbortController | null>(null)
  const renewal = useRef<AbortController | null>(null)
  const [retryAt,retryRenewal]=useState(0)
  const [refresh]=useState(createRegistrationRefresh)
  const inheritedWorkbookOAuth=useContext(AnnualWorkbookOAuthContext)
  const [localWorkbookOAuth]=useState(()=>new AnnualWorkbookOAuthSession())
  const workbookOAuth=inheritedWorkbookOAuth??localWorkbookOAuth
  // Foreground activity takes priority over a speculative read. Never
  // interrupt a write or another explicit operation.
  function takeOverRenewal(){
    if(current.current && current.current===renewal.current){
      current.current.abort()
      current.current=null
      renewal.current=null
    }
  }
  const resumePage = useRef<number|undefined>(undefined)
  const workbookEnabled = !!(event?.workingRosterEnabled===true&&grants.logistics&&grants.export&&typeof api.officeDownload==='function'&&issuer)
  const {authorityId,assignmentId}=binding
  const canViewOverseas=event?.canViewOverseas===true
  const workbookScope=JSON.stringify([eventId,eventVersion,authorityId,assignmentId,canViewOverseas])
  const cloudWorkbook=useMemo(()=>{
    if(!canViewOverseas||!workbookEnabled||!account||!('annualWorkbook' in account))return undefined
    return {...annualWorkbookCloudPort((body,signal)=>{
      signal.throwIfAborted()
      if(clock?.expired()||(body.action!=='complete'&&!visibleOffice()))throw Error()
      return account.annualWorkbook(body,signal)
    },{eventId,eventVersion,authorityId,...(assignmentId?{assignmentId}:{})},(task,dialogSignal)=>{
      if(!visibleOffice())throw Error()
      return workbookOAuth.run(workbookScope,task,dialogSignal)
    }),authorizationPending:()=>workbookOAuth.pending(workbookScope),
      cancelAuthorization:()=>workbookOAuth.cancel(workbookScope,new AnnualWorkbookActionError('cancelled'))}
  },[canViewOverseas,workbookEnabled,account,clock,visibleOffice,eventId,eventVersion,authorityId,assignmentId,workbookOAuth,workbookScope])
  useEffect(()=>{
    if(cloudWorkbook)workbookOAuth.retain(workbookScope)
    else workbookOAuth.cancel()
    return ()=>{if(!inheritedWorkbookOAuth||!document.hidden)workbookOAuth.cancel(workbookScope)}
  },[cloudWorkbook,inheritedWorkbookOAuth,workbookOAuth,workbookScope])
  const access = useOfficeAccess(api, table, binding, revoke, event)
  // A hidden roster has no table monitor. WindowDesk monitors empty events.
  useDeskAccess(api,!table&&!workbookOnly&&fallbackExportOpen?event:undefined,hidden=>{
    if(!hidden)revoke()
  })
  function reveal(apply: () => void) {
    takeOverRenewal()
    if (current.current) return
    access.verify(() => {
      expand(undefined)
      filter(query)
      apply()
    })
  }
  useLayoutEffect(() => {
    if (document.hidden || !table) return
    if (selected?.code) passportRegion.current?.focus()
    else if (booking) assignment.current?.focus()
    else if (returnTo.current !== null) {
      const target = (returnTo.current && document.getElementById(returnTo.current)) || listHeading.current
      returnTo.current = null
      target?.focus()
    }
  }, [entry, booking, selected?.code, table])
  function resetTarget() {
    returnTo.current = null
    setBooking(undefined)
    confirmNew(false)
    setBatch('')
    setRecipient('')
    open(undefined)
    select(undefined)
  }
  function clear() {
    workbookOAuth.cancel(workbookScope)
    delete position.people
    position.place=undefined
    position.jump=undefined
    changedRooms.current=false
    clearTable()
  }
  function clearTable() {
    resetTarget()
    setExpired(false)
    access.cancel()
    typeQuery(''); expand(undefined);setFallbackExportOpen(false)
    current.current?.abort()
    current.current = null
    retryRenewal(0)
    setTask('全部'); working(false); setSort(null); show(undefined); filter(''); go(1); tell('')
  }
  const suspendTable=useEffectEvent(()=>clearTable())
  const leaveWorkbook=useEffectEvent(()=>workbookOAuth.cancel(workbookScope))
  const discard = useEffectEvent(() => clear())
  useEffect(() => {
    function leave() { refresh.clear();leaveWorkbook();suspendTable() }
    function hide() { if (document.hidden){refresh.clear();suspendTable()} }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', leave)
    return () => {
      current.current?.abort()
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', leave)
    }
  }, [refresh])
  function revoke(){clear();onRevoked()}
  const readContact=useCallback<ReadContact>(async(emergency,signal)=>{
    if(!table?.emergencyDeferred || !issuer || !api.officeView || !visibleOffice() || Date.parse(table.until)<=Date.now())throw Error()
    const scope={eventId,eventVersion,authorityId,assignmentId}
    try{
      clock?.recordRead()
      const proofId=await issuer.challenge({...scope,action:'roster'},signal)
      signal.throwIfAborted()
      if(!registrationId(proofId)||!visibleOffice()||Date.parse(table.until)<=Date.now())throw Error()
      const request={...scope,proofId,view:'roster' as const,emergency}
      const result=await api.officeView(request,signal) as unknown as typeof emergency & Scope & {contact:Contact|null;until:string}
      signal.throwIfAborted()
      if(!visibleOffice()||Date.parse(table.until)<=Date.now()||result.eventId!==eventId||result.eventVersion!==eventVersion||
        result.entryId!==emergency.entryId||result.subjectId!==emergency.subjectId||result.revision!==emergency.revision||
        result.contact!==null&&(typeof result.contact?.name!=='string'||typeof result.contact.phone!=='string'))throw Error()
      return result
    }catch(error){
      if(!signal.aborted&&error&&typeof error==='object'&&'status' in error&&(error.status===401||error.status===403))onRevoked()
      throw error
    }
  },[table,issuer,api,visibleOffice,clock,eventId,eventVersion,authorityId,assignmentId,onRevoked])
  const renew=useEffectEvent(async(signal:AbortSignal)=>{
    if(!table||!visibleOffice()||Date.parse(table.until)<=Date.now())return
    // Don't spend a proof when the remaining window cannot fit the eight-second release check.
    const wait=Math.max(waiting('roster')*1000,clock?.nextAutomaticRead()??0)
    if(Date.parse(table.until)-Date.now()<=wait+8000)return
    if(current.current||selected||entry||booking||wait){
      retryRenewal(Date.now()+Math.max(wait,1000))
      return
    }
    await run('roster',false,undefined,undefined,undefined,true,signal)
  })
  useEffect(()=>{
    if(!modern || table?.view!=='roster')return
    const remaining=Date.parse(table.until)-Date.now()
    // Leave a full read window for a slow projection, without renewing short grants in a loop.
    if(!retryAt&&remaining<=20000)return
    const lead=annualRenewalLead(remaining)
    refresh.schedule('renew',retryAt?Math.max(0,retryAt-Date.now()):remaining-lead,signal=>renew(signal))
    return ()=>refresh.invalidate('renew')
  },[modern,table,retryAt,refresh])
  useEffect(() => {
    if (!table) return
    const until = Math.min(Date.parse(table.until), selected?.result ? Date.parse(selected.result.Until) : Infinity)
    const timer = setTimeout(() => {
      discard()
      if(modern)setExpired(true)
      else tell('檢視已到期，請重新查詢。')
    }, Math.min(officeViewLimit, until - Date.now()))
    return () => clearTimeout(timer)
  }, [table, selected, modern])
  const disabled = busy || !issuer
  async function run(action: View, preserve=false, command?:TicketCommand|CaseUpdate, target?:DeskTarget, canceled?:string[],renewing=false,owner?:AbortSignal) {
    const link=target&&'subjectId' in target?target:undefined
    const expectedState=target&&'expectedState' in target?target.expectedState:undefined
    const targetCode=expectedState?target?.code:undefined
    if (!visibleOffice() || waiting(action) || !issuer || disabled || !grants.logistics || !api.officeView ||
        (action === 'tickets' && !grants.documents) || document.hidden) return
    const followUp=command&&'outcome' in command?command:undefined
    if (followUp) {
      const record=table?.officeCases?.[followUp.code]
      if (action!=='roster'||record?.version!==followUp.version ||
        !table || table.view!=='roster') return
      const status=table.rows.find(row=>row[0]===followUp.code)?.[4]
      if ('confirmed' in followUp) {
        if(!grants.documents||record.kind!=='order'||!status?.startsWith('已交辦')||
          !(needsOrderDecision(record)||followUp.outcome==='verifiedIssued'&&status==='已交辦，需追蹤'))return
      } else if(record.kind!=='contact'||record.outcome==='independent')return
    }
    if(link && (!modern || !grants.documents || (action!=='roster' && action!=='missing'))) return
    if(!renewing)takeOverRenewal()
    if(current.current)return
    if(!preserve && !renewing) clearTable()
    if(preserve){access.cancel();resetTarget();show(undefined);expand(undefined);typeQuery(search ?? '');filter(search ?? '')}
    if(!renewing){tell(''); working(true)}
    const controller = new AbortController()
    current.current = controller
    if(renewing)renewal.current=controller
    const signal=owner?AbortSignal.any([owner,controller.signal]):controller.signal
    try {
      const automatic=modern&&action==='roster'&&!command&&!target&&!preserve&&!canceled
      const peopleOnly=modern&&event?.ticketRegistrationEnabled&&(!event.boundAnnualOffice||event.itineraryEnabled)&&grants.documents&&action==='roster'&&!command&&!link
      const deferEmergency=peopleOnly&&event.emergencyDetailEnabled===true&&event.itineraryEnabled&&event.ticketDeskEnabled
      const issued=new Set<string>()
      const read=async(attempt:AbortSignal)=>{
        if(action==='roster')clock?.recordRead()
        const proofId=await issuer.challenge({...binding,eventId,eventVersion,action},attempt)
        attempt.throwIfAborted()
        if(!registrationId(proofId)||issued.has(proofId)||!visibleOffice())throw Error()
        issued.add(proofId)
        return api.officeView!({...binding,eventId,eventVersion,proofId,view:action,
          ...(command?'outcome' in command?{followUp:command}:{booking:command}:{}),
          ...(deferEmergency?{deferEmergency:true}:{}),
          ...(peopleOnly?{itinerary:{action:'people',operationId:crypto.randomUUID()}}:{})},attempt)
      }
      const response=automatic?await runAnnualRead(signal,read,{
        valid:()=>visibleOffice()&&(!renewing||!!table&&Date.parse(table.until)>Date.now()),
        wait:()=>Math.max(waiting('roster')*1000,issued.size?clock?.nextAutomaticRead()??0:0),
        limited:e=>stop('roster',e),retryConflict:true,
      }):await read(signal)
      const result = action==='tickets' ? ticketTable(response) : response
      signal.throwIfAborted()
      if (result.view !== action || result.eventId !== eventId || result.eventVersion !== eventVersion ||
          !(Date.parse(result.until) > Date.now()) || !Array.isArray(result.headers) ||
          result.headers.length !== { roster: 14, tickets: 12, missing: 7 }[action] ||
          !result.headers.every(h => typeof h === 'string') || !Array.isArray(result.rows) ||
          !result.rows.every(row => Array.isArray(row) && row.length === result.headers.length && row.every(v => typeof v === 'string'))) throw Error()
      if (!!result.emergencyDeferred!==!!deferEmergency || !validExtras(result) || !visibleOffice() || (command && !followUp && !registrationId(result.batchId))) throw Error()
      if(link){
        // Reacquire the selected entry from the new roster, without forwarding
        // a document, proof or confirmation from the inspection.
        const {code,entryId,subjectId}=link
        const rows=result.rows.filter(r=>r[0]===code)
        if(action==='roster'){
          if(rows.length!==1 || result.participantRefs?.[code]?.entryId!==entryId||result.participantRefs[code].subjectId!==subjectId)throw Error()
          open({id:entryId,code,review:link})
        }else{
          const next=result.targets?.[code]
          if(rows.length===1 && next?.entryId===entryId && next.subjectId===subjectId){
            go(Math.floor(result.rows.indexOf(rows[0])/size)+1)
            returnTo.current='office-review-'+code
          }else returnTo.current=''
        }
      }
      if (followUp&&!matchesCaseUpdate(result,followUp)) throw Error()
      if(command&&'confirmUpdated' in command) {
        const updated=result.rows.filter(row=>row[0]===command.code)
        if(updated.length!==1||!updated[0][11].startsWith('已交辦'))throw Error()
      }
      if(targetCode){
        const rows=result.rows.filter(row=>row[0]===targetCode)
        if(rows.length!==1)throw Error()
        const [row]=rows
        if(action==='tickets'&&registrationId(result.batchId)&&(row[11]===expectedState&&(row[11]==='可訂票'||row[11]==='已交辦'))){
          const recheck=row[11]==='可訂票'&&checkTicket(table,result,row)
          setBooking({code:targetCode,name:row[1],state:row[11],recheck})
          show({...result,rows:[row]})
          return
        } else if(action==='missing'&&row[6]==='待同工核對'){
          typeQuery(targetCode);filter(targetCode);go(1);returnTo.current='office-review-'+targetCode
        } else throw Error()
      }
      if (action==='missing' && resumePage.current) {
        if (!targetCode&&!link) go(resumePage.current)
        resumePage.current=undefined
      }
      if(renewing){retryRenewal(0);tell('')}
      show(modern&&action==='tickets'?undefined:result)
      if (followUp&&'confirmed' in followUp) tell(tr(followUp.outcome==='verifiedIssued'?'已核實購票，請核對是否仍有異動。':'已解除原訂票作業，未執行扣款或退款。'))
      else if (followUp) tell(tr("已儲存本次結果，未變更訂票狀態或傳送通知。"))
      else if (command) tell(tr("已更新這位參加者的訂票紀錄，未傳送通知。"))
      else if (canceled) {
        const confirmed=canceled.every(code=>result.rows.some(r=>r[0]===code && r[2]==='已取消'))
        if(!confirmed) tell(tr('取消已核准，名冊狀態有異動，請重新核對。'))
        else tell([
          tr('已取消報名：{0}。',canceled.join('、')),
          modern && grants.documents && !event?.ticketRegistrationEnabled ? tr('如訂票中或已購票，請到機票的異動追蹤核對，並通知財務確認收退。') : tr('如已訂票，請通知票務及財務同工核對。'),
          annualRoomManagement && modern && event?.roomsEnabled ? tr('如住宿已鎖定，請到住宿逐晚核對房號及保留空位。') : tr('如已配房，請核對最新住宿名單。'),
        ].join(' '))
      }
      else if (preserve) tell(tr("已更新報名資料。"))
    } catch(error) {
      if (!signal.aborted) {
        const status=error&&typeof error==='object'&&'status' in error?error.status:undefined
        if(modern&&(status===401||status===403))return revoke()
        const temporary=temporaryReadFailure(error)
        if(renewing && (temporary||status===429) && table && Date.parse(table.until)>Date.now()){
          tell(tr('更新暫時失敗，目前名單僅在原期限內可用。'))
          return
        }
        clear()
        if (stop(action,error)) return
        if(action==='roster'&&!command&&!preserve&&!link){
          if(status===409)return tell(tr('名單已異動，請重新查詢並核對。'))
          if(temporary)return tell(tr('名單暫時無法讀取，請重新查詢。'))
        }
        tell(failure(error,link?'無法核對報名資料，請重新查詢名冊。':followUp?'無法確認儲存結果，請重查名單及最新紀錄，勿重複送出。':
          modern&&action==='tickets'&&(targetCode||command)?'未能確認訂票狀態，請查詢工作名單，核對原訂單，勿重複送出。':
          targetCode?'該筆狀態或權限已變更，請重新查詢。':
          command?'未能確認訂票狀態，請核對此人的最新版本與批次，避免重複訂票。':
          preserve?'已處理報名資料，名冊更新失敗，請重新查詢。':'無法確認資料或權限，請重新查詢。'))
      }
    } finally {
      if(renewal.current===controller)renewal.current=null
      if (!signal.aborted) { working(false); current.current = null }
    }
  }
  function saveRoster(file:Blob,filename:string){
    const link=document.createElement('a')
    const url=URL.createObjectURL(file)
    try{link.href=url;link.download=filename;link.click()}
    finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
  }
  async function downloadRoster(signal:AbortSignal){
    signal.throwIfAborted()
    const downloader=api.officeDownload
    if(!workbookEnabled||!issuer||!downloader||!visibleOffice()||waiting('download')||busy)throw Error()
    takeOverRenewal()
    if(current.current)throw Error()
    const request=new AbortController()
    current.current=request
    const combined=AbortSignal.any([signal,request.signal])
    try{
      const proofId=await issuer.challenge({...binding,eventId,eventVersion,action:'download'},combined)
      combined.throwIfAborted()
      if(!registrationId(proofId)||!visibleOffice())throw Error()
      const file=await downloader({...binding,eventId,eventVersion,proofId,workingRoster:true},combined)
      combined.throwIfAborted()
      if(!visibleOffice())throw Error()
      saveRoster(file,'年會工作名冊-'+eventId.slice(0,8)+'.xlsx')
    }catch(error){
      if(!combined.aborted){
        stop('download',error)
        if(error&&typeof error==='object'&&'status' in error&&(error.status===401||error.status===403)){clear();onRevoked()}
      }
      throw error
    }finally{if(current.current===request)current.current=null}
  }
  const availableWorkbook=workbook??(workbookEnabled?{...cloudWorkbook,download:downloadRoster}:undefined)
  const rosterWorkbook=canViewOverseas?availableWorkbook:availableWorkbook?.download?{download:availableWorkbook.download,membersOnly:true}:undefined
  const [opening,setOpening]=useState(!!openRoster&&!workbookOnly)
  const loadRoster = useEffectEvent(async(signal:AbortSignal)=>{
    setOpening(false)
    if(!table&&!current.current)await run('roster',false,undefined,undefined,undefined,false,signal)
  })
  useEffect(() => {
    if (!openRoster||workbookOnly) return
    refresh.schedule('open',clock?.nextAutomaticRead()??0,signal=>loadRoster(signal))
    return ()=>refresh.invalidate('open')
  }, [openRoster,workbookOnly,clock,refresh])
  async function inspect(person:NonNullable<typeof selected>) {
    takeOverRenewal()
    if (disabled || !issuer || current.current || !grants.logistics || !grants.documents ||
        !api.officeCheck || document.hidden) return
    access.cancelInteraction()
    const {target, result: previous} = person
    if (previous?.Document?.NameNeedsCorrection) return
    const until = previous?.Until ?? table?.until
    if (!until || !(Date.parse(until) > Date.now())) return clear()
    const {entryId, subjectId, snapshotId} = target
    if (![entryId,subjectId,snapshotId].every(registrationId)) return clear()
    const action = previous ? {action:'confirm' as const, inspectionId:previous.Proof} : {action:'inspect' as const}
    if (waiting(action.action)) return
    const scope = {...binding,eventId, eventVersion, entryId, subjectId, snapshotId, ...action}
    const controller = new AbortController()
    const { signal } = controller
    current.current = controller
    select(person); working(true); tell('')
    try {
      const proofId = await issuer.challenge(scope, signal)
      signal.throwIfAborted()
      if (document.hidden || !registrationId(proofId) || Date.parse(until) <= Date.now()) throw Error()
      const result = await api.officeCheck({...scope, proofId},signal)
      signal.throwIfAborted()
      if (document.hidden || result.Event !== eventId || result.Version !== eventVersion || result.Entry !== entryId ||
          result.Subject !== subjectId || result.Snapshot !== snapshotId || result.Proof !== proofId ||
          !(Date.parse(result.Until) > Date.now()) || Date.parse(result.Until) > Date.now()+120000 ||
          result.Checked !== !!previous) throw Error()
      if (previous) {
        if (result.Document !== null) throw Error()
        select(undefined)
        if(table) {
          const remaining=table.rows.filter(row=>row[0]!==person.code)
          show({...table,rows:remaining})
          const start=matches.findIndex(r=>r[0]===person.code)
          const queue=[...matches.slice(start+1),...matches.slice(0,start)]
          const next=queue.find(row=>table.targets?.[row[0]])
          if(next){
            const code=next[0]
            const index=matches.filter(r=>r[0]!==person.code).findIndex(r=>r[0]===code)
            go(Math.floor(index/size)+1)
            returnTo.current = 'office-review-'+code
          } else returnTo.current = ''
        }
        tell(tr("已核對這份護照。"))
      } else {
        const doc = result.Document
        if (!doc || doc.Revision !== snapshotId || !doc.Passport ||
            ![doc.Name,doc.Birthday,doc.Gender,passportName(doc.Passport) || (doc as {NameNeedsCorrection?:boolean}).NameNeedsCorrection &&
              (doc.Passport.Family || doc.Passport.Given),doc.Passport.Number,
              doc.Passport.Expiry,doc.Passport.IssuingCountry,doc.Passport.Nationality].every(v=>typeof v==='string' && v.trim())) throw Error()
        select({...person,result})
      }
    } catch(error) {
      if (!signal.aborted) {
        // Keep only a page number. Never retain a passport or retry a proof.
        clear()
        if (stop(action.action,error)) resumePage.current=page
        else {resumePage.current=undefined; tell(tr('無法確認核對結果，請重新查詢「補件與例外」。'))}
      }
    } finally {
      if (!signal.aborted) { working(false); current.current=null }
    }
  }
  const cooldown=(['roster','tickets','missing','download','inspect','confirm'] as const).map(action=>{
    const seconds=waiting(action)
    const label=action==='inspect'?'核對護照':action==='confirm'?'確認核對':action==='download'?'下載 Excel':labels[action]
    return seconds>0 && <p key={action} role="status">{tr(label)} · {tr('查詢次數較多，請{0} 秒後再試。',String(seconds))}</p>
  })
  const doc=selected?.result?.Document
  const reviewTarget=selected?.target
  const canViewOriginal=modern && doc && selected && reviewTarget && table?.view==='missing' &&
    selected.code.startsWith(reviewTarget.entryId.slice(0,8).toUpperCase()+'-') &&
    /^[A-F0-9]{8}-(?:0[1-9]|[1-9]\d+)$/.test(selected.code) &&
    table.rows.filter(r=>r[0]===selected.code).length===1
  function viewOriginal(){
    if(!canViewOriginal||!selected?.result||!table||!reviewTarget)return
    if(Math.min(Date.parse(selected.result.Until),Date.parse(table.until))<=Date.now())return clear()
    void run('roster',false,undefined,{
      code:selected.code,entryId:reviewTarget.entryId,subjectId:reviewTarget.subjectId
    })
  }
  const allowReview = !!(typeof api.officeCheck === "function" && grants.documents && table?.view==='missing')
  const roster = table?.view === 'roster'
  const ticket=modern&&grants.documents&&table?.view==='tickets'&&booking?.state==='可訂票'&&
    table.rows.length===1&&table.rows[0][0]===booking.code&&table.rows[0][11]==='可訂票' ? table.rows[0] : undefined
  const reviewedNew=!!ticket&&expanded?.code===booking?.code&&checkedNew
  function cell(row: string[], index: number) {
    const header = table?.headers[index]
    return table?.view === 'tickets' && (header === '國籍' || header === '核發國')
      ? passportCountryName(tr.locale, row[index]) : row[index]
  }
  function ticketNameCell(row: string[], key: 'surname' | 'givenNames') {
    return table?.passportNames?.[row[0]]?.[key] ?? ''
  }
  const term = query.trim().toLowerCase()
  const filtered = query !== search || !table ? [] : table.rows.filter(row => {
    if (!matchesFilter(table, row, task)) return false
    if (!term) return true
    const fields = roster ? [...row.slice(0, 12), rosterValue(table, row, '3'), rosterValue(table, row, '3', tr),
      row[3] === '請辦公室協助訂票' ? '辦公室代訂' : '', rosterValue(table, row, 'stay')] : row
    return fields.some((value, index) => value.toLowerCase().includes(term) ||
      (table.view === 'tickets' && cell(row, index).toLowerCase().includes(term)))
  })
  function sortValue(row: string[], key: string) {
    if (roster && table) return rosterValue(table, row, key)
    if (key === 'surname' || key === 'givenNames') return ticketNameCell(row, key)
    return cell(row, Number(key))
  }
  const matches = sort && table ? sortTableRows(filtered, row => sortValue(row, sort.key), sort.direction, table.view === 'tickets' ? tr.locale : 'zh-TW') : filtered
  const {current:currentPage,pages,rows:pageRows}=annualPage(matches,page)
  const changed=new Set(table?.deliveryChanged)
  const columns = table ? (roster ? rosterColumns : table.headers.map((_, i) => i)).flatMap(i =>
    table.view === 'tickets' && i === 2
      ? [{key: 'surname', label: tr("護照英文姓")}, {key: 'givenNames', label: tr("護照英文名")}]
      : [{key: String(i), label: roster && i === 4 ? tr("護照狀態") : tr(officeHeader(table.headers[i]))}],
  ) : []
  if (roster && table.stays) columns.push({ key: 'stay', label: tr("住宿") })
  const visibleFilters = table?.view==='roster'?filters:table?.view==='missing'?filters.filter(option=>['全部','待補件','待補照片','待核對'].includes(option)):[]
  const hasExtras = roster || table?.view === 'tickets' || !!(table?.batchId || allowReview || changed.size)
  const actionHeader = hasExtras && <th scope="col" data-sort-excluded="action">{tr("處理")}</th>
  const actionsLast=annual||roster
  const Pager=annual?AnnualPagination:PaginationBar
  const columnCount = columns.length + Number(hasExtras)
  const exportButton=rosterWorkbook&&<Button variant="primary" aria-haspopup="dialog" isDisabled={disabled} onPress={()=>{
    if(table)access.verify(()=>setFallbackExportOpen(true))
    else if(visibleOffice())setFallbackExportOpen(true)
  }}>{tr('匯出名單')}</Button>
  const exportDialog=fallbackExportOpen&&rosterWorkbook&&<AnnualWorkbookDialog workbook={rosterWorkbook} close={()=>setFallbackExportOpen(false)}/>
  if(workbookOnly)return <><div className="toolbar-actions">{exportButton}</div>{exportDialog}</>
  if(modern && !table && (opening||busy) && !entry && !selected && !booking){
    const seconds=waiting('roster')
    if(seconds && busy && !expired)return <AdminSectionCard>
      <p role="status">{tr('名單將於{0} 秒後自動重試。',String(seconds))}</p>
      {fees&&<Button onPress={()=>fees()}>{tr('費用')}</Button>}
    </AdminSectionCard>
    return position.people || position.place ? <AnnualReturn/> : <AnnualLoading/>
  }
  if(modern&&!table&&expired)return <AdminSectionCard title={tr('檢視已到期')}>
    {cooldown}
    <Button isDisabled={disabled||!!waiting('roster')} onPress={()=>run('roster')}>{tr('重新整理')}</Button>
  </AdminSectionCard>
  if(modern && event && reviewRooms && roster && table && !booking && !entry?.review && !selected && !busy) {
    const passportAccess = annualPassportAccess(account, event)
    const management = overseasManagement(account, event, profile?.permissions)
    const authorityKey=[eventId,eventVersion,binding.authorityId,event.assignmentId,event.globalAdmin,canViewOverseas,event.controlVersion].join('/')
    return <div className="registration-office sentry-block" data-sentry-block="">
      {cooldown}
      {notice&&<p role="status">{tr(notice)}</p>}
      <AnnualOffice key={authorityKey} revoked={revoke} readContact={table.emergencyDeferred?readContact:undefined}
        passports={grants.documents && passportAccess && event.passportUntil ? {...passportAccess,endsAt:event.endsAt}:undefined}
        overseas={management}
        position={position} table={table} documents={grants.documents} globalAdmin={!!event.globalAdmin}
        itinerary={event.boundAnnualOffice||event.itineraryEnabled&&(event.globalAdmin||event.eventAdmin)?{api,event}:undefined}
        ticketDesk={event.ticketDeskEnabled&&(!event.boundAnnualOffice||grants.documents)&&(event.globalAdmin||event.eventAdmin)?(close,person,focusCode,onChange,intent)=><TicketDesk officeUntil={table.until} intent={intent}
          recheckRow={grants.documents?(code)=>{
            if(Date.parse(table.until)<=Date.now())return
            const matches=table.rows.filter(r=>r[0]===code)
            if(matches.length===1&&classify(table,matches[0]).recheck)return matches[0]
          }:undefined}
          onChange={onChange} focusCode={focusCode} api={api} event={event} person={person} allowExport={event.canExportTickets===true} back={close}/>:undefined}
        inspectAlignment={inspectAlignment}
        track={grants.documents&&event.authorityId?record=><TicketTracking record={record} event={event} api={api} reload={()=>void run('roster')}/>:undefined}
        followUp={(code,record,actions,canRelease)=><OfficeFollowUp canRelease={canRelease} key={record.version} code={code} record={record} documents={grants.documents}
          changed={table.rows.some(row=>row[0]===code&&row[4]==='已交辦，需追蹤')} save={update=>void run('roster',true,update)}>{actions}</OfficeFollowUp>}
        allocation={annualRoomManagement&&event.roomsEnabled?setBusy=><AnnualRooms event={event} api={api} table={table}
          onBusy={setBusy} reload={()=>{changedRooms.current=true}}/>:undefined}
        finishAllocation={()=>{
          if(!changedRooms.current)return
          changedRooms.current=false
          void run('roster')
        }}
        verify={access.verify} original={(id,code,tools)=>open({id,code,tools})}
        application={entry?{busy:applicationBusy,close:()=>open(undefined),content:
          <WindowApplication canViewOverseas={canViewOverseas} binding={binding} api={api} table={table} entryId={entry.id} selectedCode={entry.code}
            expectedSubject={event.boundAnnualOffice||event.ticketRegistrationEnabled?table.participantRefs?.[entry.code]?.subjectId:undefined} toolsOnly={entry.tools} onBusy={setApplicationBusy} close={()=>open(undefined)}
            failed={message=>{clear();tell(message)}} done={codes=>{onDecided();void run('roster',true,undefined,undefined,codes)}}/>
        }:undefined} reviewRooms={reviewRooms}
        workbook={rosterWorkbook} hide={clear}
        reloadRoster={()=>void run('roster')} openTable={view=>void run(view)}
        resolve={(action,code)=>{
          if(action==='close'){
            const row=table.rows.find(r=>r[0]===code)
            if(row&&registrationId(table.batchId))setBooking({code,name:row[1],state:row[4]})
          }else void run(action,false,undefined,{
            code,expectedState:documentReady(table.rows.find(r=>r[0]===code)?.[4])?'可訂票':'已交辦'
          })
        }}/>
    </div>
  }
  return <><AdminSectionCard title={tr(modern?entry?'核對報名資料':selected?'核對護照':table?.view==='missing'?'補件與例外':'報名作業':'正式報名表格')} description={tr("工作時自動確認權限，閒置 30 分鐘後隱藏資料。")}>
    <div className="registration-office sentry-block" data-sentry-block="">
      {modern&&table&&!roster&&!selected&&!busy&&<Button variant="secondary" onPress={()=>run('roster')}>{tr("返回工作名單")}</Button>}
      {entry && table ? <WindowApplication canViewOverseas={canViewOverseas} binding={binding} api={api} table={table} entryId={entry.id} selectedCode={modern?entry.code:undefined}
        expectedSubject={entry.review?.subjectId} close={()=>reveal(()=>{
        if(entry.review&&!waiting('missing')){void run('missing',false,undefined,entry.review);return}
        returnTo.current = 'office-original-'+entry.code
        open(undefined)
      })}
        failed={message=>{clear();tell(message)}} done={codes=>{onDecided();void run('roster',true,undefined,undefined,codes)}}/> : <>
      {selected && <div ref={passportRegion} tabIndex={-1} className="grid gap-2" role="region" aria-label={tr("核對本場護照")}>
        <h3>{tr("核對本場護照 · {0}", selected.label)}</h3>
        {doc ? <>
          <p>{doc.Name} · {doc.Birthday} · {doc.Gender}</p>
          <dl><PassportNameRows name={passportName(doc.Passport) || (doc.NameNeedsCorrection ? doc.Passport.Family || doc.Passport.Given : '')}
            parts={passportDocumentParts(doc.Passport)} copy={!doc.NameNeedsCorrection} /></dl>
          <p>{tr("國籍 {0} 核發國 {1}", passportCountryName(tr.locale, doc.Passport.Nationality), passportCountryName(tr.locale, doc.Passport.IssuingCountry))}</p>
          <p>{tr("護照號碼 {0} 效期 {1}", doc.Passport.Number, doc.Passport.Expiry)}</p>
          <p>{tr(doc.NameNeedsCorrection?'這份舊資料的護照姓名仍需更正。':"請逐項核對，確認資料與護照相符。")}</p>
        </> : null}
      </div>}
      <div className="toolbar-actions">
        {selected ? <>
          {doc && !doc.NameNeedsCorrection && <Button isDisabled={disabled || !!waiting('confirm')} onPress={()=>inspect(selected)}>{tr("確認核對無誤")}</Button>}
          {canViewOriginal&&<Button variant="secondary" isDisabled={disabled||!!waiting('roster')} onPress={viewOriginal}>{tr(modern?'核對報名資料':'查看整筆報名')}</Button>}
          <Button isDisabled={busy && !!doc} onPress={()=>{current.current?.abort();current.current=null;working(false);reveal(()=>{returnTo.current='office-review-'+selected.code; select(undefined)})}}>{tr("返回名冊")}</Button>
        </> : <>
        {modern?<>{!table&&!busy&&fees&&<Button onPress={()=>fees()}>{tr('費用')}</Button>}
          {!table&&!busy&&<Button isDisabled={!!waiting('roster')} onPress={()=>run('roster')}>{tr("查詢工作名單")}</Button>}</>:<>
        {(['roster', 'tickets', 'missing'] as const).map(view => (view !== 'tickets' || grants.documents) &&
          <Button key={view} variant={table?.view === view ? 'primary' : 'secondary'} isDisabled={disabled || !!waiting(view)} onPress={() => run(view)}>{tr(labels[view])}</Button>)}
        </>}
        {exportButton}
        {(table || busy) && <Button variant="ghost" onPress={clear}>{tr("隱藏名單")}</Button>}</>}
      </div>
      {cooldown}
      {(busy || notice) && <p role="status">{busy ? tr("核對中…") : tr(notice)}</p>}
      {table && !selected && <>
        {booking&&table.batchId&&<fieldset ref={assignment} tabIndex={-1} disabled={busy}>
          <legend>{booking.name} · {booking.code} · {tr(booking.state.replace(/^已交辦/,'訂票中'))}</legend>
          {booking.state==='可訂票'?<>
            {booking.recheck&&<p role="alert">{tr('舊檔已失效。請查看此人最新訂票資料，本次訂票只使用剛查詢的新版。')}</p>}
            {ticket&&<div className="office-details annual-ticket">
              {expanded?.code===booking.code?<><Button variant="secondary" onPress={()=>{confirmNew(false);expand(undefined)}}>{tr('隱藏訂票資料')}</Button>
                <dl><PassportNameRows name={cell(ticket,2)} parts={table.passportNames?.[booking.code]} />
                  {ticketFields.slice(1).map((key,i)=><div key={key}><dt>{tr(key)}</dt><dd>{cell(ticket, i+3)}</dd></div>)}</dl>
                {booking.recheck&&<label><input type="checkbox" checked={checkedNew} onChange={e=>confirmNew(e.target.checked)}/>
                  {tr('已停用舊檔，查驗原訂單確認不會重複訂票，並逐項核對此人新版資料無誤。')}</label>}</>
                :<Button variant="secondary" onPress={()=>reveal(()=>expand({code:booking.code,panel:'details'}))}>{tr('查看此人訂票資料')}</Button>}
            </div>}
            {!event?.ticketDeskEnabled&&<><label className="operations-field">{tr("承辦人")}<input maxLength={80} autoComplete="off" value={recipient} onChange={e=>setRecipient(e.target.value)}/></label>
            {!booking.recheck&&<label className="operations-field">{tr("依 Excel 訂票時填寫總覽批次編號，留白使用本頁最新名冊")}<input autoComplete="off" value={batch} onChange={e=>setBatch(e.target.value.trim())}/></label>}
            <Button isDisabled={busy||!recipient.trim()||!!batch&&!registrationId(batch)||booking.recheck&&!reviewedNew}
              onPress={()=>{
                if(booking.recheck&&!reviewedNew)return
                void run('tickets',true,{code:booking.code,action:'assign',recipient:recipient.trim(),...(booking.recheck?
                  {batchId:table.batchId!,confirmUpdated:true as const}:{batchId:batch||table.batchId!})})
              }}>{tr("確認開始訂票")}</Button></>}
          </>:<>
            {table.view==='tickets'&&booking.state==='已交辦'&&<Button isDisabled={busy} onPress={()=>run('tickets',true,{code:booking.code,action:'issued',batchId:table.batchId!})}>{tr("確認已購票")}</Button>}
            {modern&&table.view!=='roster'?<p>{tr('請回到工作名單查原訂單，再決定是否結束訂票。')}</p>:
              <CloseAssignment key={booking.code} onClose={()=>void run(table.view==='roster'?'roster':'tickets',true,{code:booking.code,action:'close',batchId:table.batchId!})}/>}
          </>}
          <Button variant="secondary" onPress={()=>{if(modern){void run('roster');return}returnTo.current='office-assign-'+booking.code;setBooking(undefined);setRecipient('');setBatch('')}}>{tr("取消")}</Button>
        </fieldset>}
        {(!modern||!booking&&table.view!=='tickets')&&<>
        <h3 tabIndex={-1} ref={listHeading}>{tr("{0} · {1} 筆", tr(labels[table.view]), table.rows.length)}</h3>
        {!modern&&table.view==='missing' && table.rows.some(row=>row[6]==='待同工核對') && <p>{tr("同工只需核對例外案件。缺件或退回補正時，再請會員提供資料。")}</p>}
        {table.view==='roster' && table.rows.length>=9000 && <p role="alert">{tr("名冊接近一萬人，請先確認全場匯出與逐人核對方式。報名名額不受影響。")}</p>}
        {!!changed.size && <p role="alert">{tr("已交付資料異動，請停用舊檔。已購票者請人工核對。")}</p>}
        <AnnualTableToolbar annual={annual} className="office-table-filters">
        <AnnualSearch filtered={annual?task!=='全部'||!!sort:undefined} label={tr("搜尋本表")} placeholder={tr("搜尋本表")} value={query} isDisabled={busy} onValueChange={value=>{
          typeQuery(value)
          filter(undefined)
          expand(undefined)
          access.verify(() => { filter(value); go(1) }, 250)
        }}>
        {!!visibleFilters.length && <div className="toolbar-actions">{visibleFilters.map(option=>
          <Button key={option} variant={task===option?'primary':'secondary'} isDisabled={disabled}
            onPress={()=>reveal(()=>{setTask(option);go(1)})}>{tr(option)} {table.rows.filter(row=>matchesFilter(table,row,option)).length}</Button>)}</div>}
        {table.view==='roster' && task==='待核對' && grants.documents && <Button isDisabled={disabled} onPress={()=>run('missing')}>{tr("前往逐人核對")}</Button>}
        <label className="operations-field office-sort">{tr("本表排序")}
          <select disabled={disabled} value={sort ? sort.key + ':' + sort.direction : ''} onChange={event => {
            const [key, direction] = event.currentTarget.value.split(':')
            if (!columns.some(column => column.key === key) || (direction !== 'asc' && direction !== 'desc')) return
            reveal(() => { setSort({ key, direction }); go(1) })
          }}>
            <option value="" disabled>{tr("選擇欄位及方向")}</option>
            {columns.map(({key, label}) => <Fragment key={key}>
              <option value={key + ':asc'}>{tr("{0} · 升冪", label)}</option>
              <option value={key + ':desc'}>{tr("{0} · 降冪", label)}</option>
            </Fragment>)}
          </select>
        </label>
        </AnnualSearch>
        {annual&&<AppliedFilters items={[
          [task==='全部'?'':tr(task),()=>reveal(()=>{setTask('全部');go(1)})],
          [sort?(columns.find(c=>c.key===sort.key)?.label??'')+(sort.direction==='asc'?' ↑':' ↓'):'',()=>reveal(()=>{setSort(null);go(1)})]
        ]} clear={()=>reveal(()=>{setTask('全部');setSort(null);go(1)})}/>}
        </AnnualTableToolbar>
        <AnnualTable annual={annual} data-view={table.view} aria-label={tr(labels[table.view])} footer={<Pager page={currentPage} totalPages={pages}
          countLabel={matches.length + ' ' + tr("筆")} labels={{ previous: tr("上一頁"), next: tr("下一頁") }} onPageChange={next=>reveal(()=>go(next))} />}>
            <thead><tr>{!actionsLast && actionHeader}{columns.map(({key, label}) => <SortableColumnHeader key={key}
              direction={sort?.key === key ? sort.direction : undefined}
              onSort={() => reveal(() => { setSort(current => nextSort(current, key)); go(1) })}>{label}</SortableColumnHeader>)}
              {actionsLast && actionHeader}</tr></thead>
            <tbody>{pageRows.map(row =>{
              const [code,name]=row
              const participant=table.participantRefs?.[code]
              const target=table.targets?.[code]
              const originalName=table.view==='tickets'&&!table.passportNames?.[code]&&row[2]!=='—'&&row[2]!=='-'?row[2]:''
              const panel = expanded?.code === code ? expanded.panel : undefined
              const toggle = (next: 'needs' | 'details') => panel === next ? expand(undefined) : reveal(() => expand({code, panel: next}))
              const actions = hasExtras && <td className="office-action">
                  {!event?.ticketDeskEnabled&&table.view==='tickets'&&registrationId(table.batchId)&& (row[11]==='可訂票'||row[11].startsWith('已交辦'))&&
                    <Button id={'office-assign-'+code} isDisabled={disabled||!!booking} onPress={()=>reveal(()=>setBooking({name,code,state:row[11]}))}>{row[11]==='可訂票'?tr("開始訂票"):tr("處理訂票")}</Button>}
                  {table.view==='roster' && binding.authorityId && registrationId(table.batchId) && row[4]==='已交辦，需追蹤' &&
                    <Button id={'office-assign-'+code} isDisabled={disabled||!!booking} onPress={()=>reveal(()=>setBooking({name,code,state:row[4]}))}>{tr("處理訂票")}</Button>}
                  {participant && <Button id={'office-original-'+code} variant="secondary" isDisabled={disabled || !!booking} onPress={()=>reveal(()=>open({id:participant.entryId,code}))}>{tr("查看整筆報名")}</Button>}
                  {roster && <Button variant="ghost" isDisabled={disabled} aria-expanded={panel==='details'}
                    onPress={()=>toggle('details')}>{tr("詳細資料")}</Button>}
                  {originalName && <Button variant="ghost" isDisabled={disabled || !!booking} aria-expanded={panel==='details'}
                    onPress={()=>toggle('details')}>{tr("查看護照姓名")}</Button>}
                  {allowReview && (target ? <Button id={'office-review-'+code} isDisabled={disabled || !!waiting('inspect') || !!waiting('confirm')} onPress={()=>inspect({target,code,label:code+' · '+name})}>{tr("核對護照")}</Button>
                    : row[6]==='待同工核對' && <span>{tr("請其他有權同工核對")}</span>)}
                  {changed.has(code) && <p>{tr("交付後異動")}</p>}
                  {table.needs?.[code] && <Button variant="ghost" isDisabled={disabled} aria-expanded={panel==='needs'}
                    onPress={()=>toggle('needs')}>{tr("特殊需求")}</Button>}
                </td>
              return <Fragment key={code}>
                <tr>
                  {!actionsLast && actions}
                  {columns.map(({key, label}) => <td key={key} data-label={label}>
                    {key === 'surname' || key === 'givenNames'
                      ? ticketNameCell(row, key) || '—'
                      : roster ? rosterValue(table, row, key, tr) : (table.view === 'tickets' && key === '11' || table.view === 'missing' && key === '6') ? tr(row[Number(key)].replace(/^已交辦/,'訂票中')) : cell(row, Number(key))}
                  </td>)}
                  {actionsLast && actions}
                </tr>
                {panel && <tr><td className="office-details" colSpan={columnCount}>
                  {panel === 'needs' ? <p>{table.needs?.[code]}</p> : originalName ?
                    <dl><PassportNameRows name={originalName} copy={false} /></dl> : <dl>
                    {table.emergencyContacts?.[code] && <><div><dt>{tr("緊急聯絡人")}</dt><dd>{table.emergencyContacts[code].name}</dd></div>
                      <div><dt>{tr("緊急聯絡電話")}</dt><dd>{table.emergencyContacts[code].phone}</dd></div></>}
                    {detailColumns.map(i => <div key={i}><dt>{tr(i===5?'活動同行組':officeHeader(table.headers[i]))}</dt><dd>{row[i] || '—'}</dd></div>)}
                  </dl>}
                </td></tr>}
              </Fragment>
            })}
              {!matches.length && <tr><td colSpan={columnCount}>{query !== search ? tr("查詢中…") : tr("沒有符合的資料")}</td></tr>}</tbody>
        </AnnualTable></>}
      </>}
      </>}
    </div>
  </AdminSectionCard>
    {exportDialog}
    {!table && !busy && fallback}
  </>
}

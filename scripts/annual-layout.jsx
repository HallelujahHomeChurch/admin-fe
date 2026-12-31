import {Button} from '@hallelujahhomechurch/ui'
import {ArrowLeft} from 'lucide-react'
import {createRoot} from 'react-dom/client'
import '../src/styles/admin-tokens.css'
import '../src/index.css'
import '../src/styles/admin-patterns.css'
import '@hallelujahhomechurch/ui/styles.css'
import '../src/features/registration/registration.css'
import '../src/pages/operations/annual-matrix.css'
import '../src/pages/operations/office-sort.css'
import '../src/pages/operations/fees/fees.css'
import {AnnualOffice} from '../src/pages/operations/AnnualOffice'
import {AdminHeaderContext} from '../src/components/admin-header-context'
import {AnnualWorkspace} from '../src/pages/operations/annual-context'
import {TicketDesk} from '../src/pages/operations/TicketDesk'
import {AnnualFeeGate} from "../src/pages/operations/fees/AnnualFeeGate"
import {FeeEntry,FeeReturn} from "../src/pages/operations/fees/entry"
import {WindowOfficeTables} from '../src/pages/operations/WindowOfficeTables'
import {WindowDesk} from '../src/pages/operations/WindowDesk'
import {ItineraryDesk} from '../src/pages/operations/ItineraryDesk'
import {RegistrationWindows} from "../src/pages/operations/RegistrationWindows"
import {TicketReport} from "../src/pages/operations/TicketReport"
import {useContext} from "react"
import {createPortal} from "react-dom"
import {fixture} from '../src/pages/operations/fees/fixture.test-data'
const uid=()=>crypto.randomUUID(),noop=()=>{},verify=f=>f()
const n=41
document.documentElement.lang='zh-Hant'
const event={eventId:uid(),eventVersion:uid(),authorityId:uid(),title:'2027 年會',annual:true,endsAt:new Date(Date.now()+86400000).toISOString(),officeTables:true,liveCount:n,globalAdmin:true,paused:false,ticketRegistrationEnabled:true,ticketDeskEnabled:true,itineraryEnabled:true}
const rows=Array.from({length:n},(_,i)=>[(i+1).toString(16).padStart(8,'0').toUpperCase()+'-01','測試'+(i+1),'已核准',(i+1)%8?'請辦公室協助訂票':'自行安排','',...Array(5).fill('-'),'1990-05-12','-','-','-'])
rows[1][1]='歐陽小明'
rows[2][1]=rows[22][1]='測試同名'
const refs=Object.fromEntries(rows.map(([c])=>[c,{entryId:c.slice(0,8).toLowerCase()+'-'+uid().slice(9),subjectId:uid()}]))
const table={...event,view:'roster',headers:['報名編號','姓名','報名狀態','購票方式','目前補件狀態','家庭同行','首次參加','手機','Email','性別','生日','送件時間（台灣）','報名時回答（護照效期）','報名時回答（英文姓名）'],rows,participantRefs:refs,batchId:uid(),until:new Date(Date.now()+600000).toISOString()}
const group={id:uid(),version:uid(),name:'一組',flight:{outFlight:'CI123',outDate:'2027-02-03',outRoute:'TPE → KUL',outTime:'08:15',outZone:'Asia/Taipei',backFlight:'CI124',backDate:'2027-02-09',backRoute:'KUL → TPE',backTime:'14:30',backZone:'Asia/Kuala_Lumpur'},default:true}
const flightSegments=[{id:uid(),direction:'back',flight:'CI124',default:true,route:'KUL-TPE',airline:'中華航空',date:'2027-02-09',time:'14:00',zone:'Asia/Kuala_Lumpur'}]
const desk={...event,flightSegments,usedSegments:[flightSegments[0].id],flightChangesEnabled:true,flightGroups:[group],ticketRevision:uid(),flightRevision:uid(),batchId:uid(),until:table.until,rows:rows.map(([code,name])=>({code,name,englishName:'TEST NAME',mine:false,state:'ready',purchaseBasis:'basis',flightGroup:group,groups:[]}))}
function journey([code],i){
 const bought=i%3===1, draft=i%3===2
 return {...refs[code],code,mode:'office',revision:uid(),progress:bought?'purchased':draft?'booking':'pending',
 canRegister:!bought,canEdit:bought,hasDraft:draft,editable:false,sharedPurchase:bought,out:bought,back:bought,
 legs:bought?['out','back'].map((direction,j)=>({direction,flight:j?'CI124':'CI123',office:true,purchaseDate:'2026-12-24',date:j?'2027-02-09':'2027-02-03',amount:10000,platform:'測試',bookingCode:'DEMO01',payer:'office'})):[]}
}
const list=new Promise(resolve=>{window.releaseList=()=>resolve(desk)})
const flights=new Promise(resolve=>{window.releaseFlights=()=>resolve({kind:'flightSettings',eventId:event.eventId,eventVersion:event.eventVersion,
  until:desk.until,flightChangesEnabled:true,flightSegments,flightGroups:[group]})})
window.ticketReads=[]
const api={officeView:async body=>{
 if(body.ticketDesk){
   const {action}=body.ticketDesk
   window.ticketReads.push(action)
   if(action==='flightSettings')return flights
   if(action==='list'){
     if(location.search==='?recovery'&&window.ticketReads.filter(a=>a==='list').length===1){
       await list
       throw Object.assign(new Error('synthetic outage'),{status:503})
     }
     return list
   }
   throw Error('Unexpected ticket command')
 }
 return {...event,until:table.until,rows:rows.map(journey)}},desk:async({entryId})=>({total:1,rows:[{entryId,entryVersion:uid(),state:'confirmed',mode:'live',participants:[{position:1,state:'reapply_pending',subjectId:refs[rows[0][0]].subjectId,revision:uid()}]}]}),overseas:async({Action})=>{
 if(Action!=='passportList')return []
 const result=rows.map(r=>r[1])
 return result.map((Name,i)=>({Code:rows[i][0],Entry:refs[rows[i][0]].entryId,Subject:refs[rows[i][0]].subjectId,Name,Group:'00000000-0000-0000-0000-000000000000',Revision:uid(),PassportMode:'event',PassportUntil:event.endsAt,CanRead:true,Status:'missing'}))
}}
const view=fixture().view
view.rows=rows.map(([code])=>({...view.rows[1],code,fee:3000,balance:4000}))
view.totals={...view.totals,people:n,office:n,gross:1000*n,fees:3000*n}
view.entries=[{action:'deposit',code:rows[0][0],ref:'T-0001',date:'2026-01-01',amount:200,method:'cash'}]
view.operationIds=[uid()]
view.canExport=true
const scope={...event,expiresAt:view.expiresAt}
api.query=async body=>{
 if(!body.annualSettlement)return {annualFees:true,rows:[event]}
 if(!body.eventId)return {items:[scope]}
 const result=structuredClone(view)
 if(body.previewVoid)result.voidPreview={ref:body.previewVoid,balances:Object.fromEntries(view.rows.map((r,i)=>[r.code,i===0?4200:r.balance]))}
 return result
}
window.mockAuth={profile:{id:uid(),roles:['admin'],annualDesk:true,permissions:[]},status:'authenticated',authorizationStatus:'available',api:{registrationOffice:{challenge:async()=>uid()}},operationsApi:{windows:api}}
const slots={leading:document.createElement('div'),center:document.createElement('div'),search:document.createElement('div')}
for(const [k,el] of Object.entries(slots))el.className='admin-header-'+k
const tabs=document.createElement('div')
tabs.className='annual-header-tabs'
const add=slot=>el=>{el?.appendChild(slot)}
const client={}, memory={}
function Office(){
 const fees=useContext(FeeEntry),back=useContext(FeeReturn)
 return <AnnualWorkspace.Provider value={{tabs,initialTab:back?.tab,fees:t=>fees(event,t,true),billingEvent:event,openSettings:noop}}>
 {createPortal(<><Button variant="ghost" aria-label="返回排程"><ArrowLeft size={20} aria-hidden/></Button><h1 className="admin-header-workspace-title">{event.title}</h1></>,slots.leading)}
 {createPortal(<div ref={add(tabs)}/>,slots.center)}
 <section className="page-stack admin-editor-page registration-roster registration-window-desk annual-window annual-window--header-integrated">
 <div className="admin-editor-page__body">
 <div className="registration-office sentry-block"><AnnualOffice table={table} documents globalAdmin itinerary={{api,event}} ticketDesk={()=><TicketDesk api={api} event={event} back={noop} allowExport/>}
 workbook={{download:noop}} overseas={{api:{overseas:async()=>[]},event:event.eventId,version:event.eventVersion}} verify={verify} original={noop} resolve={noop} reviewRooms={noop} hide={noop} position={{}}/></div>
 </div></section>
 </AnnualWorkspace.Provider>
}
function Subject(){
 const mode=location.search
 if(mode.startsWith('?late')){
   const empty=mode==='?late-empty'
   const current={...event,liveCount:empty?0:n,boundAnnualOffice:true,canManageLateRegistration:mode!=='?late-denied',
     opensAt:'2019-01-01T00:00:00Z',closesAt:'2020-01-01T00:00:00Z',endsAt:'2099-04-09T00:00:00Z',supplementUntil:'2099-02-01T00:00:00Z'}
   const lateApi={...api,query:async()=>({rows:[current]}),desk:async()=>({total:0,rows:[]}),
     officeView:async q=>q.view==='roster'?table:api.officeView(q),
     agent:async()=>({lateRows:[]})}
   return <WindowDesk event={current} grants={{logistics:true,documents:true}} back={noop} api={lateApi}/>
 }
 if(mode==='?review'){
   const records=rows.map(()=>({entryId:uid(),entryVersion:uid(),submittedAt:'2026-12-21T02:00:00Z',state:'pending',mode:'live',answers:[]}))
   const desk=async({page,size})=>({total:n,rows:records.slice((page-1)*size,page*size)})
   return <WindowDesk event={{...event,boundAnnualOffice:true}} grants={{}} back={noop} api={{...api,desk}}/>
 }
 if(mode==='?missing'){
   const officeView=async()=>({...event,view:'missing',until:table.until,headers:['編號','姓名','電話','Email','缺件','補件','核對'],
     rows:rows.map(([code,name])=>[code,name,'—','—','效期','待補件','未核對'])})
   return <section className="registration-roster registration-window-desk annual-window"><WindowOfficeTables annual event={event} eventId={event.eventId}
     eventVersion={event.eventVersion} binding={{authorityId:event.authorityId}} grants={{logistics:true,documents:true}}
     api={{...api,officeView}} onRevoked={noop} onDecided={noop}/></section>
 }
 if(mode==='?itinerary')return <section className="annual-window"><ItineraryDesk table={table} event={event} api={api} filter="all" guests={[]}/></section>
 if(mode==='?schedule'){
   const query=async()=>({rows:rows.map(([code],i)=>({...event,eventId:uid(),title:'年會 '+code,phase:'open',
     opensAt:'2026-12-01T00:00:00Z',closesAt:'2027-01-01T00:00:00Z',liveCount:i}))})
   return <RegistrationWindows api={{query}} grants={{}} events={[]} back={noop}/>
 }
 if(mode==='?report'){
   const lines=rows.map(([code])=>({code,leg:'both',amount:1000}))
   return <TicketReport rows={desk.rows} purchases={[{order:'O-1',ref:'T-1',payer:'office',amount:1000*n,date:'2026-12-01',lines}]} back={noop} download={noop}/>
 }
 return <AnnualFeeGate client={client} memory={memory}><Office/></AnnualFeeGate>
}
export default function Screen(){return <div className="admin-shell">
 <aside className="sidebar"><strong>年會作業</strong></aside>
 <div className="admin-content"><header className="account-header"><div style={{display:'contents'}} ref={add(slots.leading)}/><div style={{display:'contents'}} ref={add(slots.center)}/><div className="admin-header-trailing" ref={add(slots.search)}/></header>
 <main className="workspace"><AdminHeaderContext.Provider value={slots}><Subject/></AdminHeaderContext.Provider></main>
 </div></div>}
createRoot(document.getElementById('root')).render(<Screen/>)

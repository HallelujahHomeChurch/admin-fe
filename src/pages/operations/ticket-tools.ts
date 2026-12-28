import { legs } from './fees/ledger'
import {progressLabels, type TicketProgress} from './ticket-progress'
import { passportNameParts } from './passport-name'
import type { Group } from './Affiliation'
export const states={ready:'待購票',assigned:'待購票',issued:'已購票',blocked:'需處理'}
export type Passenger={ticketProgress?:TicketProgress;registrationManaged?:boolean;itineraryReview?:boolean;passportCorrected?:boolean;purchaseBasis?:string;canRecheck?:boolean;canVerifyFlight?:boolean;flightGroup?:GroupFlight;flightLocked?:boolean;code:string;name:string;englishName?:string;passportSurname?:string;passportGivenNames?:string;passportNameBlank?:string;passportDocument?:string;bookingNamePending?:boolean;canConfirmBookingName?:boolean;groups?:Group[];age?:number;state:keyof typeof states;bookingState?:'assigned'|'issued';mine:boolean;handler?:string;paid?:boolean;changed?:boolean}
import type { GroupFlight } from './ticket-flight'
import type { Purchase } from './TicketPurchase'
// Keep the follow-up flag visible alongside the recorded booking progress.
export function ticketProgress(row:Passenger,tr:(s:string)=>string=s=>s){
  if(row.ticketProgress) {
    const progress=tr(progressLabels[row.ticketProgress])
    return [progress, row.passportCorrected && tr('護照已更正'), (row.state==='blocked'||row.itineraryReview) && tr('需處理')].filter(Boolean).join(' · ')
  }
  const status=tr(row.bookingNamePending&&row.state!=='issued'?'待出票方確認填法':states[row.state])
  if(row.state!=='blocked'||(row.bookingState!=='assigned'&&row.bookingState!=='issued'))return status
  return tr(states[row.bookingState])+' · '+status
}

export function legStatus(segments:string[],tr:(s:string)=>string=s=>s){
  if(!segments.length)return
  if(segments.every(l=>l==='out'))return tr('已購去程')
  if(segments.every(l=>l==='back'))return tr('已購回程')
}
export function worksheetStatus(r:Passenger,count:number,tr:(s:string)=>string=s=>s){
  if(r.ticketProgress)return ticketProgress(r,tr)
  if(r.state==='ready'&&!r.flightGroup)return tr('待安排航班')
  if(r.state==='assigned'&&r.paid&&count)return tr('已登記，待完成')
  return ticketProgress(r,tr)
}

export function passengerPassportParts(r:Passenger){
  return passportNameParts({surname:r.passportSurname,givenNames:r.passportGivenNames,blank:r.passportNameBlank})
}

export function passengerPassportName(r:Passenger){
  const parts=passengerPassportParts(r)
  return parts ? [parts.surname,parts.givenNames].filter(Boolean).join(' ') : r.englishName
}

// Keep identifiers as text and only the amount numeric for spreadsheet totals.
export function ticketSheet(items:Purchase[],people:Passenger[]=[]){
  const byCode=new Map(people.map(r=>[r.code,r]))
  const rows=[['姓名','家族','家園','兒童年齡','訂單進度','金額','護照英文姓名（目前）','購票日期','訂單編號','電子機票編號','航空公司訂位代號（PNR）','交易碼','內部訂單','交易日','付款人','報名編號','航段','護照英文姓','護照英文名'],
    ...items.flatMap(p=>p.lines.map(l=>{
      const r=byCode.get(l.code)
      const groups=r?.groups??[]
      const parts=r&&passengerPassportParts(r)
      return [r?.name,groups.map(g=>g.family||'—').join('、'),groups.map(g=>g.home||'—').join('、'),
        r?.age!==undefined&&r.age>=0&&r.age<18?String(r.age):'',r?ticketProgress(r):'未知',String(l.amount),
        r&&passengerPassportName(r),p.purchaseDate??p.date,p.platformOrder,l.ticketNumber,l.bookingCode||p.bookingCode,
        p.ref,p.order,p.date,p.payer,l.code,legs[l.leg],parts?.surname,parts?.givenNames]
    }))]
  return spreadsheet('票務對帳',rows)
}

type TicketNote={code:string;worksheet?:boolean;text:string}
export function workSheet(items:Purchase[],people:Passenger[],notes:TicketNote[]){
  const byCode=new Map<string,{purchase:Purchase;line:Purchase['lines'][number]}[]>()
  for(const purchase of items)for(const line of purchase.lines){
    const entries=byCode.get(line.code)??[]
    entries.push({purchase,line})
    byCode.set(line.code,entries)
  }
  const latest=new Map<string,string>()
  for(const n of notes)if(n.worksheet&&!latest.has(n.code))latest.set(n.code,n.text)
  const data=people.map(r=>{
    const entries=byCode.get(r.code)??[]
    const parts=passengerPassportParts(r)
    function joined(value:(p:Purchase,l:Purchase['lines'][number])=>string|undefined){
      return entries.map(({purchase:p,line:l})=>(entries.length>1||l.leg!=='both'?legs[l.leg]+' ':'')+(value(p,l)||'—')).join(' ／ ')
    }
    const segmentProgress=r.state==='issued'?legStatus(entries.map(e=>e.line.leg)):undefined
    const overall=worksheetStatus(r,entries.length)
    const progress=r.ticketProgress?[overall,segmentProgress].filter(Boolean).join(' · '):segmentProgress??overall
    return [r.name+' · '+r.code,...(['family','home'] as const).map(k=>r.groups?.map(g=>g[k]||'—').join('、')),
      r.age!==undefined&&r.age>=0&&r.age<18?String(r.age):'',progress,
      entries.length?String(entries.reduce((a,e)=>a+e.line.amount,0)):'',passengerPassportName(r),
      joined(p=>p.purchaseDate||p.date),joined(p=>p.platformOrder),joined((_,l)=>l.ticketNumber),
      joined((p,l)=>l.bookingCode||p.bookingCode),latest.get(r.code),parts?.surname,parts?.givenNames]
  })
  return spreadsheet('機票工作表',[['姓名','家族','家園','兒童年齡','訂單進度','金額','護照英文姓名（目前）','購票日期','訂單編號','電子機票編號','航空公司訂位代號（PNR）','票務備註','護照英文姓','護照英文名'],...data])
}
export function spreadsheet(name:string,rows:(string|undefined)[][],amountColumn=5){
  const content=rows.map((row,index)=>'<Row>'+row.map((v,column)=>{
    const type=index>0&&column===amountColumn&&/^\d+$/.test(v??'')?'Number':'String'
    return '<Cell><Data ss:Type="'+type+'">'+(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</Data></Cell>'
  }).join('')+'</Row>').join('')
  return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="'+name+'"><Table>'+content+'</Table></Worksheet></Workbook>'
}
export function downloadTickets(items:Purchase[],people:Passenger[],until:string,worksheetNotes?:TicketNote[]){
  downloadSheet(worksheetNotes?'機票工作表':'票務對帳',worksheetNotes?workSheet(items,people,worksheetNotes):ticketSheet(items,people),until)
}
export function downloadSheet(name:string,xml:string,until:string){
  if(document.hidden||!(Date.parse(until)>Date.now()))return
  const link=document.createElement('a')
  const url=URL.createObjectURL(new Blob([xml],{type:'application/xml'}))
  try{link.href=url;link.download=name+'.xml';link.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
}

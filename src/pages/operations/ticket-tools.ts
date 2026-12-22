import { legs } from './fees/ledger'
import type { Group } from './Affiliation'
export const states={ready:'待訂票',assigned:'訂票中',issued:'已出票',blocked:'需處理'}
export type Passenger={canRecheck?:boolean;canVerifyFlight?:boolean;followAt?:string;flightGroup?:GroupFlight;flightLocked?:boolean;code:string;name:string;englishName?:string;groups?:Group[];age?:number;state:keyof typeof states;bookingState?:'assigned'|'issued';mine:boolean;handler?:string;paid?:boolean;changed?:boolean}
import type { GroupFlight } from './ticket-flight'
import type { Purchase } from './TicketPurchase'
// Keep the follow-up flag visible alongside the recorded booking progress.
export function ticketProgress(row:Passenger,tr:(s:string)=>string=s=>s){
  const status=tr(states[row.state])
  if(row.state!=='blocked'||(row.bookingState!=='assigned'&&row.bookingState!=='issued'))return status
  return tr(states[row.bookingState])+' · '+status
}

export function worksheetStatus(r:Passenger,count:number,missingTicket:boolean,tr:(s:string)=>string=s=>s){
  if(r.state==='ready'&&!r.flightGroup)return tr('待安排航班')
  if(r.state==='assigned'&&r.paid&&count)return tr('已登記，待完成')
  if(r.state==='issued'&&missingTicket)return tr('待補票號')
  return ticketProgress(r,tr)
}

// Keep identifiers as text and only the amount numeric for spreadsheet totals.
export function ticketSheet(items:Purchase[],people:Passenger[]=[]){
  const byCode=new Map(people.map(r=>[r.code,r]))
  const rows=[['姓名','家族','家園','兒童年齡','訂單進度','金額','護照英文姓名（目前）','購票日期','訂單編號','電子機票票號','訂位代號','交易碼','內部訂單','交易日','付款人','報名編號','航段'],
    ...items.flatMap(p=>p.lines.map(l=>{
      const r=byCode.get(l.code)
      const groups=r?.groups??[]
      return [r?.name,groups.map(g=>g.family||'—').join('、'),groups.map(g=>g.home||'—').join('、'),
        r?.age!==undefined&&r.age>=0&&r.age<18?String(r.age):'',r?ticketProgress(r):'未知',String(l.amount),
        r?.englishName,p.purchaseDate??p.date,p.platformOrder,l.ticketNumber,l.bookingCode||p.bookingCode,
        p.ref,p.order,p.date,p.payer,l.code,legs[l.leg]]
    }))]
  return spreadsheet('票務對帳',rows)
}

type TicketNote={code:string;audience:string;text:string}
export function workSheet(items:Purchase[],people:Passenger[],notes:TicketNote[]){
  const byCode=new Map<string,{purchase:Purchase;line:Purchase['lines'][number]}[]>()
  for(const purchase of items)for(const line of purchase.lines){
    const entries=byCode.get(line.code)??[]
    entries.push({purchase,line})
    byCode.set(line.code,entries)
  }
  const latest=new Map<string,string>()
  for(const n of notes)if(n.audience==='ticket'&&!latest.has(n.code))latest.set(n.code,n.text)
  const data=people.map(r=>{
    const entries=byCode.get(r.code)??[]
    function joined(value:(p:Purchase,l:Purchase['lines'][number])=>string|undefined){
      return entries.map(({purchase:p,line:l})=>(entries.length>1?legs[l.leg]+' ':'')+(value(p,l)||'—')).join(' ／ ')
    }
    return [r.name+' · '+r.code,...(['family','home'] as const).map(k=>r.groups?.map(g=>g[k]||'—').join('、')),
      r.age!==undefined&&r.age>=0&&r.age<18?String(r.age):'',worksheetStatus(r,entries.length,entries.some(e=>!e.line.ticketNumber)),
      entries.length?String(entries.reduce((a,e)=>a+e.line.amount,0)):'',r.englishName,
      joined(p=>p.purchaseDate||p.date),joined(p=>p.platformOrder),joined((_,l)=>l.ticketNumber),
      joined((p,l)=>l.bookingCode||p.bookingCode),latest.get(r.code)]
  })
  return spreadsheet('訂票工作表',[['姓名','家族','家園','兒童年齡','訂單進度','金額','護照英文姓名（目前）','購票日期','訂單編號','電子機票票號','訂位代號','票務備註'],...data])
}
function spreadsheet(name:string,rows:(string|undefined)[][]){
  const content=rows.map((row,index)=>'<Row>'+row.map((v,column)=>{
    const type=index>0&&column===5&&/^\d+$/.test(v??'')?'Number':'String'
    return '<Cell><Data ss:Type="'+type+'">'+(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</Data></Cell>'
  }).join('')+'</Row>').join('')
  return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="'+name+'"><Table>'+content+'</Table></Worksheet></Workbook>'
}
export function downloadTickets(items:Purchase[],people:Passenger[],until:string,worksheetNotes?:TicketNote[]){
  if(document.hidden||!(Date.parse(until)>Date.now()))return
  const link=document.createElement('a')
  const url=URL.createObjectURL(new Blob([worksheetNotes?workSheet(items,people,worksheetNotes):ticketSheet(items,people)],{type:'application/xml'}))
  try{link.href=url;link.download=worksheetNotes?'訂票工作表.xml':'票務對帳.xml';link.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
}

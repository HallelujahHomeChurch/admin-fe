import { legs } from './fees/ledger'
import type { Group } from './Affiliation'
export const states={ready:'待訂票',assigned:'訂票中',issued:'已出票',blocked:'需處理'}
export type Passenger={code:string;name:string;englishName?:string;groups?:Group[];age?:number;state:keyof typeof states;bookingState?:'assigned'|'issued';mine:boolean;handler?:string;paid?:boolean;changed?:boolean}
import type { AnnualEvent } from './EditDeadline'
import type { Purchase } from './TicketPurchase'
// Keep the follow-up flag visible alongside the recorded booking progress.
export function ticketProgress(row:Passenger,tr:(s:string)=>string=s=>s){
  const status=tr(states[row.state])
  if(row.state!=='blocked'||(row.bookingState!=='assigned'&&row.bookingState!=='issued'))return status
  return tr(states[row.bookingState])+' · '+status
}

export function ticketOnly(event:AnnualEvent){
  return !event.globalAdmin&&!event.eventAdmin&&'ticketOperator' in event&&event.ticketOperator===true
}

// Keep identifiers as text and only the amount numeric for spreadsheet totals.
export function ticketSheet(items:Purchase[],people:Passenger[]=[]){
  const byCode=new Map(people.map(r=>[r.code,r]))
  const rows=[['姓名','家族','家園','兒童年齡','訂單進度','金額','英文名字','購票日期','訂單編號','電子機票票號','訂位代號','交易碼','內部訂單','交易日','付款人','報名編號','航段'],
    ...items.flatMap(p=>p.lines.map(l=>{
      const r=byCode.get(l.code)
      const groups=r?.groups??[]
      return [r?.name,groups.map(g=>g.family||'—').join('、'),groups.map(g=>g.home||'—').join('、'),
        r?.age!==undefined&&r.age>=0&&r.age<18?String(r.age):'',r?ticketProgress(r):'未知',String(l.amount),
        r?.englishName,p.purchaseDate??p.date,p.platformOrder,l.ticketNumber,l.bookingCode||p.bookingCode,
        p.ref,p.order,p.date,p.payer,l.code,legs[l.leg]]
    }))]
  const content=rows.map((row,index)=>'<Row>'+row.map((v,column)=>{
    const type=index>0&&column===5&&/^\d+$/.test(v??'')?'Number':'String'
    return '<Cell><Data ss:Type="'+type+'">'+(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</Data></Cell>'
  }).join('')+'</Row>').join('')
  return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="票務對帳"><Table>'+content+'</Table></Worksheet></Workbook>'
}
export function downloadTickets(items:Purchase[],people:Passenger[],until:string){
  if(document.hidden||!(Date.parse(until)>Date.now()))return
  const link=document.createElement('a')
  const url=URL.createObjectURL(new Blob([ticketSheet(items,people)],{type:'application/xml'}))
  try{link.href=url;link.download='票務對帳.xml';link.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
}

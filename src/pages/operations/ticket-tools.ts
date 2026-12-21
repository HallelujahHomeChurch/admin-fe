import type { AnnualEvent } from './EditDeadline'
import type { Purchase } from './TicketPurchase'
export function ticketOnly(event:AnnualEvent){
  return !event.globalAdmin&&!event.eventAdmin&&'ticketOperator' in event&&event.ticketOperator===true
}

// SpreadsheetML explicit string cells retain leading zeros and never create formulas.
export function ticketSheet(items:Purchase[]){
  const rows=[['交易','內部訂單','交易日','購票日','付款人','平台訂單','報名編號','航段','分攤金額','訂位代號','票號'],
    ...items.flatMap(p=>p.lines.map(l=>[p.ref,p.order,p.date,p.purchaseDate,p.payer,p.platformOrder,l.code,l.leg,String(l.amount),l.bookingCode||p.bookingCode,l.ticketNumber]))]
  const content=rows.map(row=>'<Row>'+row.map(v=>'<Cell><Data ss:Type="String">'+(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</Data></Cell>').join('')+'</Row>').join('')
  return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="票務對帳"><Table>'+content+'</Table></Worksheet></Workbook>'
}
export function downloadTickets(items:Purchase[],until:string){
  if(document.hidden||!(Date.parse(until)>Date.now()))return
  const link=document.createElement('a')
  const url=URL.createObjectURL(new Blob([ticketSheet(items)],{type:'application/xml'}))
  try{link.href=url;link.download='票務對帳.xml';link.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
}

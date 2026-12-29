import { documentReady, matchesFilter, type OfficeTable } from './office-rows'
import {progressLabels} from './ticket-progress'

const contactChoices = new Set(['有特殊情況，希望另行聯絡','從海外飛行（請洽辦公室）','特殊狀況者（請洽辦公室）'])

// Only current review and delivery fields count. Columns 12 and 13 are the
// applicant's historical answers, never evidence of document verification.
export function classify(t:OfficeTable, r:string[]) {
  const [code,,state,flight,check]=r
  const progress=t.participantRefs?.[code]?.ticketProgress
  const stay=t.stays?.[code]
  const changed=!!t.deliveryChanged?.includes(code)
  const closed=state==='已取消'||state==='已退回'
  const record=t.officeCases?.[code]
  const independent=record?.kind==='contact'&&record.outcome==='independent'
  const contact=state==='已核准'&&!t.flightRequests?.[code]&&!independent&&(record?.kind==='contact'||contactChoices.has(flight))
  const reasons=t.documentTasks?.[code]
  const review=!closed&&matchesFilter(t,r,'待核對')
  const missing=matchesFilter(t,r,'待補件') || matchesFilter(t,r,'待補照片')
  const confirmContact=check==='待確認聯絡方式'||reasons?.includes('contact')
  const returned=check==='已退件待補正'||reasons?.includes('returned')
  const waiting=!closed&&!!(missing||confirmContact||returned)
  const restricted=check.includes('資格待確認')||check.includes('暫停')
  const follow=t.tracking?.[code]
  const eligible=(!progress || progress==='pending') && state==='已核准' && documentReady(check) && !review && !waiting &&
    !follow && !record && !t.flightRequests?.[code] && flight==='請辦公室協助訂票'
  const ready=eligible&&!changed
  // A previously downloaded file can remain stale after the new document was checked.
  // Only a fresh ticket batch can confirm a new assignment is still available.
  const recheck=eligible&&changed
  const issued=check.startsWith('已出票')
  // The original issued-ticket reminder and a platform enquiry have different lifetimes.
  const resolved=issued&&follow?.outcome==='resolved'
  const chase=!resolved&&(changed||check.includes('需追蹤')||!!t.flightRequests?.[code])
  const trackable=check==='已出票，需追蹤'&&!!follow&&!resolved
  const tasks:string[]=[]
  if (review) tasks.push('待同工核對')
  if (!closed && missing) tasks.push('待補護照資料')
  if (!closed && confirmContact) tasks.push('待確認聯絡方式')
  if (!closed && returned) tasks.push('已退件待補正')
  if (!closed && matchesFilter(t,r,'待審')) tasks.push('待審核異動')
  if (restricted) tasks.push('暫停或資格待確認')
  if (contact) tasks.push('待聯絡')
  if (record?.kind==='order'&&record.outcome&&!issued) tasks.push('查原訂單')
  if (chase) tasks.push('待追蹤異動')
  const booked=progress ? progress!=='pending' : /^已(交辦|出票)/.test(check)
  const ticket=progress ? progressLabels[progress] : issued?'已購票':booked?'訂票中':independent?'已確認自行安排':ready?'待購票':review?'待同工核對':check==='待補件'?'待補護照資料':check==='不適用'?flight:check
  return {tasks,code,contact,follow,stay,changed,closed,chase,review,ready,recheck,waiting,attention:tasks.length>0,ticket,booked,restricted,issued,record,trackable}
}

// A preliminary count for the authorised roster only. No document assertion,
// provider calls, record updates or per-person export.
export function previewAlignment(t:OfficeTable) {
  if(t.view!=='roster') throw Error('請先讀取名單')
  const counts={'訂票中或已購票':0,'資料齊備':0,'自行安排':0,'需補件':0,'候選，待驗證':0,'其他例外':0}
  const orders=new Set<string>()
  let people=0,unknown=false
  for(const row of t.rows) {
    if(row[2]!=='已核准') continue
    people++
    const {stay,ready,waiting,chase,review,booked}=classify(t,row)
    if(stay) orders.add(stay.entryId)
    else unknown=true
    if(booked) counts['訂票中或已購票']++
    else if(chase||contactChoices.has(row[3])||!stay) counts['其他例外']++
    else if(ready) counts['資料齊備']++
    else if(row[4]==='不適用') counts['自行安排']++
    else if(waiting) counts['需補件']++
    else if(review && row[0].endsWith('-01') && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(row[11]) &&
      row[11]<'2026-12-20 13:21:18' && row[3]==='請辦公室協助訂票' && row[4]==='資料已齊，待同工核對') counts['候選，待驗證']++
    else counts['其他例外']++
  }
  return {people,orders:unknown?undefined:orders.size,counts}
}

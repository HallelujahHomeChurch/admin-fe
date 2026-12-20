import { matchesFilter, type OfficeTable } from './office-rows'

// Only current review and delivery fields count. Columns 12 and 13 are the
// applicant's historical answers, never evidence of document verification.
export function classify(t:OfficeTable, r:string[]) {
  const [code,,state,flight,check]=r
  const stay=t.stays?.[code]
  const changed=!!t.deliveryChanged?.includes(code)
  const closed=state==='已取消'||state==='已退回'
  const contact=!closed&&flight==='有特殊情況，希望另行聯絡'
  const chase=changed||check.includes('需追蹤')||!!t.flightRequests?.[code]
  const review=matchesFilter(t,r,'待核對')
  const ready=state==='已核准' && check==='已核對' && !chase && flight==='請辦公室協助訂票'
  const waiting=['待補件','待確認聯絡方式','已退件待補正'].includes(check)
  const restricted=check.includes('資格待確認')||check.includes('暫停')
  const follow=t.tracking?.[code]
  // The server returns an outcome only for the current trackingVersion.
  const resolved=follow?.outcome==='resolved'
  const deferred=!!follow?.followAt&&Date.parse(follow.followAt)>Date.now()
  const followDue=!!follow?.followAt&&Date.parse(follow.followAt)<=Date.now()
  const attention=restricted||followDue||(chase||contact)&&!deferred&&!resolved||!closed&&(review||matchesFilter(t,r,'待審'))
  const tasks:string[]=[]
  if (!closed && review) tasks.push('待同工核對')
  if (!closed && waiting) tasks.push(check==='待補件'?'待補護照資料':check)
  if (!closed && matchesFilter(t,r,'待審')) tasks.push('待審核異動')
  if (restricted) tasks.push('暫停或資格待確認')
  if (followDue || contact&&!deferred&&!resolved) tasks.push('待聯絡')
  if (chase&&!deferred&&!resolved) tasks.push('待追蹤異動')
  const ticket=ready?'可交辦':review?'待核對':check==='不適用'?flight:check
  return {tasks,code,contact,follow,stay,changed,closed,chase,review,ready,waiting,attention,ticket}
}

// A preliminary count for the authorised roster only. No document assertion,
// provider calls, record updates or per-person export.
export function previewAlignment(t:OfficeTable) {
  if(t.view!=='roster') throw Error('請先讀取名單')
  const counts={'已交辦或出票':0,'已核對':0,'自行安排':0,'需補件':0,'候選，待驗證':0,'其他例外':0}
  const orders=new Set<string>()
  let people=0,unknown=false
  for(const row of t.rows) {
    if(row[2]!=='已核准') continue
    people++
    const {stay,ready,waiting,chase,contact,review}=classify(t,row)
    if(stay) orders.add(stay.entryId)
    else unknown=true
    if(/^已(交辦|出票)/.test(row[4])) counts['已交辦或出票']++
    else if(chase||contact||!stay) counts['其他例外']++
    else if(ready) counts['已核對']++
    else if(row[4]==='不適用') counts['自行安排']++
    else if(waiting) counts['需補件']++
    else if(review && row[0].endsWith('-01') && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(row[11]) &&
      row[11]<'2026-12-20 13:21:18' && row[3]==='請辦公室協助訂票' && row[4]==='資料已齊，待同工核對') counts['候選，待驗證']++
    else counts['其他例外']++
  }
  return {people,orders:unknown?undefined:orders.size,counts}
}

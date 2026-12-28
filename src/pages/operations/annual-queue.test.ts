import { it,expect } from 'vitest'
import { classify,previewAlignment } from './annual-queue'
import { validTotals } from './AlignmentPreview'
import type { OfficeTable } from './office-rows'

function example(){
  const row=['12345678-01','測試','已核准','請辦公室協助訂票','資料已齊，待同工核對','','','','','','','2026-12-20 13:21:17','已確認','已確認']
  const table={view:'roster',rows:[row],stays:{[row[0]]:{choice:'office',entryId:'12345678-1234-4567-8123-123456789012'}}} as OfficeTable
  return {table,row}
}
it('separates preliminary counts from validated evidence and does not mutate rows',()=>{
  const {table,row}=example()
  const before=JSON.stringify(table)
  expect(previewAlignment(table).counts['候選，待驗證']).toBe(1)
  expect(classify(table,row).ready).toBe(false)
  expect(JSON.stringify(table)).toBe(before)
  row[11]='2026-12-20 13:21:18'
  expect(previewAlignment(table).counts['候選，待驗證']).toBe(0)
  row[11]='2026-12-20 13:21:17'
  table.deliveryChanged=[row[0]]
  expect(previewAlignment(table).counts['候選，待驗證']).toBe(0)
})
it('does not drop open cancellations or count them as confirmed candidates',()=>{
  const {table,row}=example()
  row[2]='取消待審'
  expect(classify(table,row)).toMatchObject({attention:true,closed:false})
  expect(previewAlignment(table).people).toBe(0)
})
it('checks a newer document only when stale delivery is the sole ticket issue',()=>{
  const {table,row}=example()
  const code=row[0]
  table.deliveryChanged=[code]
  row[4]='已核對'
  expect(classify(table,row)).toMatchObject({ready:false,recheck:true,chase:true})
  expect(previewAlignment(table).counts['其他例外']).toBe(1)
  expect(classify({...table,flightRequests:{[code]:'變更'}},row).recheck).toBe(false)
  expect(classify({...table,documentTasks:{[code]:['contact']}},row).recheck).toBe(false)
  expect(classify({...table,officeCases:{[code]:{kind:'order',version:crypto.randomUUID()}}},row).recheck).toBe(false)
  expect(classify({...table,tracking:{[code]:{recipient:'合成',bookingId:'b',revision:'r',trackingVersion:'t'}}},row).recheck).toBe(false)
  for (const state of ['已交辦','已交辦，需追蹤','已出票','待補件','資料已齊，待同工核對']){
    row[4]=state
    expect(classify(table,row).recheck).toBe(false)
  }
})
it('rejects partial and inconsistent totals',()=>{
  const totals={people:5,orders:4,assigned:1,confirmed:1,eligible:1,independent:1,exceptions:0,missing:1}
  expect(validTotals(totals)).toBe(true)
  expect(validTotals({...totals,orders:6})).toBe(false)
  expect(validTotals({...totals,eligible:0})).toBe(false)
})

it('keeps cancelled bookings visible despite a future legacy reminder',()=>{
  const {table,row}=example()
  row[2]='已取消'
  row[4]='已出票，需追蹤'
  expect(classify(table,row)).toMatchObject({attention:true,chase:true,closed:true})
  const record={bookingId:'a',trackingVersion:'v',revision:'r',recipient:'測試',outcome:'office' as const,followAt:new Date(Date.now()+60000).toISOString()}
  table.tracking={[row[0]]:record}
  expect(classify(table,row).attention).toBe(true)
  record.followAt=new Date(Date.now()-60000).toISOString()
  expect(classify(table,row).attention).toBe(true)
})

it('clears issued warnings after resolution and reopens when evidence changes',()=>{
  const {table,row}=example()
  row[4]='已出票，需追蹤'
  const record={bookingId:'b',trackingVersion:'v',revision:'r',recipient:'測試'}
  table.tracking={[row[0]]:{...record,outcome:'resolved'}}
  expect(classify(table,row)).toMatchObject({attention:false,chase:false,ticket:'已購票'})
  table.tracking[row[0]]={...record,trackingVersion:'next'}
  expect(classify(table,row).attention).toBe(true)
})

it('separates requests for special contact from independent travel',()=>{
  const {table,row}=example()
  row[3]='有特殊情況，希望另行聯絡'
  row[4]='不適用'
  expect(classify(table,row)).toMatchObject({attention:true,contact:true,ready:false})
  expect(previewAlignment(table).counts).toMatchObject({'其他例外':1,'自行安排':0})
  row[3]='自行購票或有特殊情況'
  expect(classify(table,row)).toMatchObject({attention:false,contact:false})
  expect(previewAlignment(table).counts['自行安排']).toBe(1)
})

it('distinguishes approval from several simultaneous tasks and preserves closed tracking',()=>{
  const {table,row}=example()
  expect(classify(table,row).tasks).toEqual(['待同工核對'])
  row[4]='待補件'
  table.stays![row[0]].pending={choice:'family'}
  expect(classify(table,row).tasks).toEqual(['待補護照資料','待審核異動'])
  row[4]='待確認聯絡方式'
  expect(classify(table,row).tasks).not.toContain('待補護照資料')
  row[2]='已取消'
  row[4]='已交辦，需追蹤'
  expect(classify(table,row).tasks).toEqual(['待追蹤異動'])
})

it('retains every independent document task when a flight is assigned or issued',()=>{
  const {table,row}=example()
  row[4]='已出票，需追蹤'
  table.tracking={[row[0]]:{bookingId:'b',trackingVersion:'v',revision:'r',recipient:'測試',outcome:'resolved'}}
  table.documentTasks={[row[0]]:['review','contact']}
  expect(classify(table,row)).toMatchObject({ticket:'已購票',ready:false,attention:true,tasks:['待同工核對','待確認聯絡方式']})
  table.documentTasks[row[0]]=['returned','missing']
  expect(classify(table,row).tasks).toEqual(['待補護照資料','已退件待補正'])
  row[4]='已核對'
  expect(classify(table,row).ready).toBe(false)
  row[2]='已取消'
  expect(classify(table,row).tasks).toEqual([])
})

it.each(['從海外飛行（請洽辦公室）','特殊狀況者（請洽辦公室）'])('keeps %s in the staff contact queue',flight=>{
  const {table,row}=example()
  row[3]=flight
  row[4]='不適用'
  expect(classify(table,row)).toMatchObject({contact:true,ready:false,tasks:['待聯絡']})
  expect(previewAlignment(table).counts['自行安排']).toBe(0)
  row[2]='已取消'
  expect(classify(table,row).tasks).toEqual([])
})

it('separates scheduled follow-ups and completed contact from a change of delegation',()=>{
  const {table,row}=example()
  const id=row[0]
  row[3]='從海外飛行（請洽辦公室）'
  row[4]='不適用'
  const version=crypto.randomUUID()
  table.officeCases={[id]:{kind:'contact',version,outcome:'member',followAt:new Date(Date.now()+3600000).toISOString()}}
  expect(classify(table,row)).toMatchObject({tasks:['待聯絡'],ready:false})
  table.officeCases[id].followAt=new Date(Date.now()-60000).toISOString()
  expect(classify(table,row).tasks).toEqual(['待聯絡'])
  table.officeCases[id]={kind:'contact',version,outcome:'independent'}
  expect(classify(table,row)).toMatchObject({ticket:'已確認自行安排',ready:false,tasks:[]})
  expect(row[3]).toBe('從海外飛行（請洽辦公室）')
  expect(previewAlignment(table).counts['其他例外']).toBe(1)
})
it.each(['已核對','資料齊備'])('allows complete delegated bookings without a second review (%s)',status=>{
  const {table,row}=example()
  row[4]=status
  expect(classify(table,row)).toMatchObject({ready:true,attention:false,ticket:'待購票'})
  expect(previewAlignment(table).counts['資料齊備']).toBe(1)
  table.documentTasks={[row[0]]:['returned']}
  expect(classify(table,row)).toMatchObject({ready:false,attention:true})
  table.documentTasks={}
  table.deliveryChanged=[row[0]]
  expect(classify(table,row)).toMatchObject({ready:false,chase:true})
})

it('uses completed modern ticket progress even when legacy status still says ready', () => {
  const code='ABCDEF12-01'
  const row=[code,'Demo','已核准','請辦公室協助訂票','資料已齊，待同工核對']
  const table={view:'roster',rows:[row],participantRefs:{[code]:{entryId:crypto.randomUUID(),subjectId:crypto.randomUUID(),ticketProgress:'purchased'}}} as unknown as OfficeTable
  expect(classify(table,row)).toMatchObject({ticket:'已完成登記',booked:true,ready:false,recheck:false})
})

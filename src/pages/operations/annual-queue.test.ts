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
it('rejects partial and inconsistent totals',()=>{
  const totals={people:5,orders:4,assigned:1,confirmed:1,eligible:1,independent:1,exceptions:0,missing:1}
  expect(validTotals(totals)).toBe(true)
  expect(validTotals({...totals,orders:6})).toBe(false)
  expect(validTotals({...totals,eligible:0})).toBe(false)
})

it('keeps cancelled bookings visible and reopens a reminder on its due date',()=>{
  const {table,row}=example()
  row[2]='已取消'
  row[4]='已出票，需追蹤'
  expect(classify(table,row)).toMatchObject({attention:true,chase:true,closed:true})
  const record={bookingId:'a',trackingVersion:'v',revision:'r',recipient:'測試',outcome:'office' as const,followAt:new Date(Date.now()+60000).toISOString()}
  table.tracking={[row[0]]:record}
  expect(classify(table,row).attention).toBe(false)
  record.followAt=new Date(Date.now()-60000).toISOString()
  expect(classify(table,row).attention).toBe(true)
})

it('keeps issued warnings searchable after resolution and reopens when evidence changes',()=>{
  const {table,row}=example()
  row[4]='已出票，需追蹤'
  const record={bookingId:'b',trackingVersion:'v',revision:'r',recipient:'測試'}
  table.tracking={[row[0]]:{...record,outcome:'resolved'}}
  expect(classify(table,row)).toMatchObject({attention:false,chase:true,ticket:row[4]})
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

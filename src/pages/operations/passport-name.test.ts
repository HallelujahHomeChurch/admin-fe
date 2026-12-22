import {it,expect} from 'vitest'
import {ticketRow,ticketTable,ticketColumns,passportName,verifiedTicketRow} from './passport-name'
import {ticketSheet,workSheet,type Passenger} from './ticket-tools'

it('preserves document text, only composing complete legacy pairs',()=>{
  const old={Family:'DE LA CRUZ',Given:'JUAN'}
  expect(passportName(old)).toBe('DE LA CRUZ JUAN')
  expect(passportName({...old,Given:''})).toBe('')
  expect(passportName({...old,PassportName:'JUAN DE LA CRUZ'})).toBe('JUAN DE LA CRUZ')
  expect(passportName({Family:'',Given:'',PassportName:'SUKARNO'})).toBe('SUKARNO')
})
it('matches the exact legacy joined name without inferring missing parts',()=>{
  const row=['A','Guest',' DE LA ',' CRUZ-JR ','2000-01-01','女','TW','001','TW','2030-05-05','phone','email','已出票']
  expect(verifiedTicketRow(row,'DE LA   CRUZ-JR')[2]).toBe('DE LA   CRUZ-JR')
  expect(()=>verifiedTicketRow(row,'DE LA CRUZ-JR')).toThrow()
  row[3]='—'
  expect(()=>verifiedTicketRow(row,'DE LA  —')).toThrow()
})
it('normalizes the previous ticket columns without moving identity or status',()=>{
  const row=['A','Guest','LIN','YI-EN','2000-01-01','女','TW','001','TW','2030-05-05','phone','email','已出票']
  const headers=[...ticketColumns.slice(0,2),'護照英文姓','護照英文名',...ticketColumns.slice(3)]
  const next=ticketTable({headers,rows:[row]})
  expect(next.rows[0]).toEqual(['A','Guest','LIN YI-EN',...row.slice(4)])
  expect(ticketTable(next)).toEqual(next)
  expect(()=>ticketTable({headers:headers.reverse(),rows:[row]})).toThrow()
  expect(()=>ticketRow(row.slice(0,10))).toThrow()
  expect(()=>ticketRow([...row.slice(0,3),'',...row.slice(4)])).toThrow()
})
it.each(['SUKARNO','LIN, YI-EN','A & B'])('exports current passport text once in both XML sheets for %s',englishName=>{
  const people:Passenger[]=[{code:'A',name:'Guest',englishName,state:'issued',mine:true}]
  const purchases=[{ref:'T-0001',order:'O-0001',date:'2026-01-01',payer:'office',amount:100,lines:[{code:'A',leg:'both' as const,amount:100}]}]
  for (const xml of [ticketSheet(purchases,people),workSheet(purchases,people,[])]) {
    expect(xml).toContain('護照英文姓名（目前）')
    expect(xml.split('>'+englishName.replaceAll('&','&amp;')+'</Data>')).toHaveLength(2)
  }
})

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
const detail=(...parts:string[])=>['A','Guest',...parts,'2000-01-01','女','TW','001','TW','2030-05-05','phone','email','已出票']
it('matches complete legacy parts exactly, including internal spacing',()=>{
  const row=detail('DE  LA','CRUZ-JR')
  expect(verifiedTicketRow(row,'DE  LA CRUZ-JR').row[2]).toBe('DE  LA CRUZ-JR')
  expect(()=>verifiedTicketRow(row,'DE LA CRUZ-JR')).toThrow()
  const part='界'.repeat(128)
  expect(verifiedTicketRow(detail(part,part),part+' '+part).row[2]).toBe(part+' '+part)
  for(const invalid of ['—',' NAME','NAME ',part+'A']){
    expect(()=>verifiedTicketRow(detail('QA',invalid),'QA '+invalid.trim())).toThrow()
    expect(()=>verifiedTicketRow(detail(invalid,'QA'),invalid.trim()+' QA')).toThrow()
  }
})
it('keeps joiners, punctuation, mononyms and 257 Unicode code points intact',()=>{
  for(const name of ['QA\u200cNAME','QA\u200dNAME','LEE A/L TEST','SUKARNO',"O'BRIEN-WU,  X",'界'.repeat(257),'𠮷'.repeat(257)]){
    expect(verifiedTicketRow(detail(name),name).row[2]).toBe(name)
  }
  const name='𠮷'.repeat(257)
  const parts={surname:'',givenNames:name,blank:'family'}
  expect(verifiedTicketRow(detail(name),name,parts)).toEqual({row:detail(name),parts})
  const tooLong=name+'X'
  expect(()=>verifiedTicketRow(detail(tooLong),tooLong,{...parts,givenNames:tooLong})).toThrow()
})
it('rejects unrepresentable or overlong names even when both sources agree',()=>{
  for(const name of ['', '—',' A','A\u3000','QA\nNAME','QA\u202eNAME','A\u200b','A\ufffe','A\uffff','A\ud800','_x0041_','A_XabCd_','界'.repeat(258),'𠮷'.repeat(258)]){
    expect(()=>verifiedTicketRow(detail(name),name)).toThrow()
  }
})
it('normalizes the previous ticket columns without moving identity or status',()=>{
  const row=['A','Guest','LIN','YI-EN','2000-01-01','女','TW','001','TW','2030-05-05','phone','email','已出票']
  const headers=[...ticketColumns.slice(0,2),'護照英文姓','護照英文名',...ticketColumns.slice(3)]
  const next=ticketTable({headers,rows:[row]})
  expect(next.rows[0]).toEqual(['A','Guest','LIN YI-EN',...row.slice(4)])
  expect(next.passportNames.A).toEqual({surname:'LIN',givenNames:'YI-EN'})
  expect(ticketTable(next)).toEqual(next)
  expect(()=>ticketTable({headers:headers.reverse(),rows:[row]})).toThrow()
  expect(()=>ticketRow(row.slice(0,10))).toThrow()
  expect(()=>ticketRow([...row.slice(0,3),'',...row.slice(4)])).toThrow()
})
it('verifies name components without englishName and rejects matching text with different boundaries',()=>{
  const parts={surname:'DE  LA',givenNames:'CRUZ JR'}
  expect(verifiedTicketRow(detail(''),undefined,parts)).toEqual({row:detail('DE  LA CRUZ JR'),parts})
  expect(()=>verifiedTicketRow(detail('DE  LA CRUZ','JR'),undefined,parts)).toThrow()
  expect(()=>verifiedTicketRow(detail('DE  LA CRUZ JR'),undefined,{surname:'DE  LA'})).toThrow()
})
it.each(['SUKARNO','LIN, YI-EN','A & B'])('exports current passport text once in both XML sheets for %s',englishName=>{
  const people:Passenger[]=[{code:'A',name:'Guest',englishName,state:'issued',mine:true}]
  const purchases=[{ref:'T-0001',order:'O-0001',date:'2026-01-01',payer:'office',amount:100,lines:[{code:'A',leg:'both' as const,amount:100}]}]
  for (const xml of [ticketSheet(purchases,people),workSheet(purchases,people,[])]) {
    expect(xml).toContain('護照英文姓名（目前）')
    expect(xml.split('>'+englishName.replaceAll('&','&amp;')+'</Data>')).toHaveLength(2)
  }
})
it('exports the full spelling and both parts when the legacy name is absent',()=>{
  const people:Passenger[]=[{code:'A',name:'Guest',passportSurname:'DE LA',passportGivenNames:'CRUZ',state:'issued',mine:true}]
  const purchases=[{ref:'T-0001',order:'O-0001',date:'2026-01-01',payer:'office',amount:100,lines:[{code:'A',leg:'both' as const,amount:100}]}]
  for(const xml of [ticketSheet(purchases,people),workSheet(purchases,people,[])]){
    for(const value of ['護照英文姓','護照英文名','DE LA CRUZ','DE LA','CRUZ'])
      expect(xml).toContain('>'+value+'</Data>')
  }
})

import {expect,it} from 'vitest'
import type {Command} from './ledger'
import {fixture} from './fixture.test-data'
import {checkAgainst} from './transactions'
import {ticketHistory} from './ticketHistory'

it('keeps different payers on one order distinct, including a partial party refund and a reversed change refund',()=>{
  const {view,people:[a,b]}=fixture()
  const commands:Command[]=[...view.entries]
  function add(action:'buy'|'change'|'return',ref:string,amount:number,original?:string,payer?:string){
    commands.push({action,ref,amount,original,payer,date:'2026-01-02',order:action==='buy'?'O-0001':undefined,
      lines:[{leg:'both',code:a,amount}]})
  }
  add('buy','T-0002',500,undefined,'P-0001')
  add('change','T-0003',300,'T-0001','office')
  add('return','T-0004',200,'T-0003')
  add('return','T-0005',1000,'T-0001')
  const {totals,receipts}=ticketHistory(commands)
  expect(receipts[1]).toMatchObject({action:'return',order:'O-0001',payer:'office'})
  expect(totals.get(a)?.amount).toBe(600)
  expect(totals.get(a)?.paid).toEqual(new Map([[a,0],['P-0001',500],['office',100]]))
  expect(totals.get(b)?.amount).toBe(1000)
  commands.push({action:'void',original:'T-0004',reason:'mistake'})
  expect(ticketHistory(commands).totals.get(a)?.amount).toBe(800)
  add('return','T-0006',300,'T-0003')
  add('return','T-0007',500,'T-0002')
  const returned=ticketHistory(commands)
  expect(returned.totals.get(a)?.amount).toBe(0)
  expect(returned.totals.get(a)?.entries).toHaveLength(7)
  expect(returned.totals.get(b)?.amount).toBe(1000)
  expect(returned.receipts.find(r=>r.ref==='T-0004')?.voided).toBe(true)
  add('return','T-0008',1,'T-0003')
  expect(()=>ticketHistory(commands)).toThrow()
})

it('rejects incomplete records instead of reporting a passenger as unpaid',()=>{
  const {view}=fixture()
  const [buy]=view.entries
  for(const invalid of [{lines:undefined},{payer:undefined},{amount:123},{date:undefined},{order:undefined},
    {lines:[buy.lines![0],buy.lines![0]]},{action:'return' as const,original:'T-5555'}]){
    expect(()=>ticketHistory([{...buy,...invalid}])).toThrow()
  }
  expect(()=>ticketHistory([buy,buy])).toThrow()
})

it('checks other payments on a split order before repeating an adjustment or platform return',()=>{
  const {view,people:[a,b]}=fixture()
  const [first]=view.entries
  const line={code:a,leg:'both' as const,amount:90}
  for (const action of ['return','change'] as const) {
    const {receipts}=ticketHistory([first,
      {...first,ref:'T-0002',payer:b},
      {action,ref:'T-0003',original:first.ref,payer:action==='change'?a:undefined,date:first.date,amount:90,lines:[line]}])
    expect(checkAgainst(receipts,action,'','T-0002',[line]).map(r=>r.ref)).toEqual(['T-0003'])
    expect(checkAgainst(receipts,action,'','T-0002',[{...line,code:b}])).toEqual([])
  }
})

import type { Row, View } from './ledger'

export function fixture() {
  const scope={eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID(),title:'合成年會',expiresAt:new Date(Date.now()+600000).toISOString()}
  const people=['ABCD1234-01','ABCD1234-02','FFAA0003-01']
  const rows=people.map<Row>((code,index)=>({
    code, mode:index===2?'independent':'office', booking:index===2?'none':'issued', self:index!==1,
    fee:0,other:0,received:0,advanced:index?0:2000,share:index===2?0:1000,personal:0,collected:0,refunded:0,
    balance:[-1000,1000,0][index],notified:false,
  }))
  const view:View={
    status:'draft',rows,version:crypto.randomUUID(),expiresAt:scope.expiresAt,
    totals:{people:3,office:2,orders:1,charges:1,refunds:0,other:0,fees:0,received:0,gross:2000,returned:0},
    entries:[{action:'buy',ref:'T-0001',order:'O-0001',payer:people[0],date:'2025-01-01',amount:2000,
      lines:people.slice(0,2).map(code=>({code,leg:'both',amount:1000}))}],
    blockers:[],operationIds:[crypto.randomUUID()],
  }
  return {scope,view,people}
}

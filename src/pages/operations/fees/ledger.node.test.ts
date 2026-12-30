import { it, expect } from 'vitest'
import { createOperationsClient, createRegistrationWindowsClient } from '@hallelujahhomechurch/operations-client'
import { voidPreview, ledger, readScopes, mayWrite, type Command } from './ledger'
import { originals, feeCSV } from './statement'
import { fixture } from './fixture.test-data'
import { registrationGrants } from '../registration-finance'

it('passes the new branch through the published SDK with the action-specific routes',async()=>{
  const {scope,view,people}=fixture()
  const calls:{url:string;body:unknown}[]=[]
  const options={baseUrl:'https://synthetic.invalid',getAccessToken:async()=>'synthetic',refreshAfterUnauthorized:async()=>null,
    fetcher:async(input:RequestInfo|URL)=>{
      const request=new Request(input)
      const body=await request.json()
      calls.push({url:new URL(request.url).pathname,body})
      expect(request.method).toBe('POST')
      if (body.command) {
        view.entries.push(body.command)
        view.operationIds.push(body.operationId)
        view.version=crypto.randomUUID()
      }
      return Response.json(request.url.includes('windows/query')?{items:[scope]}:view)
    }}
  const api=createRegistrationWindowsClient(options).admin
  const client=createOperationsClient(options)
  const signal=new AbortController().signal
  expect(await readScopes(api,signal)).toEqual([scope])
  expect(await ledger(client,scope,signal)).toEqual(view)
  expect(calls[0].body).toEqual({annualSettlement:true})
  expect(calls[1].body).toEqual({annualSettlement:true,eventVersion:scope.eventVersion})
  for(const action of ['publish','notify','remind','read'] as const) {
    const write={operationId:crypto.randomUUID(),version:view.version,command:{action}}
    await expect(ledger(client,scope,signal,write)).rejects.toThrow('Unsupported annual fee action')
    await expect(ledger(client,{...scope,authorityId:crypto.randomUUID()},signal,write,api)).rejects.toThrow('Unsupported annual fee action')
  }
  expect(calls).toHaveLength(2)
  const deposit:Command={action:'deposit',code:people[0],date:'2026-01-01',method:'cash',ref:'T-0002',amount:500}
  const commands:Command[]=[{action:'fee',code:people[0],amount:0,other:0},deposit,
    {...deposit,action:'withdraw',ref:'T-0003',original:'T-0002'}]
  for (const command of commands) {
    const write={command,operationId:crypto.randomUUID(),version:view.version}
    const result=await ledger(client,scope,signal,write)
    expect(result.entries.at(-1)).toEqual(command)
    expect(calls.at(-1)?.body).toEqual({...write,annualSettlement:true,eventVersion:scope.eventVersion})
  }
  expect(calls.slice(1).map(c=>c.url)).toEqual(['query','assess','collect','reverse'].map(path=>
    '/api/admin/operations/registrations/events/'+scope.eventId+'/fees/'+path))
})

it('requires explicit finance and task grants and never treats a wildcard as a grant',()=>{
  const grants=(...keys:string[])=>registrationGrants(['*',...keys.map(k=>'operations:registrations:'+k)])
  expect(mayWrite('buy',grants('finance','collect'))).toBe(false)
  expect(mayWrite('buy',grants('manage','collect'))).toBe(false)
  expect(mayWrite('notify',grants('manage','finance','notify'))).toBe(false)
  expect(mayWrite('publish',grants('manage','finance','collect'))).toBe(false)
  for(const action of ['publish','notify','remind','read'] as const) expect(mayWrite(action,grants('manage','finance','collect','notify'))).toBe(false)
  expect(mayWrite('refund',grants('manage','finance','collect'))).toBe(false)
  expect(mayWrite('return',grants('manage','finance','refund'))).toBe(true)
  expect(mayWrite('read',grants('manage','finance','collect','notify'))).toBe(false)
})

it('tracks partial platform returns, deposits and dependent reversals by original reference and leg',()=>{
  const {view,people}=fixture()
  const entries:Command[]=[...view.entries,
    {action:'return',ref:'T-0002',original:'T-0001',amount:1200,lines:[
      {code:people[0],leg:'both',amount:1000},{code:people[1],leg:'both',amount:200}]},
    {action:'deposit',ref:'T-0003',code:people[1],amount:500},
    {action:'withdraw',ref:'T-0004',original:'T-0003',code:people[1],amount:300}]
  expect(originals(entries,'return')[0].lines).toEqual([{code:people[1],leg:'both',amount:800}])
  expect(originals(entries,'withdraw')[0].amount).toBe(200)
  expect(originals(entries,'void').map(e=>e.ref)).toEqual(['T-0002','T-0004'])
  entries.push({action:'void',original:'T-0002',reason:'mistake'})
  expect(originals(entries,'change')[0].lines).toEqual(view.entries[0].lines)
  expect(originals(entries,'void').map(e=>e.ref)).toEqual(['T-0001','T-0004'])
})

it('exports only approved figures and codes, omits hidden metadata and withholds blocked balances',()=>{
  const {view}=fixture()
  Object.assign(view.rows[0],{name:'合成姓名',passport:'合成證件'})
  const csv=feeCSV(view)
  expect(csv).toContain('T-0001')
  expect(csv).toContain('"-1000"')
  expect(csv).not.toMatch(/合成姓名|合成證件/)
  expect(feeCSV({...view,blockers:['待核對']})).not.toContain('"-1000"')
})

it.each([false,true])('uses the published window client for the bound office and never retries a denied decision, assigned %s',async assigned=>{
  const {scope,view}=fixture()
  const binding={authorityId:crypto.randomUUID(),...assigned?{assignmentId:crypto.randomUUID()}:{}}
  const calls:{path:string; body:unknown}[]=[]
  let deny=false
  const options={baseUrl:'https://synthetic.invalid',getAccessToken:async()=>'synthetic',refreshAfterUnauthorized:async()=>'other',
    fetcher:async(input:RequestInfo|URL)=>{
      const req=new Request(input)
      const body=await req.json()
      calls.push({path:new URL(req.url).pathname,body})
      if (!body.eventId) return Response.json({items:[deny?scope:{...scope,...binding}]})
      if(body.previewVoid)return Response.json({...view,voidPreview:{ref:body.previewVoid,balances:Object.fromEntries(view.rows.map(row=>[row.code,0]))}})
      if(body.command) {
        if(deny) return Response.json({error:'forbidden'},{status:401})
        view.version=crypto.randomUUID()
        view.entries.push(body.command)
        view.operationIds.push(body.operationId)
      }
      return Response.json(view)
    }}
  const api=createRegistrationWindowsClient(options).admin
  const client=createOperationsClient(options)
  const signal=new AbortController().signal
  const [bound]=await readScopes(api,signal,true)
  await ledger(client,bound,signal,undefined,api)
  const balances=await voidPreview(client,bound,view.version,api)('T-0001',signal)
  expect(balances?.[view.rows[0].code]).toBe(0)
  const write={operationId:crypto.randomUUID(),version:view.version,command:{action:'payer' as const,code:'P-0001'}}
  await ledger(client,bound,signal,write,api)
  deny=true
  await expect(ledger(client,bound,signal,write,api)).rejects.toMatchObject({status:401})
  await expect(readScopes(api,signal,true)).rejects.toThrow()
  const marker={annualSettlement:true,office:true}
  const request={...marker,...binding,eventId:scope.eventId,eventVersion:scope.eventVersion}
  expect(calls.map(c=>c.path)).toEqual(['query','query','query','decide','decide','query'].map(p=>'/api/admin/operations/registrations/windows/'+p))
  expect(calls.map(c=>c.body)).toEqual([marker,request,{...request,previewVoid:'T-0001'},{...request,...write},{...request,...write},marker])
})

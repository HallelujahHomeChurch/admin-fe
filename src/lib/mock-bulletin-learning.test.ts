import {expect,it} from 'vitest'
import type {BulletinLearningRuleDetail} from '@hallelujahhomechurch/hhc-web-client'
import {createMockBulletinLearning} from './mock-bulletin-learning'

const value:BulletinLearningRuleDetail={rule:{signature:'a'.repeat(64),version:2,status:'active',kind:'sermon',title:'信息',speaker:'講員',confirmedIssues:2,conflicted:false},revisions:[],examples:[]}
it('keeps CAS controls, immutable returned history and isolated local fixtures',async()=>{
 const api=createMockBulletinLearning([value])
 const before=await api.getBulletinLearningRule(value.rule.signature)
 const next=await api.setBulletinLearningRuleEnabled(value.rule.signature,2,false)
 expect(next.status).toBe('disabled');expect(next.version).toBe(3)
 expect(before.rule.status).toBe('active');expect(value.rule.version).toBe(2)
 await expect(api.setBulletinLearningRuleEnabled(value.rule.signature,2,true)).rejects.toMatchObject({status:412})
 const enabled=await api.setBulletinLearningRuleEnabled(value.rule.signature,3,true)
 expect(enabled.status).toBe('active')
 expect((await api.getBulletinLearningRule(value.rule.signature)).revisions.map(value=>value.version)).toEqual([4,3])
 expect((await createMockBulletinLearning().listBulletinLearningRules()).items).toEqual([])
})
it.each([{confirmedIssues:1,conflicted:false},{confirmedIssues:2,conflicted:true}])('rejects unsafe enable even when the UI is bypassed',async limits=>{
 const api=createMockBulletinLearning([{...value,rule:{...value.rule,...limits,status:'disabled'}}])
 await expect(api.setBulletinLearningRuleEnabled(value.rule.signature,2,true)).rejects.toMatchObject({status:409})
})
it('uses stable bounded cursors and abortable reads',async()=>{
 const values=Array.from({length:51},(_,i)=>({...value,rule:{...value.rule,signature:i.toString(16).padStart(64,'0')}}))
 const api=createMockBulletinLearning(values),first=await api.listBulletinLearningRules()
 expect(first.items).toHaveLength(50);expect(first.nextCursor).toBe(values[49]!.rule.signature)
 expect((await api.listBulletinLearningRules(first.nextCursor)).items).toHaveLength(1)
 const controller=new AbortController();controller.abort()
 await expect(api.getBulletinLearningRule(value.rule.signature,controller.signal)).rejects.toMatchObject({name:'AbortError'})
})

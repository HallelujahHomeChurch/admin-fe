import type {BulletinLearningRuleDetail} from '@hallelujahhomechurch/hhc-web-client'
import type {CmsApi} from './cms-api'
import {CmsApiError} from './cms-api'

export function createMockBulletinLearning(initial:BulletinLearningRuleDetail[]=[]) {
 const rules=new Map(initial.map(value=>[value.rule.signature,structuredClone(value)]))
 const listBulletinLearningRules:CmsApi['listBulletinLearningRules']=async(cursor,signal)=>{
  signal?.throwIfAborted()
  const values=[...rules.values()].map(value=>value.rule).filter(value=>!cursor||value.signature>cursor).sort((a,b)=>a.signature.localeCompare(b.signature))
  return structuredClone({items:values.slice(0,50),...(values.length>50?{nextCursor:values[49]!.signature}:{})})
 }
 const getBulletinLearningRule:CmsApi['getBulletinLearningRule']=async(signature,signal)=>{
  signal?.throwIfAborted();const value=rules.get(signature)
  if(!value)throw new CmsApiError(404,'not_found','Not found')
  return structuredClone(value)
 }
 const setBulletinLearningRuleEnabled:CmsApi['setBulletinLearningRuleEnabled']=async(signature,version,enabled,signal)=>{
  signal?.throwIfAborted();const value=rules.get(signature)
  if(!value)throw new CmsApiError(404,'not_found','Not found')
  if(value.rule.version!==version)throw new CmsApiError(412,'precondition_failed','Reload')
  if(enabled&&(value.rule.conflicted||value.rule.confirmedIssues<2))throw new CmsApiError(409,'conflict','Unverified evidence')
  value.rule={...value.rule,version:version+1,status:enabled?'active':'disabled'}
  value.revisions.unshift({version:value.rule.version,status:value.rule.status,kind:value.rule.kind,createdBy:'local-demo',createdAt:new Date().toISOString()})
  return structuredClone(value.rule)
 }
 return {listBulletinLearningRules,getBulletinLearningRule,setBulletinLearningRuleEnabled}
}

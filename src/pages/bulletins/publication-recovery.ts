import type {OnlineBulletinRecoveryInput,OnlineBulletinRecoveryResult,OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
export type PendingPublicationRecovery=OnlineBulletinRecoveryInput&{accountId:string;issueId:string;documentId:string;sourceIdentity:string;onlineVersion:number;key:string}
const hash=/^[a-f0-9]{64}$/
export const recoveryStorageKey=(accountId:string,issueId:string)=>`hhc:publication-recovery:${JSON.stringify([accountId,issueId])}`
const sourceIdentity=(state:OnlineBulletinState)=>state.production?.sourceIdentity??state.local?.document.sourceAssetChecksum??''
export const publicationRecoveryViewScope=(state:OnlineBulletinState)=>JSON.stringify([state.issueId,state.series,state.contentLocale,state.documentId,state.canonicalVersion,state.local?.revision,sourceIdentity(state),state.local?.document.layoutManifest.layoutValidationHash])
export const publicationRecoveryScope=(state:OnlineBulletinState)=>JSON.stringify([state.issueId,state.series,state.contentLocale,state.documentId,state.canonicalVersion,state.version,state.local?.revision,sourceIdentity(state),state.local?.document.layoutManifest.layoutValidationHash])
export function canCapturePublicationRecovery(accountId:string,state:OnlineBulletinState){
 const proof=state.local?.document.layoutManifest.layoutValidationHash
 if(!accountId||state.contentLocale!=='zh-Hant'||state.capabilities?.qualifiedDraftRecovery!==true||!state.documentId||state.version<1||state.canonicalVersion<1||!state.local||!proof||!hash.test(proof)||state.layout?.status!=='ready'||state.pdfStatus!=='published'||state.incomingRevision!==null||state.publishedRevision===state.local.revision||state.local.reviewIssues.some(issue=>issue.blocking))return false
 return true
}
export function capturePublicationRecovery(accountId:string,state:OnlineBulletinState):PendingPublicationRecovery|null{
 if(!canCapturePublicationRecovery(accountId,state))return null
 const proof=state.local!.document.layoutManifest.layoutValidationHash!
 return {accountId,issueId:state.issueId,documentId:state.documentId,sourceIdentity:sourceIdentity(state),onlineVersion:state.version,canonicalVersion:state.canonicalVersion,revision:state.local!.revision,layoutValidationHash:proof,key:crypto.randomUUID()}
}
export function recoveryMatchesSource(pending:PendingPublicationRecovery,accountId:string,state:OnlineBulletinState){
 return recoveryBelongsToActorIssue(pending,accountId,state.issueId)&&pending.documentId===state.documentId&&pending.sourceIdentity===sourceIdentity(state)&&pending.canonicalVersion===state.canonicalVersion&&pending.revision===state.local?.revision&&pending.layoutValidationHash===state.local.document.layoutManifest.layoutValidationHash&&state.version===pending.onlineVersion
}
export function recoveryBelongsToActorIssue(pending:PendingPublicationRecovery,accountId:string,issueId:string){
 return pending.accountId===accountId&&pending.issueId===issueId
}
export function recoveryReceiptMatches(pending:PendingPublicationRecovery,result:OnlineBulletinRecoveryResult){
 const r=result.receipt,p=result.publication
 return Boolean(r&&p&&typeof result.replayed==='boolean'&&typeof r.id==='string'&&r.id.length>0&&typeof r.createdAt==='string'&&Number.isSafeInteger(p.version)&&p.version>0&&r.operationKey===pending.key&&r.documentId===pending.documentId&&r.revision===pending.revision&&r.canonicalVersion===pending.canonicalVersion&&r.onlineVersion===pending.onlineVersion&&r.layoutValidationHash===pending.layoutValidationHash&&r.outcome==='published'&&Number.isFinite(Date.parse(r.createdAt))&&p.documentId===pending.documentId&&p.revision===pending.revision&&p.version>=pending.onlineVersion)
}
export function readPublicationRecovery(accountId:string,issueId:string):PendingPublicationRecovery|'invalid'|null{
 try{
  const raw=sessionStorage.getItem(recoveryStorageKey(accountId,issueId));if(raw===null)return null
  const value:unknown=JSON.parse(raw)
  if(!value||typeof value!=='object')return 'invalid'
  const p=value as Record<string,unknown>
  const strings=['accountId','issueId','documentId','sourceIdentity','layoutValidationHash','key'] as const
  if(Object.keys(p).length!==9||strings.some(key=>typeof p[key]!=='string'||p[key].length<1||p[key].length>512)||p.accountId!==accountId||p.issueId!==issueId||typeof p.layoutValidationHash!=='string'||!hash.test(p.layoutValidationHash)||!['onlineVersion','canonicalVersion','revision'].every(key=>typeof p[key]==='number'&&Number.isSafeInteger(p[key])&&p[key]>0))return 'invalid'
  return {accountId,issueId,documentId:String(p.documentId),sourceIdentity:String(p.sourceIdentity),layoutValidationHash:p.layoutValidationHash,key:String(p.key),onlineVersion:Number(p.onlineVersion),canonicalVersion:Number(p.canonicalVersion),revision:Number(p.revision)}
 }catch{return 'invalid'}
}
export function storePublicationRecovery(pending:PendingPublicationRecovery){
 try{const raw=JSON.stringify(pending),key=recoveryStorageKey(pending.accountId,pending.issueId);sessionStorage.setItem(key,raw);return sessionStorage.getItem(key)===raw}catch{return false}
}
export function clearPublicationRecovery(accountId:string,issueId:string){try{sessionStorage.removeItem(recoveryStorageKey(accountId,issueId))}catch{/* A retained record keeps later recovery closed. */}}

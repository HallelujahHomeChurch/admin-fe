import type {CompleteBulletinUploadInput} from '../../lib/cms-api'

export type PendingBulletinUpload={accountId:string;issueId:string;assetId:string;version:number;input:CompleteBulletinUploadInput}
const key=(accountId:string,issueId:string)=>`hhc:pending-bulletin-upload:${JSON.stringify([accountId,issueId])}`
const text=(value:unknown)=>typeof value==='string'&&value.length<=4096
function valid(value:unknown):value is PendingBulletinUpload {
 if(!value||typeof value!=='object')return false
 const p=value as PendingBulletinUpload,i=p.input
 return text(p.accountId)&&Boolean(p.accountId)&&text(p.issueId)&&Boolean(p.issueId)&&text(p.assetId)&&Boolean(p.assetId)&&Number.isSafeInteger(p.version)&&p.version>0&&Boolean(i)&&i.series==='general'&&i.locale==='zh-Hant'&&text(i.title)&&text(i.subtitle)&&text(i.fileName)&&i.mimeType==='application/pdf'&&Number.isSafeInteger(i.sizeBytes)&&i.sizeBytes>0&&i.sizeBytes<=20*1024*1024&&typeof i.checksumSha256==='string'&&/^[a-f0-9]{64}$/.test(i.checksumSha256)&&i.autoPublish===true&&i.notifySubscribers===false
}
function requestMetadata(packet:PendingBulletinUpload):PendingBulletinUpload {
 const {accountId,issueId,assetId,version,input}=packet
 const {title,subtitle,fileName,mimeType,sizeBytes,checksumSha256}=input
 return {accountId,issueId,assetId,version,input:{series:'general',locale:'zh-Hant',title,subtitle,fileName,mimeType,sizeBytes,checksumSha256,autoPublish:true,notifySubscribers:false}}
}
export type PendingUploadLoad={kind:'absent'}|{kind:'unavailable'}|{kind:'pending';packet:PendingBulletinUpload}
export function loadPendingUpload(accountId:string,issueId:string):PendingUploadLoad {
 try{
  const raw=sessionStorage.getItem(key(accountId,issueId));if(raw===null)return {kind:'absent'}
  if(raw.length>32768)return {kind:'unavailable'}
  const value:unknown=JSON.parse(raw)
  return valid(value)&&value.accountId===accountId&&value.issueId===issueId?{kind:'pending',packet:requestMetadata(value)}:{kind:'unavailable'}
 }catch{return {kind:'unavailable'}}
}
export function readPendingUpload(accountId:string,issueId:string):PendingBulletinUpload|null {
 const loaded=loadPendingUpload(accountId,issueId)
 return loaded.kind==='pending'?loaded.packet:null
}
export function writePendingUpload(packet:PendingBulletinUpload):boolean {
 try{
  if(!valid(packet))return false
  // Only this typed request metadata is retained; no file bytes, token or grant.
  const raw=JSON.stringify(requestMetadata(packet))
  if(raw.length>32768)return false
  sessionStorage.setItem(key(packet.accountId,packet.issueId),raw)
  return sessionStorage.getItem(key(packet.accountId,packet.issueId))===raw
 }catch{return false}
}
export function clearPendingUpload(packet:PendingBulletinUpload){
 try{const current=readPendingUpload(packet.accountId,packet.issueId);if(current?.assetId===packet.assetId&&current.version===packet.version)sessionStorage.removeItem(key(packet.accountId,packet.issueId))}catch{/* Retain the in-memory fence if storage is unavailable. */}
}

const resetMarker=JSON.stringify({resetPending:true})
/** Explicit local reset only; retain a reload fence until fresh server reads finish. */
export function discardUnavailableUpload(accountId:string,issueId:string):boolean {
 try{
  if(loadPendingUpload(accountId,issueId).kind==='pending')return false
  sessionStorage.setItem(key(accountId,issueId),resetMarker)
  return sessionStorage.getItem(key(accountId,issueId))===resetMarker
 }catch{return false}
}

export function finishUnavailableUploadReset(accountId:string,issueId:string):boolean {
 try{
  if(sessionStorage.getItem(key(accountId,issueId))!==resetMarker)return false
  sessionStorage.removeItem(key(accountId,issueId))
  return sessionStorage.getItem(key(accountId,issueId))===null
 }catch{return false}
}

import type {BulletinPublicationUpdateInput} from '@hallelujahhomechurch/hhc-web-client'

export type PendingPublicationUpdate={accountId:string;issueId:string;version:number;key:string;input:BulletinPublicationUpdateInput}
const storageKey=(accountId:string,issueId:string)=>`hhc:bulletin-update:${JSON.stringify([accountId,issueId])}`
function valid(value:unknown):value is PendingPublicationUpdate {
 if(!value||typeof value!=='object')return false
 const p=value as PendingPublicationUpdate,i=p.input,m=i?.metadata
 if(!i||typeof i!=='object'||Array.isArray(i)||Object.keys(i).some(key=>!['metadata','action','commandToken'].includes(key)))return false
 if(i.action!==undefined&&i.action!=='publish'||i.action&&m||'metadata' in i&&!m)return false
 if((m||i.action)&&!(typeof i.commandToken==='string'&&/^[a-f0-9]{64}$/.test(i.commandToken)))return false
 return typeof p.accountId==='string'&&p.accountId.length>0&&p.accountId.length<=128&&typeof p.issueId==='string'&&p.issueId.length>0&&p.issueId.length<=128&&Number.isSafeInteger(p.version)&&p.version>0&&typeof p.key==='string'&&/^[\w-]{1,128}$/.test(p.key)&&Boolean(p.input)&&(!m||(Number.isSafeInteger(m.issueNumber)&&m.issueNumber>0&&typeof m.issueDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(m.issueDate)&&typeof m.title==='string'&&m.title.length>0&&[...m.title].length<=200&&typeof m.subtitle==='string'&&[...m.subtitle].length<=300))
}
export function readPublicationUpdate(accountId:string,issueId:string):PendingPublicationUpdate|null {
 try {
  const raw=sessionStorage.getItem(storageKey(accountId,issueId))
  if(!raw||raw.length>32768)return null
  const value:unknown=JSON.parse(raw)
  return valid(value)&&value.accountId===accountId&&value.issueId===issueId?value:null
 }catch{return null}
}
export function savePublicationUpdate(command:PendingPublicationUpdate):boolean {
 if(!valid(command))return false
 try {
  const existing=sessionStorage.getItem(storageKey(command.accountId,command.issueId))
  if(existing!==null&&readPublicationUpdate(command.accountId,command.issueId)?.key!==command.key)return false
  const raw=JSON.stringify(command)
  if(raw.length>32768)return false
  sessionStorage.setItem(storageKey(command.accountId,command.issueId),raw)
  return sessionStorage.getItem(storageKey(command.accountId,command.issueId))===raw
 }catch{return false}
}
export function clearPublicationUpdate(command:PendingPublicationUpdate):void {
 try {if(readPublicationUpdate(command.accountId,command.issueId)?.key===command.key)sessionStorage.removeItem(storageKey(command.accountId,command.issueId))}catch{/* A replay remains safe when storage cannot be cleared. */}
}

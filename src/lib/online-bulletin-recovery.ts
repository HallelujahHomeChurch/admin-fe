import {bulletinBlocks,type BulletinDocument} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinComponent} from '@hallelujahhomechurch/hhc-web-client'

export type OnlineRecovery={accountId:string;issueId:string;series:'general';contentLocale:'zh-Hant';revision:number;canonicalVersion:number;components:OnlineBulletinComponent[];baseComponents:OnlineBulletinComponent[]}
const prefix='hhc:online-recovery:'
const editionKey=(accountId:string,issueId:string)=>`${prefix}${encodeURIComponent(accountId)}:${encodeURIComponent(issueId)}:general:zh-Hant:`

function validComponents(value:unknown):value is OnlineBulletinComponent[] {
  if(!Array.isArray(value)||value.length>4096) return false
  try {
    if(!value.every(c=>c&&typeof c.id==='string'&&['cover','bodySection','hymnLyrics','backSummary','announcements','victoriesAndPrayers'].includes(c.type)))return false
    const blocks=bulletinBlocks({components:value} as BulletinDocument)
    return blocks.length<=50000&&blocks.every(({block})=>typeof block.id==='string'&&block.style&&['fontSize','lineHeight','indent','firstLineIndent','spaceBefore','spaceAfter'].every(key=>Number.isFinite(block.style[key as keyof typeof block.style]))&&Array.isArray(block.sentences)&&block.sentences.length<=50000&&block.sentences.every(s=>typeof s.id==='string'&&Array.isArray(s.spans)&&s.spans.length>0&&s.spans.every(span=>typeof span.text==='string'&&['body','scripture','emphasis','reference','foreignText','symbol'].includes(span.fontRole))))
  }catch{return false}
}

export function readOnlineRecovery(accountId:string,issueId:string):OnlineRecovery|null {
  try {
    const keyPrefix=editionKey(accountId,issueId)
    for(const key of Object.keys(localStorage).filter(key=>key.startsWith(keyPrefix)).reverse()) {
      const raw=localStorage.getItem(key)
      if(!raw||raw.length>8*1024*1024)continue
      const value=JSON.parse(raw) as OnlineRecovery
      if(value.accountId===accountId&&value.issueId===issueId&&value.series==='general'&&value.contentLocale==='zh-Hant'&&Number.isSafeInteger(value.revision)&&value.revision>0&&Number.isSafeInteger(value.canonicalVersion)&&value.canonicalVersion>0&&key===`${keyPrefix}${value.revision}`&&validComponents(value.components)&&validComponents(value.baseComponents))return value
    }
  }catch{ /* Corrupt or disabled browser storage never becomes editor state. */ }
  return null
}
export function writeOnlineRecovery(value:OnlineRecovery):boolean {
  try {
    const raw=JSON.stringify(value)
    if(raw.length>8*1024*1024)return false
    localStorage.setItem(`${editionKey(value.accountId,value.issueId)}${value.revision}`,raw)
    return true
  }catch{return false}
}
export function clearOnlineRecovery(accountId:string,issueId:string,revision:number) {
  try{localStorage.removeItem(`${editionKey(accountId,issueId)}${revision}`)}catch{/* Best effort on disabled storage. */}
}
export function syncOnlineRecoveryAccount(accountId:string|null) {
  try {
    const keep=accountId?`${prefix}${encodeURIComponent(accountId)}:`:null
    for(const key of Object.keys(localStorage))if(key.startsWith(prefix)&&(!keep||!key.startsWith(keep)))localStorage.removeItem(key)
  }catch{/* No recovery is offered when browser storage is unavailable. */}
}

import {bulletinBlocks,type BulletinDocument} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinComponent,OnlineBulletinComparison,OnlineBulletinCompareInput,OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'

export type RecoveryIdentity={accountId:string;issueId:string;series:'general';contentLocale:'zh-Hant'|'zh-Hans';documentId:string}
export type OnlineRecovery=RecoveryIdentity&{revision:number;canonicalVersion:number;components:OnlineBulletinComponent[];baseComponents:OnlineBulletinComponent[]}
const prefix='hhc:online-recovery:'
const editionKey=(scope:RecoveryIdentity)=>`${prefix}${[scope.accountId,scope.issueId,scope.series,scope.contentLocale,scope.documentId].map(encodeURIComponent).join(':')}:`
type CompareChoices=Record<string,NonNullable<OnlineBulletinCompareInput['choices']>[number]>

type ReviewEvidence=Pick<OnlineBulletinState,'canonicalVersion'|'local'>
function reviewEvidence(state:ReviewEvidence) {
  return JSON.stringify([state.canonicalVersion,state.local?.revision,state.local?.document.layoutManifest.layoutValidationHash,state.local?.reviewIssues])
}

// A browser-restored choice is never confirmation/publication authority. The
// server still checks the complete exact-version review and immutable proof.
export function readReviewRecovery(scope:RecoveryIdentity,state:ReviewEvidence):Set<string> {
  try {
    const raw=localStorage.getItem(`${editionKey(scope)}review`)
    if(!raw||raw.length>512*1024)return new Set()
    const value:unknown=JSON.parse(raw)
    if(!value||typeof value!=='object'||!('evidence' in value)||value.evidence!==reviewEvidence(state)||!('keys' in value)||!Array.isArray(value.keys)||value.keys.length>4096||!value.keys.every(key=>typeof key==='string'&&key.length<=4096))return new Set()
    return new Set(value.keys)
  }catch{return new Set()}
}

export function writeReviewRecovery(scope:RecoveryIdentity,state:ReviewEvidence,keys:Set<string>):boolean {
  try {
    if(!state.local||keys.size>4096)return false
    const raw=JSON.stringify({evidence:reviewEvidence(state),keys:[...keys]})
    if(raw.length>512*1024)return false
    localStorage.setItem(`${editionKey(scope)}review`,raw)
    return true
  }catch{return false}
}

export function writeComparisonRecovery(scope:RecoveryIdentity,comparison:OnlineBulletinComparison,choices:CompareChoices):boolean {
  try{
    if(comparison.documentId!==scope.documentId)return false
    const raw=JSON.stringify({comparison,choices})
    if(raw.length>8*1024*1024)return false
    localStorage.setItem(`${editionKey(scope)}comparison`,raw)
    return true
  }catch{return false}
}
export function readComparisonRecovery(scope:RecoveryIdentity,comparison:OnlineBulletinComparison):CompareChoices {
  try{
    if(comparison.documentId!==scope.documentId)return {}
    const raw=localStorage.getItem(`${editionKey(scope)}comparison`)
    if(!raw||raw.length>8*1024*1024)return {}
    const stored=JSON.parse(raw) as {comparison:unknown;choices:CompareChoices}
    // Decisions are valid only for the exact three-way inputs, never a newer revision.
    if(JSON.stringify(stored.comparison)!==JSON.stringify(comparison)||!stored.choices||Array.isArray(stored.choices)||typeof stored.choices!=='object')return {}
    for(const [key,choice] of Object.entries(stored.choices)){
      if(!choice||!comparison.units.some(unit=>key===`${unit.componentId}:${unit.blockId}`&&choice.componentId===unit.componentId&&choice.blockId===unit.blockId)||!['local','incoming','manual'].includes(choice.choice))return {}
      if(choice.choice==='manual'){
        const value=choice.value
        if(value===null)continue
        if(Array.isArray(value)){if(!value.every(id=>typeof id==='string')||new Set(value).size!==value.length)return {};continue}
        if(!value||typeof value!=='object')return {}
        if('sentences' in value){
          if(!validComponents([{id:'check',type:'bodySection',bodySection:{kind:'sermon',title:value,blocks:[]}}]))return {}
        }else if(!validComponents([value]))return {}
      }
    }
    return stored.choices
  }catch{return {}}
}
export function clearComparisonRecovery(scope:RecoveryIdentity) {
  try{localStorage.removeItem(`${editionKey(scope)}comparison`)}catch{/* Best effort. */}
}

function validComponents(value:unknown):value is OnlineBulletinComponent[] {
  if(!Array.isArray(value)||value.length>4096) return false
  try {
    if(!value.every(c=>c&&typeof c.id==='string'&&['cover','bodySection','hymnLyrics','backSummary','announcements','victoriesAndPrayers'].includes(c.type)))return false
    const blocks=bulletinBlocks({components:value} as BulletinDocument)
    return blocks.length<=50000&&blocks.every(({block})=>typeof block.id==='string'&&block.style&&['fontSize','lineHeight','indent','firstLineIndent','spaceBefore','spaceAfter'].every(key=>Number.isFinite(block.style[key as keyof typeof block.style]))&&Array.isArray(block.sentences)&&block.sentences.length<=50000&&block.sentences.every(s=>typeof s.id==='string'&&Array.isArray(s.spans)&&s.spans.length>0&&s.spans.every(span=>typeof span.text==='string'&&['body','scripture','emphasis','reference','foreignText','symbol'].includes(span.fontRole))))
  }catch{return false}
}

export function readOnlineRecovery(scope:RecoveryIdentity):OnlineRecovery|null {
  try {
    const keyPrefix=editionKey(scope)
    for(const key of Object.keys(localStorage).filter(key=>key.startsWith(keyPrefix)).reverse()) {
      const raw=localStorage.getItem(key)
      if(!raw||raw.length>8*1024*1024)continue
      const value=JSON.parse(raw) as OnlineRecovery
      if(value.accountId===scope.accountId&&value.issueId===scope.issueId&&value.series===scope.series&&value.contentLocale===scope.contentLocale&&value.documentId===scope.documentId&&Number.isSafeInteger(value.revision)&&value.revision>0&&Number.isSafeInteger(value.canonicalVersion)&&value.canonicalVersion>0&&key===`${keyPrefix}${value.revision}`&&validComponents(value.components)&&validComponents(value.baseComponents))return value
    }
  }catch{ /* Corrupt or disabled browser storage never becomes editor state. */ }
  return null
}
export function writeOnlineRecovery(value:OnlineRecovery):boolean {
  try {
    const raw=JSON.stringify(value)
    if(raw.length>8*1024*1024)return false
    localStorage.setItem(`${editionKey(value)}${value.revision}`,raw)
    return true
  }catch{return false}
}
export function clearOnlineRecovery(scope:RecoveryIdentity,revision:number) {
  try{localStorage.removeItem(`${editionKey(scope)}${revision}`)}catch{/* Best effort on disabled storage. */}
}
export function syncOnlineRecoveryAccount(accountId:string|null) {
  try {
    const keep=accountId?`${prefix}${encodeURIComponent(accountId)}:`:null
    for(const key of Object.keys(localStorage))if(key.startsWith(prefix)&&(!keep||!key.startsWith(keep)))localStorage.removeItem(key)
  }catch{/* No recovery is offered when browser storage is unavailable. */}
}

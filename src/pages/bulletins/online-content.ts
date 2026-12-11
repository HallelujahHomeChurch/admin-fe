import type {OnlineBulletinState,components,OnlineBulletinComparison,OnlineBulletinCompareInput,OnlineBulletinDocument} from '@hallelujahhomechurch/hhc-web-client'
import {bulletinBlocks} from '@hallelujahhomechurch/ui'

export const activeBulletinJob=(job:{status:string}|null|undefined)=>Boolean(job&&['queued','parsing','planning','converting','validating'].includes(job.status))

export function bulletinProductionFailed(state:OnlineBulletinState|null):boolean {
  if(!state)return false
  return [state.extraction,state.conversion,state.layout,state.automation?.autoPublish?state.automation.update:null].some(job=>job?.status==='failed')||Boolean(state.pdfStatus?.endsWith('failed'))||Boolean(state.extraction?.status==='review_ready'&&state.extraction.resultRevision===null)
}

// Channel status describes saved server evidence independently of PDF publication authority.
export function bulletinOnlineStatus(state:OnlineBulletinState):'onlinePublishedStatus'|'onlineProcessingStatus'|'onlineFailedStatus'|'onlineReadyStatus'|'onlineDraftStatus'|'onlineNotStartedStatus' {
  const jobs=[state.extraction,state.conversion,state.layout,state.automation?.update]
  if(jobs.some(activeBulletinJob))return 'onlineProcessingStatus'
  if(jobs.some(job=>job?.status==='failed')||state.extraction?.status==='review_ready'&&state.extraction.resultRevision===null)return 'onlineFailedStatus'
  if(state.local&&state.publishedRevision===state.local.revision&&!state.metadataSyncPending)return 'onlinePublishedStatus'
  if(state.local&&state.layout?.status==='ready'&&!state.incomingRevision)return 'onlineReadyStatus'
  return state.local?'onlineDraftStatus':'onlineNotStartedStatus'
}

export function bulletinProductionPending(state:OnlineBulletinState|null):boolean {
  if(!state)return false
  if([state.extraction,state.conversion,state.layout,state.automation?.update].some(activeBulletinJob))return true
  if(state.contentLocale==='zh-Hans'&&state.derivedPublication?.sourceCurrent===true&&['pending','processing'].includes(state.derivedPublication.status))return true
  if(bulletinProductionFailed(state))return false
  return Boolean(state.automation?.autoPublish&&(!state.local||state.publishedRevision!==state.local.revision||state.metadataSyncPending||state.pdfStatus==='publishing'))
}

/** The editor locks edits for online work. A separate PDF workflow can finish later. */
export function editorPublicationPending(state:OnlineBulletinState|null,mode:'lock'|'observe'='lock'):boolean {
  if(!state||state.contentLocale!=='zh-Hant'||!state.automation?.autoPublish)return bulletinProductionPending(state)
  if([state.extraction,state.layout,state.automation.update].some(activeBulletinJob))return true
  if(state.production&&['queued','running','waiting'].includes(state.production.status)&&state.production.phase!=='publication')return true
  if(!state.local)return bulletinProductionPending(state)
  if(state.publishedRevision===state.local.revision&&!state.metadataSyncPending)return false
  if(bulletinProductionFailed(state)||state.incomingRevision||state.local.reviewIssues.some(issue=>reviewAction(issue)!=='info'))return false
  const disposition=state.automation.disposition
  if(disposition)return disposition.status==='authorized'||disposition.status==='running'
  // Legacy plans expose the ready semantic update before the release worker commits publication.
  const update=state.automation.update,layout=state.layout
  if(update?.status!=='ready'||layout?.status!=='ready')return false
  // A later manual draft can have a ready layout alongside an unrelated older update.
  if(layout.resultRevision!==undefined&&layout.resultRevision!==state.local.revision)return false
  if(update.resultRevision===state.local.revision)return true
  return mode==='observe'&&update.resultRevision!==null&&update.resultRevision<state.local.revision&&layout.resultRevision===state.local.revision
}

export type Block = components['schemas']['OnlineBulletinBlock']
export type Component = components['schemas']['OnlineBulletinComponent']
export type Sentence = components['schemas']['OnlineBulletinSentence']
export type Item = components['schemas']['OnlineBulletinItem']
export type ReviewIssue = components['schemas']['OnlineBulletinReviewIssue']
export const reviewKey=(issue:ReviewIssue)=>JSON.stringify([issue.code,issue.componentId??'',issue.blockId??'',issue.sentenceId??'',issue.sourcePage??null,'fixedElement' in issue?issue.fixedElement:null])

export function componentSourcePages(document:OnlineBulletinDocument|undefined,componentId?:string):number[] {
  if(!document)return []
  const source=bulletinBlocks(document).filter(entry=>!componentId||entry.componentId===componentId).flatMap(entry=>entry.block.sentences.flatMap(sentence=>sentence.source?[sentence.source.page]:[]))
  return [...new Set(source)].sort((a,b)=>a-b)
}

export function orderedReviewTasks(issues:ReviewIssue[],document?:OnlineBulletinDocument) {
  const priority={fix:0,verify:1,info:2}
  return uniqueIssues(issues).sort((a,b)=>priority[reviewAction(a)]-priority[reviewAction(b)]||
    (reviewIssueLocation(document,a).pages[0]??Infinity)-(reviewIssueLocation(document,b).pages[0]??Infinity))
}

export function resolveReviewIssue(components:Component[],issue:ReviewIssue) {
  const entries=issue.componentId||issue.blockId||issue.sentenceId?bulletinBlocks({components}).filter(entry=>(!issue.componentId||entry.componentId===issue.componentId)&&(!issue.blockId||entry.block.id===issue.blockId)&&(!issue.sentenceId||entry.block.sentences.some(sentence=>sentence.id===issue.sentenceId))):[]
  const first=entries[0]?.componentId
  const componentId=issue.componentId??(entries.every(entry=>entry.componentId===first)?first:undefined)
  return {entries,componentId}
}

export function reviewIssueLocation(document:OnlineBulletinDocument|undefined,issue:ReviewIssue) {
  const {entries,componentId}=resolveReviewIssue(document?.components??[],issue)
  const pages=issue.sourcePage?[issue.sourcePage]:entries.flatMap(entry=>entry.block.sentences.filter(sentence=>!issue.sentenceId||sentence.id===issue.sentenceId).flatMap(sentence=>sentence.source?[sentence.source.page]:[]))
  return {componentId,pages:[...new Set(pages)].sort((a,b)=>a-b)}
}

// Display-only evidence; never restore coordinates to the editable payload.
export function withSourceEvidence(document:OnlineBulletinDocument,evidence?:OnlineBulletinDocument):OnlineBulletinDocument {
  if(!evidence||document.issueId!==evidence.issueId||document.series!==evidence.series||document.contentLocale!==evidence.contentLocale||document.sourceAssetChecksum!==evidence.sourceAssetChecksum||document.sourcePageCount!==evidence.sourcePageCount)return document
  const original=bulletinBlocks(evidence)
  const result=structuredClone(document)
  for(const entry of bulletinBlocks(result)){
    const matches=original.filter(item=>item.componentId===entry.componentId&&item.block.id===entry.block.id)
    const sourceBlock=matches.length===1?matches[0]!.block:undefined
    if(!sourceBlock)continue
    if(sourceBlock.scriptureQuote && sourceBlock.sentences.length===entry.block.sentences.length && entry.block.sentences.every((sentence,index)=>
      sentence.spans.map(span=>span.text).join('')===sourceBlock.sentences[index]!.spans.map(span=>span.text).join('')))entry.block.scriptureQuote=true
    for(const sentence of entry.block.sentences){
      if(sentence.source)continue
      const candidates=sourceBlock.sentences.filter(candidate=>candidate.id===sentence.id)
      const source=candidates.length===1?candidates[0]:undefined
      if(source?.source&&source.spans.map(span=>span.text).join('')===sentence.spans.map(span=>span.text).join(''))Object.assign(sentence,{source:{...source.source,box:{...source.source.box}}})
    }
  }
  return result
}

// JSON domain payloads only; keep the existing serialization semantics.
export function withoutSource<T>(value:T):T {
  return JSON.parse(JSON.stringify(value, (key, entry) => key === 'source' || key === 'illustrations' || key === 'scriptureQuote' ? undefined : entry)) as T
}

export function editableComponents(value: Component[]): Component[] {
  return withoutSource(value)
}

type RecoveryUnits=OnlineBulletinComparison['units']
export function compareRecoveredComponents(base:Component[],local:Component[],incoming:Component[]):RecoveryUnits {
  const lists=[base,local,incoming].map(editableComponents)
  const maps=lists.map(list=>new Map(list.map(component=>[component.id,component])))
  const ids=[...new Set([...local,...incoming,...base].map(component=>component.id))]
  const unit=(componentId:string,values:RecoveryUnits[number]['local'][]):RecoveryUnits[number]=>{
    const [base=null,local=null,incoming=null]=values
    const [b,l,i]=values.map(value=>JSON.stringify(value))
    return {componentId,blockId:'',base,local,incoming,suggestion:l===i?'same':b===l?'incoming':b===i?'local':'conflict'}
  }
  return [unit('',lists.map(list=>list.map(component=>component.id))),...ids.map(id=>unit(id,maps.map(map=>map.get(id)??null)))]
}

export function mergeRecoveredComponents(units:RecoveryUnits,choices:NonNullable<OnlineBulletinCompareInput['choices']>):Component[] {
  const selected=new Map(choices.map(choice=>[choice.componentId,choice]))
  const value=(unit:RecoveryUnits[number])=>{
    const choice=selected.get(unit.componentId)
    return choice?.choice==='manual'?choice.value:(choice?.choice??unit.suggestion)==='incoming'?unit.incoming:unit.local
  }
  const order=value(units.find(unit=>!unit.componentId)!)
  const merged=new Map<string,Component>()
  for(const unit of units.filter(unit=>unit.componentId)) {
    const component=value(unit)
    if(component&&typeof component==='object'&&!Array.isArray(component)&&'type' in component)merged.set(component.id,component)
  }
  // A chosen order cannot silently delete components accepted in another decision.
  const ids=[...new Set([...(Array.isArray(order)?order:[]),...merged.keys()])]
  return editableComponents(ids.flatMap(id=>merged.has(id)?[merged.get(id)!]:[]))
}

export function changedWords(base: string, value: string): {text:string;changed:boolean}[] {
  const segmenter=new Intl.Segmenter('zh-Hant',{granularity:'word'})
  const before=Array.from(segmenter.segment(base),s=>s.segment), after=Array.from(segmenter.segment(value),s=>s.segment)
  let start=0,end=0
  while(start<before.length && start<after.length && before[start]===after[start]) start++
  while(end<before.length-start && end<after.length-start && before[before.length-1-end]===after[after.length-1-end]) end++
  // ponytail: linear changed-range diff; use a bounded edit-distance diff if scattered edits need finer review.
  return after.map((text,index)=>({text,changed:index>=start && index<after.length-end}))
}

const reviewable = new Set(['source_metadata_confirmation','ambiguous_body_heading','ambiguous_inline_speaker','inferred_inline_speaker_geometry','inferred_body_art_geometry','inferred_body_header_geometry','non_uniform_source_tracking','unexpected_cover_item_count','unknown_font_role','unknown_source_image','unmapped_fixed_template','unmapped_back_decoration','unmapped_vertical_template','missing_source_page_number','fixed_template_text_variant'])

export function reviewAction(issue:ReviewIssue):'fix'|'verify'|'info' {
  return issue.code==='unknown_body_kind'&&!issue.blocking?'info':reviewable.has(issue.code)?'verify':'fix'
}

export function uniqueIssues(issues:ReviewIssue[]):ReviewIssue[] {
  return [...new Map(issues.map(issue=>[reviewKey(issue),issue])).values()]
}
export function canConfirm(issues: ReviewIssue[], layoutReady: boolean, saved: boolean) {
  return layoutReady && saved && issues.every(issue=>reviewAction(issue)!=='fix')
}
export function blockText(block: Block) { return block.sentences.flatMap(sentence=>sentence.spans.map(span=>span.text)).join('') }
export function newBlock(sample?: Block): Block {
  return {id:crypto.randomUUID(),style:sample ? {...sample.style} : {fontSize:14,lineHeight:20,indent:0,firstLineIndent:0,spaceBefore:0,spaceAfter:0},sentences:[{id:crypto.randomUUID(),spans:[{text:'',fontRole:'body'}]}]}
}

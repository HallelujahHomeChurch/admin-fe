import {useRef,useState} from 'react'
import {Button} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinDocument,OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {blockText,canConfirm,reviewAction,resolveReviewIssue,reviewIssueLocation,reviewKey,uniqueIssues,type ReviewIssue} from './online-content'
import {useOnlineCopy} from './online-copy'

export function ReviewIssueList({issues,document,canonicalMetadata,currentComponents,accepted,onAccept,onSelect,onSourcePage,onMetadata,onRepair,disabled,confirmed=false,guided=false}:{issues:ReviewIssue[];document?:OnlineBulletinDocument;canonicalMetadata?:OnlineBulletinState['canonicalMetadata'];currentComponents?:OnlineBulletinDocument['components'];accepted:Set<string>;onAccept:(keys:Set<string>)=>void;onSelect?: (id:string,sentenceId?:string,blockId?:string)=>void;onSourcePage?:(page:number)=>void;onMetadata?:()=>void;onRepair?:(issue:ReviewIssue)=>void;disabled:boolean;confirmed?:boolean;guided?:boolean}) {
  const c=useOnlineCopy(),root=useRef<HTMLDivElement>(null)
  const [selectedTask,setSelectedTask]=useState('')
  const components=currentComponents??document?.components??[]
  const tasks=uniqueIssues(issues)
  if(guided)tasks.sort((a,b)=>({fix:0,verify:1,info:2}[reviewAction(a)]-{fix:0,verify:1,info:2}[reviewAction(b)])||(reviewIssueLocation(document,a).pages[0]??Infinity)-(reviewIssueLocation(document,b).pages[0]??Infinity))
  const currentTask=tasks.find(issue=>reviewKey(issue)===selectedTask)??tasks.find(issue=>reviewAction(issue)!=='info'&&!accepted.has(reviewKey(issue)))??tasks[0]
  const currentKey=currentTask?reviewKey(currentTask):''
  function chooseTask(issue:ReviewIssue) {
    const key=reviewKey(issue);setSelectedTask(key)
    const page=reviewIssueLocation(document,issue).pages[0]
    if(page)onSourcePage?.(page)
    requestAnimationFrame(()=>{const section=Array.from(root.current?.querySelectorAll<HTMLElement>('[data-review-key]')??[]).find(element=>element.dataset.reviewKey===key);const group=section?.closest('details');if(group)group.open=true;section?.focus()})
  }
  const groups=new Map<string,ReviewIssue[]>()
  for(const issue of tasks){const key=guided?reviewAction(issue)==='info'?'information':reviewAction(issue)==='verify'?'visualReview':'repairRequired':issue.code;groups.set(key,[...(groups.get(key)??[]),issue])}
  let reviewIndex=0
  return <div ref={root} className="online-review-list">
    {guided&&tasks.length>0&&<nav className="online-review-tasks" aria-label={c.reviewTasks}>{tasks.map((issue,index)=>{const key=reviewKey(issue),page=reviewIssueLocation(document,issue).pages[0],reviewable=reviewAction(issue)==='verify';return <Button key={key} size="sm" variant={key===currentKey?'secondary':'ghost'} aria-current={key===currentKey?'step':undefined} onPress={()=>chooseTask(issue)}><span>{index+1}</span><span>{c[`issue_${issue.code}` as keyof typeof c]??c.reviewRequired}{page&&<small>{c.page} {page}</small>}</span><small>{reviewAction(issue)==='info'?c.information:confirmed||accepted.has(key)?c.accepted:reviewable?c.taskCheck:c.taskFix}</small></Button>})}</nav>}
    {issues.length===0&&!guided?<p>{c.noIssues}</p>:Array.from(groups,([groupCode,group])=><details key={groupCode} className="online-review-group" hidden={guided&&!group.some(issue=>reviewKey(issue)===currentKey)} open>
    <summary><span>{guided?c[groupCode as 'visualReview'|'repairRequired'|'information']:c[`issue_${groupCode}` as keyof typeof c]??c.reviewRequired}</span><span>{group.every(issue=>reviewAction(issue)==='info')?c.information:canConfirm(group,true,true)?<>{confirmed?group.length:group.filter(issue=>accepted.has(reviewKey(issue))).length} / {group.length} {c.accepted}</>:group.length}</span></summary>
    {group.map(issue=>{
    const index=reviewIndex++
    const fixedElement='fixedElement' in issue&&typeof issue.fixedElement==='string'?issue.fixedElement:undefined
    const fixedFailure=issue.code==='layout_validation_failed'&&Boolean(fixedElement)
    const key=reviewKey(issue),waivable=reviewAction(issue)==='verify'
    const metadataCheck=issue.code==='canonical_source_mismatch'||issue.code==='source_metadata_confirmation'
    const {entries:evidence,componentId}=resolveReviewIssue(components,issue)
    const {pages}=reviewIssueLocation(document,issue)
    const component=components.find(component=>component.id===componentId)
    const canLocate=Boolean(component)&&(!(issue.blockId||issue.sentenceId)||evidence.length>0)
    const title=fixedFailure?(c[`fixed_${fixedElement}` as keyof typeof c]??c.systemIssue):component?.type==='bodySection'?blockText(component.bodySection.title):component?c[component.type]:issue.sourcePage?c.original:c.systemIssue
    const guidance=reviewAction(issue)==='info'||fixedFailure||issue.code==='fixed_template_text_variant'?undefined:c[`hint_${issue.code}` as keyof typeof c]??c.hint_review
    return <section key={key} className="online-review-issue" tabIndex={-1} data-review-index={index} data-review-key={key} hidden={guided&&key!==currentKey} data-reviewed={confirmed||accepted.has(key)||undefined}>
      <h3>{title}{pages.length>0&&<> · {c.sourcePages}: {pages.join(', ')}</>}</h3>
      <p className="online-review-action"><strong>{reviewAction(issue)==='info'?c.information:waivable?c.visualReview:c.repairRequired}</strong></p>
      {issue.code==='fixed_template_text_variant'&&<p>{c.fixedVariantHint}</p>}
      {guidance&&<p>{guidance}</p>}
      {metadataCheck&&canonicalMetadata&&<p>{canonicalMetadata.title}<br/>{canonicalMetadata.subtitle}<br/>{canonicalMetadata.date} · {canonicalMetadata.issueNumber}</p>}
      {!metadataCheck&&evidence.length>0&&<details open={Boolean(issue.sentenceId)}><summary>{c.content}</summary>{evidence.map(entry=><p key={entry.block.id}>{blockText({...entry.block,sentences:entry.block.sentences.filter(sentence=>!issue.sentenceId||sentence.id===issue.sentenceId)})}</p>)}</details>}
      {(issue.componentId||issue.blockId||issue.sentenceId)&&!canLocate&&<p role="status">{c.locationUnavailable}</p>}
      {metadataCheck&&onMetadata&&<Button size="sm" variant="outline" isDisabled={disabled} onPress={onMetadata}>{c.editBulletinDetails}</Button>}
      {!metadataCheck&&canLocate&&onSelect&&<Button size="sm" variant="outline" onPress={()=>onSelect(componentId!,issue.sentenceId,issue.blockId)}>{c.goToIssue}</Button>}
      {issue.code==='unknown_source_image'&&onRepair&&<Button size="sm" variant="outline" isDisabled={disabled} onPress={()=>onRepair(issue)}>{c.sourceRepair}</Button>}
      {pages.length>0&&onSourcePage&&<Button size="sm" variant="outline" onPress={()=>onSourcePage(pages[0]!)}>{c.original}</Button>}
      <details className="online-issue-details"><summary>{c.advanced}</summary><code>{issue.code}</code></details>
      {reviewAction(issue)==='info'?<p>{c.informationHint}</p>:waivable?<label className="online-review-choice"><input type="checkbox" disabled={disabled||confirmed} checked={confirmed||accepted.has(key)} onChange={event=>{
        const next=new Set(accepted);if(event.target.checked)next.add(key);else next.delete(key);onAccept(next)
        if(guided&&event.target.checked){const following=tasks.find(candidate=>reviewAction(candidate)!=='info'&&!next.has(reviewKey(candidate)));if(following)chooseTask(following);return}
        if(event.target.checked){
          const target=root.current?.querySelector<HTMLElement>(`[data-review-index="${index+1}"]`)
          const group=target?.closest<HTMLDetailsElement>('.online-review-group')
          if(group)group.open=true
          target?.focus()
        }
      }}/>{c.accepted}</label>:<p role="alert">{fixedFailure?c.fixedLayoutRepair:metadataCheck?c.metadataRepair:c.repair}</p>}
    </section>
  })}</details>)}</div>
}

import {useRef} from 'react'
import {Button} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinDocument,OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {blockText,canConfirm,resolveReviewIssue,reviewIssueLocation,reviewKey,uniqueIssues,type ReviewIssue} from './online-content'
import {useOnlineCopy} from './online-copy'

export function ReviewIssueList({issues,document,canonicalMetadata,currentComponents,accepted,onAccept,onSelect,onSourcePage,disabled}:{issues:ReviewIssue[];document?:OnlineBulletinDocument;canonicalMetadata?:OnlineBulletinState['canonicalMetadata'];currentComponents?:OnlineBulletinDocument['components'];accepted:Set<string>;onAccept:(keys:Set<string>)=>void;onSelect?: (id:string,sentenceId?:string,blockId?:string)=>void;onSourcePage?:(page:number)=>void;disabled:boolean}) {
  const c=useOnlineCopy(),root=useRef<HTMLDivElement>(null)
  const components=currentComponents??document?.components??[]
  const groups=new Map<string,ReviewIssue[]>()
  for(const issue of uniqueIssues(issues))groups.set(issue.code,[...(groups.get(issue.code)??[]),issue])
  let reviewIndex=0
  return <div ref={root} className="online-review-list">{issues.length===0?<p>{c.noIssues}</p>:Array.from(groups,([code,group])=><details key={code} className="online-review-group" open>
    <summary><span>{c[`issue_${code}` as keyof typeof c]??c.reviewRequired}</span><span>{canConfirm(group,true,true)?<>{group.filter(issue=>accepted.has(reviewKey(issue))).length} / {group.length} {c.accepted}</>:group.length}</span></summary>
    {group.map(issue=>{
    const index=reviewIndex++
    const fixedElement='fixedElement' in issue&&typeof issue.fixedElement==='string'?issue.fixedElement:undefined
    const fixedFailure=issue.code==='layout_validation_failed'&&Boolean(fixedElement)
    const key=reviewKey(issue),waivable=canConfirm([issue],true,true)
    const {entries:evidence,componentId}=resolveReviewIssue(components,issue)
    const {pages}=reviewIssueLocation(document,issue)
    const component=components.find(component=>component.id===componentId)
    const canLocate=Boolean(component)&&(!(issue.blockId||issue.sentenceId)||evidence.length>0)
    const title=fixedFailure?(c[`fixed_${fixedElement}` as keyof typeof c]??c.systemIssue):component?.type==='bodySection'?blockText(component.bodySection.title):component?c[component.type]:issue.sourcePage?c.original:c.systemIssue
    const guidance=fixedFailure||issue.code==='fixed_template_text_variant'?undefined:c[`hint_${issue.code}` as keyof typeof c]??c.hint_review
    return <section key={key} className="online-review-issue" tabIndex={-1} data-review-index={index} data-reviewed={accepted.has(key)||undefined}>
      <h3>{title}{pages.length>0&&<> · {c.sourcePages}: {pages.join(', ')}</>}</h3>
      {issue.code==='fixed_template_text_variant'&&<p>{c.fixedVariantHint}</p>}
      {guidance&&<p>{guidance}</p>}
      {issue.code==='source_metadata_confirmation'&&canonicalMetadata&&<p>{canonicalMetadata.title}<br/>{canonicalMetadata.subtitle}<br/>{canonicalMetadata.date} · {canonicalMetadata.issueNumber}</p>}
      {evidence.length>0&&<details><summary>{c.content}</summary>{evidence.map(entry=><p key={entry.block.id}>{blockText({...entry.block,sentences:entry.block.sentences.filter(sentence=>!issue.sentenceId||sentence.id===issue.sentenceId)})}</p>)}</details>}
      {(issue.componentId||issue.blockId||issue.sentenceId)&&!canLocate&&<p role="status">{c.locationUnavailable}</p>}
      {canLocate&&onSelect&&<Button size="sm" variant="outline" onPress={()=>onSelect(componentId!,issue.sentenceId,issue.blockId)}>{c.goToIssue}</Button>}
      {pages.length>0&&onSourcePage&&<Button size="sm" variant="outline" onPress={()=>onSourcePage(pages[0]!)}>{c.original}</Button>}
      <details className="online-issue-details"><summary>{c.advanced}</summary><code>{issue.code}</code></details>
      {waivable?<label className="online-review-choice"><input type="checkbox" disabled={disabled} checked={accepted.has(key)} onChange={event=>{
        const next=new Set(accepted);if(event.target.checked)next.add(key);else next.delete(key);onAccept(next)
        if(event.target.checked){
          const target=root.current?.querySelector<HTMLElement>(`[data-review-index="${index+1}"]`)
          const group=target?.closest<HTMLDetailsElement>('.online-review-group')
          if(group)group.open=true
          target?.focus()
        }
      }}/>{c.accepted}</label>:<p role="alert">{fixedFailure?c.fixedLayoutRepair:c.repair}</p>}
    </section>
  })}</details>)}</div>
}

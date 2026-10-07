import {useRef} from 'react'
import {Button,bulletinBlocks} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinDocument} from '@hallelujahhomechurch/hhc-web-client'
import {blockText,canConfirm,reviewKey,type ReviewIssue} from './online-content'
import {useOnlineCopy} from './online-copy'

export function ReviewIssueList({issues,document,accepted,onAccept,onSelect,disabled}:{issues:ReviewIssue[];document:OnlineBulletinDocument;accepted:Set<string>;onAccept:(keys:Set<string>)=>void;onSelect?: (id:string)=>void;disabled:boolean}) {
  const c=useOnlineCopy(),root=useRef<HTMLDivElement>(null)
  const blocks=bulletinBlocks(document)
  return <div ref={root} className="online-review-list">{issues.length===0?<p>{c.noIssues}</p>:issues.map((issue,index)=>{
    const key=reviewKey(issue),waivable=canConfirm([issue],true,true)
    const evidence=blocks.filter(entry=>!issue.componentId||entry.componentId===issue.componentId)
    const pages=[...new Set(evidence.flatMap(entry=>entry.block.sentences.flatMap(s=>s.source?[s.source.page]:[])))]
    return <section key={key} className="online-review-issue" tabIndex={-1} data-review-index={index}>
      <h3>{c[`issue_${issue.code}` as keyof typeof c]??c.reviewRequired}</h3><p>{c.sourcePages}: {pages.join(', ')||'—'}</p>
      <details><summary>{c.kind}</summary><code>{issue.code}</code></details>
      <details><summary>{c.source}</summary>{evidence.map(entry=><p key={entry.block.id}>{blockText(entry.block)}</p>)}</details>
      {issue.componentId&&onSelect&&<Button size="sm" variant="outline" onPress={()=>onSelect(issue.componentId!)}>{c.edit}</Button>}
      {waivable?<label className="online-review-choice"><input type="checkbox" disabled={disabled} checked={accepted.has(key)} onChange={event=>{
        const next=new Set(accepted);if(event.target.checked)next.add(key);else next.delete(key);onAccept(next)
        if(event.target.checked)root.current?.querySelector<HTMLElement>(`[data-review-index="${index+1}"]`)?.focus()
      }}/>{c.accepted}</label>:<p role="alert">{c.repair}</p>}
    </section>
  })}</div>
}

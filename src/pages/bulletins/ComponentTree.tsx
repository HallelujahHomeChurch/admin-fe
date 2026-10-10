import {Button} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinDocument} from '@hallelujahhomechurch/hhc-web-client'
import {ChevronDown} from 'lucide-react'
import type {Component} from './online-content'
import {blockText,componentSourcePages} from './online-content'
import {useOnlineCopy} from './online-copy'

export function ComponentTree({components,sourceDocument,selected,onSelect}:{components:Component[];sourceDocument?:OnlineBulletinDocument;selected:string;onSelect:(id:string)=>void}) {
  const c=useOnlineCopy()
  const groups=[
    {id:'cover',label:c.cover,items:components.filter(component=>component.type==='cover')},
    {id:'body',label:c.bodyGroup,items:components.filter(component=>component.type==='bodySection')},
    {id:'worship',label:c.worship,items:components.filter(component=>component.type==='hymnLyrics')},
    {id:'back',label:c.backCover,items:components.filter(component=>component.type==='backSummary'||component.type==='announcements'||component.type==='victoriesAndPrayers')},
  ]
  return <nav aria-label={c.tree} className="online-component-tree">{groups.filter(group=>group.items.length>0).map(group=><details key={group.id} data-editor-group={group.id} open={group.items.some(component=>component.id===selected)}>
    <summary><span>{group.label}</span><small>{group.items.length}</small><ChevronDown size={14} aria-hidden="true"/></summary>
    <ol>{group.items.map(component=>{
      const title=component.type==='bodySection'?blockText(component.bodySection.title).trim():''
      const pages=componentSourcePages(sourceDocument,component.id)
      return <li key={component.id}><Button variant={selected===component.id?'secondary':'ghost'} aria-current={selected===component.id?'true':undefined} onPress={()=>onSelect(component.id)}><span>{title||c[component.type]}{pages.length>0&&<small>{c.sourcePages}: {pages.join(', ')}</small>}</span></Button></li>
    })}</ol>
  </details>)}</nav>
}

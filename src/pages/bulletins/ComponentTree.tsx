import {Button,bulletinBlocks} from '@hallelujahhomechurch/ui'
import type {Component} from './online-content'
import {blockText} from './online-content'
import {useOnlineCopy} from './online-copy'

export function ComponentTree({components,sourceComponents=components,selected,onSelect}:{components:Component[];sourceComponents?:Component[];selected:string;onSelect:(id:string)=>void}) {
  const c=useOnlineCopy()
  const blocks=bulletinBlocks({components:sourceComponents})
  return <nav aria-label={c.tree} className="online-component-tree"><ol>{components.map((component,index)=><li key={component.id}><Button variant={selected===component.id?'secondary':'ghost'} aria-current={selected===component.id?'true':undefined} onPress={()=>onSelect(component.id)}><span>{index+1}</span><span>{c[component.type]}{component.type==='bodySection' && <small>{blockText(component.bodySection.title)}</small>}<small>{c.sourcePages}: {[...new Set(blocks.filter(entry=>entry.componentId===component.id).flatMap(entry=>entry.block.sentences.flatMap(sentence=>sentence.source?[sentence.source.page]:[])))].join(', ')||'—'}</small></span></Button></li>)}</ol></nav>
}

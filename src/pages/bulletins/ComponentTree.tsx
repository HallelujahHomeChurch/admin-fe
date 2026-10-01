import {Button} from '@hallelujahhomechurch/ui'
import type {Component} from './online-content'
import {blockText} from './online-content'
import {useOnlineCopy} from './online-copy'

export function ComponentTree({components,selected,onSelect}:{components:Component[];selected:string;onSelect:(id:string)=>void}) {
  const c=useOnlineCopy()
  return <nav aria-label={c.tree} className="online-component-tree"><ol>{components.map((component,index)=><li key={component.id}><Button variant={selected===component.id?'secondary':'ghost'} aria-current={selected===component.id?'true':undefined} onPress={()=>onSelect(component.id)}><span>{index+1}</span><span>{c[component.type]}{component.type==='bodySection' && <small>{blockText(component.bodySection.title)}</small>}</span></Button></li>)}</ol></nav>
}

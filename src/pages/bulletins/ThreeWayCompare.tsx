import {useRef,useState} from 'react'
import {Button,bulletinBlocks} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinComparison,OnlineBulletinCompareInput,OnlineBulletinDocument} from '@hallelujahhomechurch/hhc-web-client'
import {BlockForm,StructuredComponentForm} from './StructuredComponentForm'
import {changedWords,withoutSource} from './online-content'
import {useOnlineCopy} from './online-copy'

type Value=OnlineBulletinComparison['units'][number]['local']
type Choice=NonNullable<OnlineBulletinCompareInput['choices']>[number]
function plain(value:unknown):string {
  if(!value)return ''
  if(Array.isArray(value))return value.map(plain).filter(Boolean).join('\n')
  if(typeof value==='object')return 'text' in value&&typeof value.text==='string'?value.text:Object.values(value).filter(entry=>typeof entry==='object').map(plain).filter(Boolean).join('\n')
  return typeof value==='string'?value:''
}

// Compare presentation metadata separately from words, never source coordinates or internal IDs.
function formatFields(value:Value,c:ReturnType<typeof useOnlineCopy>):Map<string,string> {
  const labels:Record<string,string>={...c,title:c.heading,blocks:c.paragraph,sentences:c.sentence,spans:c.span,fontRole:c.font,firstLineIndent:c.firstIndent,spaceAfter:c.spacing,style:c.formatText,header:c.contributors,name:c.contributors,hymns:c.hymnLyrics,sections:c.paragraph,lines:c.paragraph,sourceLabel:c.source}
  const fields=new Map<string,string>()
  const visit=(entry:unknown,path:string[])=>{
    if(Array.isArray(entry)){entry.forEach((item,index)=>visit(item,[...path,String(index+1)]));return}
    if(!entry||typeof entry!=='object')return
    for(const [key,child] of Object.entries(entry)) {
      if(key==='id'||key==='source'||key==='text')continue
      const next=[...path,labels[key]??key]
      if(child!==null&&typeof child==='object')visit(child,next)
      else if(typeof child==='string'||typeof child==='number'||child===null)fields.set(next.join(' · '),child===null?c.inherited:typeof child==='string'?labels[child]??child:String(Number(child.toFixed(3))))
    }
  }
  visit(value,[])
  return fields
}

export function ThreeWayCompare({comparison,components=[],onApply,disabled,choices:controlledChoices,onChoicesChange}:{comparison:OnlineBulletinComparison;components?:OnlineBulletinDocument['components'];onApply:(choices:Choice[])=>void;disabled:boolean;choices?:Record<string,Choice>;onChoicesChange?:(choices:Record<string,Choice>)=>void}) {
  const c=useOnlineCopy()
  const root=useRef<HTMLDivElement>(null)
  const [localChoices,setLocalChoices]=useState<Record<string,Choice>>({})
  const choices=controlledChoices??localChoices
  const setChoices=onChoicesChange??setLocalChoices
  const names=new Map<string,string>()
  for(const component of components)names.set(component.id,component.type==='bodySection'?plain(component.bodySection.title)||c.bodySection:c[component.type])
  for(const unit of comparison.units)for(const value of [unit.local,unit.incoming,unit.base]) {
    if(value&&!Array.isArray(value)&&!names.has(value.id))names.set(value.id,'type' in value?value.type==='bodySection'?plain(value.bodySection.title)||c.bodySection:c[value.type]:plain(value).slice(0,80)||c.paragraph)
  }
  const blockNames=new Map<string,string>()
  const comparedComponents=comparison.units.flatMap(unit=>[unit.base,unit.incoming,unit.local]).filter((value):value is OnlineBulletinDocument['components'][number]=>Boolean(value&&!Array.isArray(value)&&'type' in value))
  for(const component of [...comparedComponents,...components]) {
    if(component.type!=='cover')continue
    for(const key of ['welcome','weeklyVerses'] as const)for(const block of component.cover[key])blockNames.set(`${component.id}:${block.id}`,c[key])
    for(const key of ['worship','work','wordQuestions'] as const)component.cover[key].forEach((item,index)=>{
      for(const block of [...(item.title?[item.title]:[]),...item.blocks])blockNames.set(`${component.id}:${block.id}`,`${c[key]} ${index+1}`)
    })
  }
  const orderIds=[...new Set(comparison.units.flatMap(unit=>[unit.base,unit.local,unit.incoming].flatMap(value=>Array.isArray(value)?value:[])))]
  const orderLabel=(id:string)=>`${orderIds.indexOf(id)+1} · ${names.get(id)??c.tree}`
  const displayText=(value:Value)=>Array.isArray(value)?value.map(orderLabel).join('\n'):plain(value)
  const changed=comparison.units.filter(unit=>unit.suggestion!=='same')
  const keyOf=(unit:typeof changed[number])=>`${unit.componentId}:${unit.blockId}`
  const choiceFor=(unit:typeof changed[number])=>choices[keyOf(unit)]??(unit.suggestion==='conflict'?undefined:{componentId:unit.componentId,blockId:unit.blockId,choice:unit.suggestion as 'local'|'incoming'})
  const anchors=new Set<string>(),duplicates=new Set<string>()
  for(const unit of comparison.units) {
    const selected=choiceFor(unit)
    if(!selected)continue
    const value=selected.choice==='manual'?selected.value:selected.choice==='incoming'?unit.incoming:unit.local
    if(!value||Array.isArray(value))continue
    const blocks='type' in value?bulletinBlocks({components:[value]}).map(entry=>entry.block):[value]
    for(const block of blocks) {
      const ids=[`block:${block.id}`,...block.sentences.map(sentence=>`sentence:${sentence.id}`)]
      if(ids.some(id=>anchors.has(id)))duplicates.add(plain(block).slice(0,120))
      ids.forEach(id=>anchors.add(id))
    }
  }
  return <div ref={root} className="online-compare"><h2>{c.compare}</h2>{changed.map((unit,index)=>{
    const selected=choiceFor(unit),key=keyOf(unit)
    const update=(choice:Choice)=>setChoices({...choices,[key]:choice})
    const value=selected?.value
    const compared=unit.local??unit.incoming??unit.base
    const label=!unit.componentId?c.componentOrder:blockNames.get(key)??names.get(unit.componentId)??(compared&&!Array.isArray(compared)&&'type' in compared?c[compared.type]:c.paragraph)
    const formats={base:formatFields(unit.base,c),local:formatFields(unit.local,c),incoming:formatFields(unit.incoming,c)}
    const differences=[...new Set(Object.values(formats).flatMap(fields=>[...fields.keys()]))].filter(field=>new Set(Object.values(formats).map(fields=>fields.get(field))).size>1)
    return <details className="online-compare-unit" key={key} open={unit.suggestion==='conflict'}><summary><h3>{index+1} · {label}</h3><span>{selected?c[selected.choice==='local'?'keepLocal':selected.choice==='incoming'?'useIncoming':'manual']:c.chooseVersion}</span></summary><div className="online-compare-panes">{(['base','local','incoming'] as const).map(side=><section key={side}><h4>{c[side]}</h4><p>{changedWords(displayText(unit.base),displayText(unit[side])).map((part,i)=>part.changed?<mark key={i}>{part.text}</mark>:<span key={i}>{part.text}</span>)}</p>{differences.length>0&&<details><summary>{c.formatChanges} · {differences.length}</summary><dl>{differences.map(field=><div key={field}><dt>{field}</dt><dd>{formats[side].get(field)??'—'}</dd></div>)}</dl></details>}</section>)}</div>
      <fieldset disabled={disabled}><legend>{c.compare}</legend>{unit.sourceRepairRequired&&<p>{c.sourceRepairChanged}</p>}<div className="online-row-actions">{(['local','incoming','manual'] as const).map(choice=><label key={choice}><input type="radio" name={`compare-${index}`} value={choice} disabled={choice==='local'&&unit.sourceRepairRequired} checked={selected?.choice===choice} onChange={()=>update({componentId:unit.componentId,blockId:unit.blockId,choice,...(choice==='manual'?{value:withoutSource(unit.local??unit.incoming)}:{})})}/>{c[choice==='local'?'keepLocal':choice==='incoming'?'useIncoming':'manual']}</label>)}</div>
      {selected?.choice==='manual'&&value&&typeof value==='object'&&!Array.isArray(value)&&('sentences' in value ? <BlockForm label={c.manual} block={value} onChange={value=>update({...selected,value})}/> : <StructuredComponentForm component={value} onChange={value=>update({...selected,value})}/>)}
      {selected?.choice==='manual'&&Array.isArray(value)&&<ol>{value.map((id,i)=><li key={id}>{orderLabel(id)}<Button size="sm" variant="ghost" isDisabled={i===0} onPress={()=>{const order=[...value];[order[i-1],order[i]]=[order[i]!,order[i-1]!];update({...selected,value:order})}}>{c.up}</Button><Button size="sm" variant="ghost" isDisabled={i===value.length-1} onPress={()=>{const order=[...value];[order[i+1],order[i]]=[order[i]!,order[i+1]!];update({...selected,value:order})}}>{c.down}</Button></li>)}</ol>}
      </fieldset>
    </details>
  })}{duplicates.size>0&&<div role="alert"><p>{c.duplicateChoice}</p><ul>{[...duplicates].map(text=><li key={text}>{text}</li>)}</ul></div>}<Button isDisabled={disabled||duplicates.size>0||changed.some(unit=>!choiceFor(unit))} onPress={()=>{const invalid=root.current?.querySelector<HTMLInputElement>('.online-style-fields :invalid');if(invalid){for(let parent=invalid.parentElement;parent&&parent!==root.current;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.setAttribute('open','');invalid.reportValidity();return}onApply(changed.map(unit=>choiceFor(unit)!))}}>{c.apply}</Button></div>
}

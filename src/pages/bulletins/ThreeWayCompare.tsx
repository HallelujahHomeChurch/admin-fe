import {useState} from 'react'
import {Button} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinComparison,OnlineBulletinCompareInput} from '@hallelujahhomechurch/hhc-web-client'
import {BlockForm,StructuredComponentForm} from './StructuredComponentForm'
import {changedWords} from './online-content'
import {useOnlineCopy} from './online-copy'

type Value=OnlineBulletinComparison['units'][number]['local']
type Choice=NonNullable<OnlineBulletinCompareInput['choices']>[number]
function plain(value:unknown):string {
  if(!value)return ''
  if(Array.isArray(value))return value.map(plain).filter(Boolean).join('\n')
  if(typeof value==='object')return 'text' in value&&typeof value.text==='string'?value.text:Object.values(value).filter(entry=>typeof entry==='object').map(plain).filter(Boolean).join('\n')
  return typeof value==='string'?value:''
}
const clean=(value:Value):Value=>JSON.parse(JSON.stringify(value,(key,entry)=>key==='source'?undefined:entry)) as Value

export function ThreeWayCompare({comparison,onApply,disabled}:{comparison:OnlineBulletinComparison;onApply:(choices:Choice[])=>void;disabled:boolean}) {
  const c=useOnlineCopy()
  const [choices,setChoices]=useState<Record<string,Choice>>({})
  const changed=comparison.units.filter(unit=>unit.suggestion!=='same')
  const keyOf=(unit:typeof changed[number])=>`${unit.componentId}:${unit.blockId}`
  const choiceFor=(unit:typeof changed[number])=>choices[keyOf(unit)]??(unit.suggestion==='conflict'?undefined:{componentId:unit.componentId,blockId:unit.blockId,choice:unit.suggestion as 'local'|'incoming'})
  return <div className="online-compare"><h2>{c.compare}</h2>{changed.map((unit,index)=>{
    const selected=choiceFor(unit),key=keyOf(unit)
    const update=(choice:Choice)=>setChoices(current=>({...current,[key]:choice}))
    const value=selected?.value
    return <section className="online-compare-unit" key={key}><h3>{index+1} · {unit.componentId||c.tree}</h3><div className="online-compare-panes">{(['base','local','incoming'] as const).map(side=><section key={side}><h4>{c[side]}</h4><p>{changedWords(plain(unit.base),plain(unit[side])).map((part,i)=>part.changed?<mark key={i}>{part.text}</mark>:<span key={i}>{part.text}</span>)}</p></section>)}</div>
      <fieldset disabled={disabled}><legend>{c.compare}</legend><div className="online-row-actions">{(['local','incoming','manual'] as const).map(choice=><label key={choice}><input type="radio" name={`compare-${index}`} value={choice} checked={selected?.choice===choice} onChange={()=>update({componentId:unit.componentId,blockId:unit.blockId,choice,...(choice==='manual'?{value:clean(unit.local??unit.incoming)}:{})})}/>{c[choice==='local'?'keepLocal':choice==='incoming'?'useIncoming':'manual']}</label>)}</div>
      {selected?.choice==='manual'&&value&&typeof value==='object'&&!Array.isArray(value)&&('sentences' in value ? <BlockForm label={c.manual} block={value} onChange={value=>update({...selected,value})}/> : <StructuredComponentForm component={value} onChange={value=>update({...selected,value})}/>)}
      {selected?.choice==='manual'&&Array.isArray(value)&&<ol>{value.map((id,i)=><li key={id}>{id}<Button size="sm" variant="ghost" isDisabled={i===0} onPress={()=>{const order=[...value];[order[i-1],order[i]]=[order[i]!,order[i-1]!];update({...selected,value:order})}}>{c.up}</Button><Button size="sm" variant="ghost" isDisabled={i===value.length-1} onPress={()=>{const order=[...value];[order[i+1],order[i]]=[order[i]!,order[i+1]!];update({...selected,value:order})}}>{c.down}</Button></li>)}</ol>}
      </fieldset>
    </section>
  })}<Button isDisabled={disabled||changed.some(unit=>!choiceFor(unit))} onPress={()=>onApply(changed.map(unit=>choiceFor(unit)!))}>{c.apply}</Button></div>
}

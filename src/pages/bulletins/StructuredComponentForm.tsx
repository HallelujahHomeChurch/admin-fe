import {Button,Input,Label,TextField} from '@hallelujahhomechurch/ui'
import {useState,type ReactNode} from 'react'
import {useOnlineCopy} from './online-copy'
import {newBlock,splitSentence,mergeSentence,type Block,type Component,type Item} from './online-content'

function Rows<T>({label,items,onChange,create,identity,children}:{label:string;items:T[];onChange:(items:T[])=>void;create:()=>T;identity:(item:T)=>string;children:(item:T,update:(item:T)=>void,index:number)=>ReactNode}) {
  const c=useOnlineCopy()
  function move(index:number,delta:number) { const copy=[...items]; [copy[index],copy[index+delta]]=[copy[index+delta]!,copy[index]!];onChange(copy) }
  return <section className="online-array"><h3>{label}</h3>{items.map((item,index)=><div className="online-array-row" key={identity(item)}>
    <div className="online-row-actions"><span>{label} {index+1}</span><Button size="sm" variant="ghost" aria-label={`${c.up} ${label} ${index+1}`} isDisabled={index===0} onPress={()=>move(index,-1)}>↑</Button><Button size="sm" variant="ghost" aria-label={`${c.down} ${label} ${index+1}`} isDisabled={index===items.length-1} onPress={()=>move(index,1)}>↓</Button><Button size="sm" variant="ghost" aria-label={`${c.remove} ${label} ${index+1}`} onPress={()=>onChange(items.filter((_,i)=>i!==index))}>{c.remove}</Button></div>
    {children(item,next=>onChange(items.map((value,i)=>i===index?next:value)),index)}
  </div>)}<Button size="sm" variant="outline" onPress={()=>onChange([...items,create()])}>{c.add} {label}</Button></section>
}

export function BlockForm({block,onChange,label}:{block:Block;onChange:(block:Block)=>void;label:string}) {
  const c=useOnlineCopy()
  const [offsets,setOffsets]=useState<Record<string,string>>({})
  return <fieldset className="online-block"><legend>{label}</legend>
    {block.sentences.map((sentence,index)=><div className="online-sentence" key={sentence.id}>
      <span className="online-field-hint">{c.sentence} {index+1}</span>
      {sentence.spans.map((span,spanIndex)=><div className="online-span" key={spanIndex}>
        <label className="content-field"><span>{c.span} {spanIndex+1}</span><textarea rows={Math.min(8,Math.max(2,Math.ceil(span.text.length/35)))} value={span.text} maxLength={100000} onChange={e=>onChange({...block,sentences:block.sentences.map((s,i)=>i===index?{...s,spans:s.spans.map((p,j)=>j===spanIndex?{...p,text:e.target.value}:p)}:s)})}/></label>
        <label className="content-field"><span>{c.font}</span><select value={span.fontRole} onChange={e=>onChange({...block,sentences:block.sentences.map((s,i)=>i===index?{...s,spans:s.spans.map((p,j)=>j===spanIndex?{...p,fontRole:e.target.value as typeof span.fontRole}:p)}:s)})}>{(['body','scripture','emphasis','reference','foreignText','symbol'] as const).map(role=><option key={role} value={role}>{c[role]}</option>)}</select></label>
        {sentence.spans.length>1 && <Button size="sm" variant="ghost" onPress={()=>onChange({...block,sentences:block.sentences.map((s,i)=>i===index?{...s,spans:s.spans.filter((_,j)=>j!==spanIndex)}:s)})}>{c.remove} {c.span}</Button>}
      </div>)}
      <div className="online-row-actions"><Button size="sm" variant="outline" onPress={()=>onChange({...block,sentences:block.sentences.map((s,i)=>i===index?{...s,spans:[...s.spans,{text:'',fontRole:'body'}]}:s)})}>{c.add} {c.span}</Button>
        <TextField value={offsets[sentence.id]??''} onChange={value=>setOffsets({...offsets,[sentence.id]:value})}><Label>{c.splitAt}</Label><Input type="number" min={1} max={Array.from(sentence.spans.map(s=>s.text).join('')).length-1}/></TextField>
        <Button size="sm" variant="outline" isDisabled={!Number.isInteger(Number(offsets[sentence.id])) || Number(offsets[sentence.id])<1 || Number(offsets[sentence.id])>=Array.from(sentence.spans.map(s=>s.text).join('')).length} onPress={()=>onChange(splitSentence(block,index,Number(offsets[sentence.id])))}>{c.split}</Button>
        {index<block.sentences.length-1 && <Button size="sm" variant="outline" onPress={()=>onChange(mergeSentence(block,index))}>{c.merge}</Button>}
      </div>
    </div>)}
    <details><summary>{c.align} / {c.indent}</summary><div className="online-style-fields">
      <label className="content-field"><span>{c.align}</span><select value={block.style.align??'left'} onChange={e=>onChange({...block,style:{...block.style,align:e.target.value as Block['style']['align']}})}>{(['left','center','right','justify'] as const).map(align=><option key={align} value={align}>{c[align]}</option>)}</select></label>
      {([['indent',c.indent],['firstLineIndent',c.firstIndent],['spaceAfter',c.spacing]] as const).map(([key,title])=><label className="content-field" key={key}><span>{title}</span><input type="number" step="0.1" min={key==='firstLineIndent'?-10:0} max={20} value={block.style[key]} onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))onChange({...block,style:{...block.style,[key]:e.target.valueAsNumber}})}}/></label>)}
    </div></details>
  </fieldset>
}

function Blocks({blocks,onChange,label}:{blocks:Block[];onChange:(blocks:Block[])=>void;label:string}) {
  return <Rows label={label} items={blocks} onChange={onChange} create={()=>newBlock(blocks.at(-1))} identity={block=>block.id}>{(block,update,index)=><BlockForm label={`${label} ${index+1}`} block={block} onChange={update}/>}</Rows>
}
function Items({items,onChange,label}:{items:Item[];onChange:(items:Item[])=>void;label:string}) {
  const c=useOnlineCopy()
  return <Rows label={label} items={items} onChange={onChange} create={()=>({id:crypto.randomUUID(),blocks:[newBlock(items.at(-1)?.blocks.at(-1))]})} identity={item=>item.id}>{(item,update)=><>
    {item.title ? <><BlockForm label={c.heading} block={item.title} onChange={title=>update({...item,title})}/><Button size="sm" variant="ghost" onPress={()=>{const {title:_,...rest}=item;update(rest)}}>{c.remove} {c.heading}</Button></> : <Button size="sm" variant="outline" onPress={()=>update({...item,title:newBlock()})}>{c.add} {c.heading}</Button>}
    <Blocks label={c.paragraph} blocks={item.blocks} onChange={blocks=>update({...item,blocks})}/>
  </>}</Rows>
}

export function StructuredComponentForm({component,onChange,disabled=false}:{component:Component;onChange:(component:Component)=>void;disabled?:boolean}) {
  const c=useOnlineCopy()
  let fields:ReactNode
  switch(component.type) {
    case 'cover': {
      const cover=component.cover
      fields=<>{(['welcome','weeklyVerses'] as const).map(key=><Blocks key={key} label={c[key]} blocks={cover[key]} onChange={blocks=>onChange({...component,cover:{...cover,[key]:blocks}})}/>)}{(['worship','work','wordQuestions'] as const).map(key=><Items key={key} label={c[key]} items={cover[key]} onChange={items=>onChange({...component,cover:{...cover,[key]:items}})}/>)}</>
      break
    }
    case 'bodySection': {
      const body=component.bodySection, update=(value:typeof body)=>onChange({...component,bodySection:value})
      fields=<>
        <label className="content-field"><span>{c.kind}</span><select value={body.kind} onChange={e=>update({...body,kind:e.target.value as typeof body.kind})}>{(['sermon','testimony','teaching','reflection','unknown'] as const).map(kind=><option key={kind} value={kind}>{c[kind]}</option>)}</select></label>
        <BlockForm label={c.heading} block={body.title} onChange={title=>update({...body,title})}/>
        {body.subtitle ? <BlockForm label={c.subtitle} block={body.subtitle} onChange={subtitle=>update({...body,subtitle})}/> : <Button variant="outline" size="sm" onPress={()=>update({...body,subtitle:newBlock(body.title)})}>{c.add} {c.subtitle}</Button>}
        {body.header && <>
          <BlockForm label={c.lectureDate} block={body.header.lectureDate} onChange={lectureDate=>update({...body,header:{...body.header!,lectureDate}})}/>
          <Rows label={c.contributors} items={body.header.contributors} identity={item=>item.name.id} create={()=>({role:'speaker' as const,name:newBlock()})} onChange={contributors=>update({...body,header:{...body.header!,contributors}})}>{(person,change)=><><label className="content-field"><span>{c.kind}</span><select value={person.role} onChange={e=>change({...person,role:e.target.value as typeof person.role})}>{(['speaker','transcriber','editor'] as const).map(role=><option key={role} value={role}>{c[role]}</option>)}</select></label><BlockForm label={c[person.role]} block={person.name} onChange={name=>change({...person,name})}/></>}</Rows>
        </>}
        <Rows label={c.contributors} items={body.contributors??[]} identity={item=>item.name.id} create={()=>({role:'speaker' as const,name:newBlock()})} onChange={contributors=>update({...body,contributors})}>{(person,change)=><><label className="content-field"><span>{c.kind}</span><select value={person.role} onChange={e=>change({...person,role:e.target.value as typeof person.role})}>{(['speaker','transcriber','editor','author'] as const).map(role=><option key={role} value={role}>{c[role]}</option>)}</select></label><BlockForm label={c[person.role]} block={person.name} onChange={name=>change({...person,name})}/></>}</Rows>
        <Blocks label={c.paragraph} blocks={body.blocks} onChange={blocks=>update({...body,blocks})}/>
      </>
      break
    }
    case 'hymnLyrics':
      fields=<Rows label={c.hymnLyrics} items={component.hymnLyrics.hymns} identity={hymn=>hymn.id} create={()=>({id:crypto.randomUUID(),title:newBlock(),sections:[{id:crypto.randomUUID(),kind:'verse' as const,lines:[newBlock()]}]})} onChange={hymns=>onChange({...component,hymnLyrics:{hymns}})}>{(hymn,update)=><>
        <BlockForm label={c.heading} block={hymn.title} onChange={title=>update({...hymn,title})}/>
        {(['number','sourceLabel'] as const).map(key=>hymn[key] ? <BlockForm key={key} label={key==='number'?c.number:c.source} block={hymn[key]!} onChange={value=>update({...hymn,[key]:value})}/> : <Button key={key} size="sm" variant="outline" onPress={()=>update({...hymn,[key]:newBlock()})}>{c.add} {key==='number'?c.number:c.source}</Button>)}
        <Rows label={c.paragraph} items={hymn.sections} identity={section=>section.id} create={()=>({id:crypto.randomUUID(),kind:'verse' as const,lines:[newBlock()]})} onChange={sections=>update({...hymn,sections})}>{(section,change)=><><label className="content-field"><span>{c.kind}</span><select value={section.kind} onChange={e=>change({...section,kind:e.target.value as typeof section.kind})}>{(['verse','chorus','bridge'] as const).map(kind=><option key={kind} value={kind}>{c[kind]}</option>)}</select></label><Blocks label={c.paragraph} blocks={section.lines} onChange={lines=>change({...section,lines})}/></>}</Rows>
      </>}</Rows>
      break
    default: fields=<Items label={c[component.type]} items={component.items} onChange={items=>onChange({...component,items})}/>
  }
  return <fieldset disabled={disabled} className="online-component-form"><legend>{c[component.type]}</legend>{fields}</fieldset>
}

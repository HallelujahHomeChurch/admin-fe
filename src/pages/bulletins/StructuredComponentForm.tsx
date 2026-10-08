import {AlertDialog,Button} from '@hallelujahhomechurch/ui'
import {createContext,useContext,useRef,useState,type ReactNode} from 'react'
import {ArrowUp,ArrowDown} from 'lucide-react'
import {useOnlineCopy} from './online-copy'
import {newBlock,type Block,type Component,type Item} from './online-content'
import {BulletinTextEditor,BulletinBlocksEditor} from './BulletinTextEditor'

const FormDisabled=createContext(false)

function RemoveButton({label,onRemove}:{label:string;onRemove:()=>void}) {
  const c=useOnlineCopy(),[open,setOpen]=useState(false)
  return <><Button size="sm" variant="ghost" onPress={()=>setOpen(true)}>{label}</Button>{open&&<AlertDialog isOpen title={c.remove} description={c.deleteConfirm} confirmLabel={c.remove} cancelLabel={c.stay} onOpenChange={setOpen} onConfirm={()=>{setOpen(false);onRemove()}}/>}</>
}

function Rows<T>({label,items,onChange,create,identity,children}:{label:string;items:T[];onChange:(items:T[])=>void;create:()=>T;identity:(item:T)=>string;children:(item:T,update:(item:T)=>void,index:number)=>ReactNode}) {
  const c=useOnlineCopy()
  const root=useRef<HTMLElement>(null)
  function remove(index:number){onChange(items.filter((_,i)=>i!==index));requestAnimationFrame(()=>{const rows=root.current?.querySelectorAll<HTMLElement>(':scope > .online-array-row');const next=rows?.[Math.min(index,(rows?.length??0)-1)];(next?.querySelector<HTMLElement>('textarea,input,button')??root.current?.querySelector<HTMLElement>(':scope > button'))?.focus()})}
  function move(index:number,delta:number) { const copy=[...items]; [copy[index],copy[index+delta]]=[copy[index+delta]!,copy[index]!];onChange(copy) }
  return <section ref={root} className="online-array"><h3>{label}</h3>{items.map((item,index)=><div className="online-array-row" key={identity(item)}>
    <div className="online-row-actions"><span>{items.length>1?`${label} ${index+1}`:label}</span>{items.length>1&&<><Button size="sm" variant="ghost" aria-label={`${c.up} ${label} ${index+1}`} isDisabled={index===0} onPress={()=>move(index,-1)}><ArrowUp size={15} aria-hidden="true"/></Button><Button size="sm" variant="ghost" aria-label={`${c.down} ${label} ${index+1}`} isDisabled={index===items.length-1} onPress={()=>move(index,1)}><ArrowDown size={15} aria-hidden="true"/></Button></>}<RemoveButton label={`${c.remove} ${label} ${index+1}`} onRemove={()=>remove(index)}/></div>
    {children(item,next=>onChange(items.map((value,i)=>i===index?next:value)),index)}
  </div>)}<Button size="sm" variant="outline" onPress={()=>onChange([...items,create()])}>{c.add} {label}</Button></section>
}

export function BlockForm({block,onChange,label}:{block:Block;onChange:(block:Block)=>void;label:string}) {
  const c=useOnlineCopy(),disabled=useContext(FormDisabled)
  return <fieldset className="online-block">
    <BulletinTextEditor block={block} label={label} onChange={onChange} disabled={disabled}/>
    <details><summary>{c.align} / {c.indent}</summary><div className="online-style-fields">
      <label className="content-field"><span>{c.align}</span><select value={block.style.align??'left'} onChange={e=>onChange({...block,style:{...block.style,align:e.target.value as Block['style']['align']}})}>{(['left','center','right','justify'] as const).map(align=><option key={align} value={align}>{c[align]}</option>)}</select></label>
      {([['indent',c.indent],['firstLineIndent',c.firstIndent],['spaceAfter',c.spacing]] as const).map(([key,title])=><label className="content-field" key={key}><span>{title}</span><input type="number" step="any" min={key==='firstLineIndent'?-10:0} max={20} aria-invalid={!Number.isFinite(block.style[key])||block.style[key]<(key==='firstLineIndent'?-10:0)||block.style[key]>20} value={block.style[key]} onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))onChange({...block,style:{...block.style,[key]:e.target.valueAsNumber}})}}/><small className="online-field-hint">{key==='firstLineIndent'?-10:0}–20 em</small>{(block.style[key]<(key==='firstLineIndent'?-10:0)||block.style[key]>20)&&<span role="alert">{c.rangeError}</span>}</label>)}
    </div></details>
  </fieldset>
}

function Blocks({blocks,onChange,label,compact=false}:{blocks:Block[];onChange:(blocks:Block[])=>void;label:string;compact?:boolean}) {
  const disabled=useContext(FormDisabled)
  if(compact)return <BulletinBlocksEditor label={label} blocks={blocks} onChange={onChange} disabled={disabled}/>
  return <Rows label={label} items={blocks} onChange={onChange} create={()=>newBlock(blocks.at(-1))} identity={block=>block.id}>{(block,update,index)=><BlockForm label={blocks.length>1?`${label} ${index+1}`:label} block={block} onChange={update}/>}</Rows>
}
function Items({items,onChange,label}:{items:Item[];onChange:(items:Item[])=>void;label:string}) {
  const c=useOnlineCopy()
  return <Rows label={label} items={items} onChange={onChange} create={()=>({id:crypto.randomUUID(),blocks:[newBlock(items.at(-1)?.blocks.at(-1))]})} identity={item=>item.id}>{(item,update)=><>
    {item.title && <BlockForm label={c.heading} block={item.title} onChange={title=>update({...item,title})}/>}
    <Blocks compact label={c.content} blocks={item.blocks} onChange={blocks=>update({...item,blocks})}/>
  </>}</Rows>
}

export function StructuredComponentForm({component,onChange,disabled=false}:{component:Component;onChange:(component:Component)=>void;disabled?:boolean}) {
  const c=useOnlineCopy()
  let fields:ReactNode
  switch(component.type) {
    case 'cover': {
      const cover=component.cover
      fields=<>{(['welcome','worship','work','wordQuestions','weeklyVerses'] as const).map(key=><details className="online-cover-section" key={key} open={key==='welcome'}><summary>{c[key]}</summary>{key==='welcome'||key==='weeklyVerses'?<Blocks compact label={c[key]} blocks={cover[key]} onChange={blocks=>onChange({...component,cover:{...cover,[key]:blocks}})}/>:<Items label={c[key]} items={cover[key]} onChange={items=>onChange({...component,cover:{...cover,[key]:items}})}/>}</details>)}</>
      break
    }
    case 'bodySection': {
      const body=component.bodySection, update=(value:typeof body)=>onChange({...component,bodySection:value})
      fields=<>
        <label className="content-field"><span>{c.kind}</span><select value={body.kind} onChange={e=>update({...body,kind:e.target.value as typeof body.kind})}>{(['sermon','testimony','teaching','reflection','unknown'] as const).map(kind=><option key={kind} value={kind}>{c[kind]}</option>)}</select></label>
        <BlockForm label={c.heading} block={body.title} onChange={title=>update({...body,title})}/>
        {body.subtitle && <BlockForm label={c.subtitle} block={body.subtitle} onChange={subtitle=>update({...body,subtitle})}/>}
        {body.header && <details><summary>{c.headerContributors}</summary>
          <BlockForm label={c.lectureDate} block={body.header.lectureDate} onChange={lectureDate=>update({...body,header:{...body.header!,lectureDate}})}/>
          <Rows label={c.headerContributors} items={body.header.contributors} identity={item=>item.name.id} create={()=>({role:'speaker' as const,name:newBlock()})} onChange={contributors=>update({...body,header:{...body.header!,contributors}})}>{(person,change)=><><label className="content-field"><span>{c.kind}</span><select value={person.role} onChange={e=>change({...person,role:e.target.value as typeof person.role})}>{(['speaker','transcriber','editor'] as const).map(role=><option key={role} value={role}>{c[role]}</option>)}</select></label><BlockForm label={c[person.role]} block={person.name} onChange={name=>change({...person,name})}/></>}</Rows>
        </details>}
        <details open={Boolean(body.contributors?.length)}><summary>{c.sectionContributors}</summary><Rows label={c.sectionContributors} items={body.contributors??[]} identity={item=>item.name.id} create={()=>({role:'speaker' as const,name:newBlock()})} onChange={contributors=>update({...body,contributors})}>{(person,change)=><><label className="content-field"><span>{c.kind}</span><select value={person.role} onChange={e=>change({...person,role:e.target.value as typeof person.role})}>{(['speaker','transcriber','editor','author'] as const).map(role=><option key={role} value={role}>{c[role]}</option>)}</select></label><BlockForm label={c[person.role]} block={person.name} onChange={name=>change({...person,name})}/></>}</Rows></details>
        <Blocks label={c.paragraph} blocks={body.blocks} onChange={blocks=>update({...body,blocks})}/>
      </>
      break
    }
    case 'hymnLyrics':
      fields=<Rows label={c.hymnLyrics} items={component.hymnLyrics.hymns} identity={hymn=>hymn.id} create={()=>({id:crypto.randomUUID(),title:newBlock(),sections:[{id:crypto.randomUUID(),kind:'verse' as const,lines:[newBlock()]}]})} onChange={hymns=>onChange({...component,hymnLyrics:{hymns}})}>{(hymn,update)=><>
        <BlockForm label={c.heading} block={hymn.title} onChange={title=>update({...hymn,title})}/>
        {(['number','sourceLabel'] as const).map(key=>hymn[key] ? <BlockForm key={key} label={key==='number'?c.number:c.source} block={hymn[key]!} onChange={value=>update({...hymn,[key]:value})}/> : <Button key={key} size="sm" variant="outline" onPress={()=>update({...hymn,[key]:newBlock()})}>{c.add} {key==='number'?c.number:c.source}</Button>)}
        <Rows label={c.paragraph} items={hymn.sections} identity={section=>section.id} create={()=>({id:crypto.randomUUID(),kind:'verse' as const,lines:[newBlock()]})} onChange={sections=>update({...hymn,sections})}>{(section,change)=><><label className="content-field"><span>{c.kind}</span><select value={section.kind} onChange={e=>change({...section,kind:e.target.value as typeof section.kind})}>{(['verse','chorus','bridge'] as const).map(kind=><option key={kind} value={kind}>{c[kind]}</option>)}</select></label><Blocks compact label={c.hymnLyrics} blocks={section.lines} onChange={lines=>change({...section,lines})}/></>}</Rows>
      </>}</Rows>
      break
    default: fields=<Items label={c[component.type]} items={component.items} onChange={items=>onChange({...component,items})}/>
  }
  return <FormDisabled.Provider value={disabled}><fieldset disabled={disabled} className="online-component-form"><legend>{c[component.type]}</legend>{fields}</fieldset></FormDisabled.Provider>
}

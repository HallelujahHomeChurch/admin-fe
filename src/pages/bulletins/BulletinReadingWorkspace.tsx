import {Button,bulletinBlocks} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinDocument} from '@hallelujahhomechurch/hhc-web-client'
import {useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import {ComponentTree} from './ComponentTree'
import {ReadableBulletinSection} from './ReadableBulletinSection'
import {componentSourcePages,type Component} from './online-content'
import {useOnlineCopy} from './online-copy'

type Props={
  components:Component[]
  current?:Component
  original?:OnlineBulletinDocument
  compact:boolean
  comparing:boolean
  editing:boolean
  canEdit:boolean
  disabled:boolean
  form:ReactNode
  preview:ReactNode
  onSelect:(id:string)=>void
  onEdit:()=>void
  onFinish:()=>void
  onCompare:(page:number)=>void
  onClose:()=>void
}

export function BulletinReadingWorkspace({components,current,original,compact,comparing,editing,canEdit,disabled,form,preview,onSelect,onEdit,onFinish,onCompare,onClose}:Props){
  const c=useOnlineCopy(),catalogId=useId(),sourceId=useId()
  const [open,setOpen]=useState(false)
  const sheet=useRef<HTMLDivElement>(null),sourceHeading=useRef<HTMLHeadingElement>(null),compareButtonId=useId()
  const editPosition=useRef<{target:HTMLElement;range?:Range;start?:number|null;end?:number|null}|null>(null)
  const scroll=useRef<{element:Element;top:number;left:number}[]>([])
  const previousComparison=useRef(comparing)
  const pages=componentSourcePages(original,current?.id)
  useLayoutEffect(()=>{
    if(comparing)sourceHeading.current?.focus()
    else if(previousComparison.current){
      const saved=editPosition.current
      if(editing&&saved&&sheet.current?.contains(saved.target)){
        saved.target.focus({preventScroll:true})
        if(saved.range&&saved.target.contains(saved.range.commonAncestorContainer)){
          const selection=window.getSelection()
          selection?.removeAllRanges()
          selection?.addRange(saved.range)
        }else if((saved.target instanceof HTMLInputElement||saved.target instanceof HTMLTextAreaElement)&&saved.start!=null){
          saved.target.setSelectionRange(saved.start,saved.end??saved.start)
        }
      }else document.getElementById(compareButtonId)?.focus({preventScroll:true})
      for(const {element,top,left} of scroll.current){element.scrollTop=top;element.scrollLeft=left}
    }
    previousComparison.current=comparing
  },[comparing,editing,compareButtonId])
  function rememberSelection(target:HTMLElement){
    if(!target.matches('[contenteditable="true"],input,textarea,select'))return
    const selection=window.getSelection()
    const range=selection?.rangeCount&&target.contains(selection.getRangeAt(0).commonAncestorContainer)?selection.getRangeAt(0).cloneRange():undefined
    const field=target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement?target:undefined
    editPosition.current={target,range,start:field?.selectionStart,end:field?.selectionEnd}
  }
  function openOriginal(){
    if(document.activeElement instanceof HTMLElement&&sheet.current?.contains(document.activeElement))rememberSelection(document.activeElement)
    scroll.current=[]
    for(let el:Element|null=sheet.current;el;el=el.parentElement)scroll.current.push({element:el,top:el.scrollTop,left:el.scrollLeft})
    const anchor=editing?editPosition.current?.range?.startContainer:undefined
    const activeBlock=(anchor instanceof Element?anchor:anchor?.parentElement)?.closest<HTMLElement>('[data-edit-block]')?.dataset.editBlock
    const block=original&&activeBlock?bulletinBlocks(original).find(entry=>entry.componentId===current?.id&&entry.block.id===activeBlock)?.block:undefined
    onCompare(block?.sentences.find(sentence=>sentence.source)?.source?.page??pages[0]??1)
  }
  return <div className="online-reading-workspace">
    {compact&&<Button variant="outline" className="online-catalog-toggle" aria-expanded={open} aria-controls={catalogId} onPress={()=>setOpen(!open)}>{c.catalog}</Button>}
    <div id={catalogId} className="online-reading-catalog" hidden={compact&&!open}>
      {!compact&&<h2>{c.catalog}</h2>}
      <ComponentTree components={components} sourceDocument={original} selected={current?.id??''} onSelect={id=>{setOpen(false);editPosition.current=null;onSelect(id)
        if(compact)requestAnimationFrame(()=>sheet.current?.querySelector<HTMLElement>('article h2')?.focus())}}/>
    </div>
    <div className="online-reading-panes" data-comparing={comparing}>
      <div ref={sheet} hidden={comparing&&compact} className="online-reading-sheet" onBlurCapture={e=>rememberSelection(e.target)}>
        {current&&<small>{c[current.type]}{pages.length>0&&<> · {c.sourcePages} {pages.join(', ')}</>}</small>}
        {editing?form:current&&<ReadableBulletinSection component={current}/>}
        <footer>
          {canEdit&&<Button variant="outline" size="sm" isDisabled={disabled} onPress={editing?onFinish:onEdit}>{editing?c.finishSection:c.editSection}</Button>}
          <Button variant="ghost" size="sm" id={compareButtonId} aria-expanded={comparing} aria-controls={sourceId} onPress={comparing?onClose:openOriginal}>{comparing?c.closeOriginal:c.compareOriginal}</Button>
        </footer>
      </div>
      {comparing&&<aside className="online-reading-original" id={sourceId}>
        <div className="online-reading-original-heading"><h2 ref={sourceHeading} tabIndex={-1}>{c.original}</h2><Button variant="outline" size="sm" onPress={onClose}>{c.returnSection}</Button></div>
        {preview}
      </aside>}
    </div>
  </div>
}

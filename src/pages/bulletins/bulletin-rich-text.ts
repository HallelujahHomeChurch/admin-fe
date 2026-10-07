import type {JSONContent,Editor} from '@tiptap/core'
import {newBlock,type Block,type Sentence} from './online-content'

export function focusBulletinParagraph(row:HTMLElement,sentenceId?:string) {
  const target=row.closest<HTMLElement>('[contenteditable]')??row.querySelector<HTMLElement>('[contenteditable]')??row
  for(let parent=target.parentElement;parent;parent=parent.parentElement)if(parent instanceof HTMLDetailsElement)parent.open=true
  const editor=(target as HTMLElement & {editor?:Editor}).editor
  if(editor){
    let position=row===target?1:editor.view.posAtDOM(row,0)
    let sentencePosition:number|undefined
    if(sentenceId)editor.state.doc.descendants((node,offset)=>{if(sentencePosition===undefined&&node.isText&&node.marks.some(mark=>mark.type.name==='sentenceIdentity'&&mark.attrs.id===sentenceId))sentencePosition=offset})
    position=sentencePosition??position
    editor.commands.setTextSelection(position)
  }
  target.focus({preventScroll:true})
  row.scrollIntoView({block:'nearest'})
}

export function pasteTextHTML(html:string):string {
  const parsed=new DOMParser().parseFromString(html,'text/html')
  parsed.querySelectorAll('script,style').forEach(element=>element.remove())
  parsed.querySelectorAll('br').forEach(element=>element.replaceWith('\n'))
  parsed.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6').forEach(element=>element.append('\n'))
  const escaped=document.createElement('div')
  escaped.textContent=(parsed.body.textContent??'').replace(/\n+$/,'')
  return escaped.innerHTML.replace(/\n/g,'<br>')
}

export function blocksToRichText(blocks:Block[]):JSONContent {
  return {type:'doc',content:blocks.flatMap(block=>(blockToRichText(block).content??[]).map(paragraph=>({...paragraph,attrs:{blockId:block.id}})))}
}

export function richTextToBlocks(doc:JSONContent,previous:Block[],history:Block[]=previous):Block[] {
  const used=new Set<string>()
  return (doc.content??[]).map(paragraph=>{
    const original=previous.find(block=>block.id===paragraph.attrs?.blockId)??history.find(block=>block.id===paragraph.attrs?.blockId)
    const block=original&&!used.has(original.id)?original:newBlock(previous.at(-1))
    used.add(block.id)
    return richTextToBlock({type:'doc',content:[paragraph]},block,history.find(known=>known.id===block.id)?.sentences)
  })
}

/** Sentence identities stay in the document; formatting runs are not form fields. */
export function blockToRichText(block:Block):JSONContent {
  return {type:'doc',content:[{type:'paragraph',content:block.sentences.flatMap(sentence=>sentence.spans.flatMap(span=>{
    const marks=[{type:'sentenceIdentity',attrs:{id:sentence.id}},{type:'bulletinStyle',attrs:{fontRole:span.fontRole,fontSize:span.fontSize??null}}]
    return span.text.split('\n').flatMap((text,index)=>[...(index?[{type:'hardBreak',marks}]:[]),...(text?[{type:'text',text,marks}]:[])])
  }))}]}
}

export function richTextToBlock(doc:JSONContent,previous:Block,history:Sentence[]=previous.sentences):Block {
  const sentences:Sentence[]=[]
  const known=new Map([...history,...previous.sentences].map(s=>[s.id,s]))
  const used=new Set<string>()
  const roles=new Set(['body','scripture','emphasis','reference','foreignText','symbol'])
  function append(text:string,node:JSONContent) {
    if(!text)return
    const identity=node.marks?.find(m=>m.type==='sentenceIdentity')?.attrs?.id as string|undefined
    let id=identity&&known.has(identity)?identity:sentences.at(-1)?.id??previous.sentences[0]?.id??crypto.randomUUID()
    if(used.has(id)&&sentences.at(-1)?.id!==id)id=crypto.randomUUID()
    let sentence=sentences.at(-1)
    if(sentence?.id!==id){sentence={...known.get(id),id,spans:[]};sentences.push(sentence);used.add(id)}
    const style=node.marks?.find(m=>m.type==='bulletinStyle')?.attrs
    const fontRole=roles.has(style?.fontRole)?style!.fontRole:'body'
    const fontSize=typeof style?.fontSize==='number'&&Number.isFinite(style.fontSize)?style.fontSize:undefined
    const last=sentence.spans.at(-1)
    if(last&&last.fontRole===fontRole&&last.fontSize===fontSize)last.text+=text
    else sentence.spans.push({text,fontRole,...(fontSize===undefined?{}:{fontSize})})
  }
  for(const [index,paragraph] of (doc.content??[]).entries()) {
    if(index)append('\n',paragraph.content?.[0]??{})
    for(const node of paragraph.content??[])append(node.type==='hardBreak'?'\n':node.text??'',node)
  }
  if(!sentences.length)sentences.push({id:previous.sentences[0]?.id??crypto.randomUUID(),spans:[{text:'',fontRole:'body'}]})
  return {...previous,sentences}
}

import {Extension,Mark} from '@tiptap/core'
import {EditorContent,useEditor,useEditorState} from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {useEffect,useId,useRef} from 'react'
import {Button} from '@hallelujahhomechurch/ui'
import {Undo2,Redo2} from 'lucide-react'
import type {Block} from './online-content'
import {blockToRichText,richTextToBlock,blocksToRichText,richTextToBlocks,pasteTextHTML} from './bulletin-rich-text'
import {useOnlineCopy} from './online-copy'

const SentenceIdentity=Mark.create({name:'sentenceIdentity',addAttributes:()=>({id:{default:null}}),renderHTML:({mark})=>['span',{'data-sentence-id':mark.attrs.id},0]})
const BulletinStyle=Mark.create({name:'bulletinStyle',addAttributes:()=>({fontRole:{default:'body'},fontSize:{default:null}}),renderHTML:({mark})=>['span',{'data-font-role':mark.attrs.fontRole},0]})
const BlockIdentity=Extension.create({name:'blockIdentity',addGlobalAttributes:()=>[{types:['paragraph'],attributes:{blockId:{default:null,renderHTML:attrs=>attrs.blockId?{'data-edit-block':attrs.blockId}:{}}}}]})
const extensions=[StarterKit.configure({bold:false,italic:false,link:false,underline:false,strike:false,code:false,codeBlock:false,heading:false,blockquote:false,bulletList:false,orderedList:false,listItem:false,horizontalRule:false}),SentenceIdentity,BulletinStyle,BlockIdentity]


export function BulletinTextEditor({block,label,onChange,disabled=false}:{block:Block;label:string;onChange:(value:Block)=>void;disabled?:boolean}) {
  return <BulletinBlocksEditor blocks={[block]} label={label} onChange={blocks=>onChange(blocks[0]!)} disabled={disabled} single/>
}

export function BulletinBlocksEditor({blocks,label,onChange,disabled=false,single=false}:{blocks:Block[];label:string;onChange:(value:Block[])=>void;disabled?:boolean;single?:boolean}) {
  const c=useOnlineCopy(),labelId=useId(),value=useRef(blocks),change=useRef(onChange)
  const synchronized=useRef(blocks)
  // Keep trusted metadata for nodes restored by undo; pasted HTML never imports IDs.
  const history=useRef(new Map<string,Block>())
  for(const block of blocks){const known=history.current.get(block.id);history.current.set(block.id,{...block,sentences:[...new Map([...(known?.sentences??[]),...block.sentences].map(sentence=>[sentence.id,sentence])).values()]})}
  value.current=blocks;change.current=onChange
  const content=single?blockToRichText(blocks[0]!):blocksToRichText(blocks)
  const editor=useEditor({extensions,content,editable:!disabled,editorProps:{attributes:{role:'textbox','aria-multiline':'true','aria-labelledby':labelId},transformPastedHTML:pasteTextHTML},onUpdate:({editor})=>{
    const next=single?[richTextToBlock(editor.getJSON(),value.current[0]!,history.current.get(value.current[0]!.id)?.sentences)]:richTextToBlocks(editor.getJSON(),value.current,[...history.current.values()])
    if(!single){
      const transaction=editor.state.tr
      editor.state.doc.forEach((node,offset,index)=>{if(node.attrs.blockId!==next[index]?.id)transaction.setNodeMarkup(offset,undefined,{...node.attrs,blockId:next[index]!.id})})
      if(transaction.docChanged)editor.view.dispatch(transaction.setMeta('preventUpdate',true).setMeta('addToHistory',false))
    }
    value.current=next
    synchronized.current=next
    change.current(next)
  }})
  const state=useEditorState({editor,selector:({editor:e})=>({role:e?.getAttributes('bulletinStyle').fontRole??'body',undo:e?.can().undo()??false,redo:e?.can().redo()??false})})
  useEffect(()=>{editor?.setEditable(!disabled,false)},[editor,disabled])
  useEffect(()=>{if(editor&&!editor.isFocused&&!(blocks.length===synchronized.current.length&&blocks.every((block,index)=>block===synchronized.current[index]))){const next=single?blockToRichText(blocks[0]!):blocksToRichText(blocks);editor.commands.setContent(next,{emitUpdate:false});synchronized.current=blocks}},[editor,blocks,single])
  return <div className="online-text-editor" data-edit-block={single?blocks[0]!.id:undefined}>
    <label id={labelId}>{label}</label>
    <div className="online-text-surface">
      <div className="online-text-tools" role="group" aria-label={c.formatText} onMouseDown={event=>event.preventDefault()}>
        {(['body','emphasis','scripture'] as const).map(role=><Button key={role} size="sm" variant="ghost" aria-pressed={state?.role===role} isDisabled={disabled} onPress={()=>editor?.chain().focus().setMark('bulletinStyle',{fontRole:role}).run()}>{c[role]}</Button>)}
        <span className="online-text-history"><Button size="sm" variant="ghost" aria-label={c.undo} isDisabled={disabled||!state?.undo} onPress={()=>editor?.chain().focus().undo().run()}><Undo2 size={15}/></Button><Button size="sm" variant="ghost" aria-label={c.redo} isDisabled={disabled||!state?.redo} onPress={()=>editor?.chain().focus().redo().run()}><Redo2 size={15}/></Button></span>
      </div>
      <EditorContent editor={editor}/>
    </div>
  </div>
}

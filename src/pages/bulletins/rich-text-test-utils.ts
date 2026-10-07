import {act,screen,waitFor} from '@testing-library/react'
import type {Editor} from '@tiptap/core'

// jsdom has no layout metrics; ProseMirror requests these when locating text.
Range.prototype.getClientRects??=()=>Object.assign([],{item:()=>null})
Range.prototype.getBoundingClientRect??=()=>new DOMRect()

export function textEditor(text:string):HTMLElement {
  const element=screen.getAllByRole('textbox',{hidden:true}).find(element=>element.textContent===text)
  if(!element)throw new Error(`No rich-text editor contains ${text}`)
  return element
}
export const findTextEditor=(text:string)=>waitFor(()=>textEditor(text))
export function replaceEditorText(element:HTMLElement,text:string) {
  // Tiptap attaches its public Editor instance to the editable DOM element.
  const editor=(element as HTMLElement & {editor:Editor}).editor
  act(()=>{editor.commands.insertContentAt({from:1,to:editor.state.doc.content.size-1},text)})
}

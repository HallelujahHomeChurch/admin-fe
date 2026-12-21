import {fireEvent,render,screen} from '@testing-library/react'
import {useState} from 'react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {LocaleProvider} from '../../preferences/locale-context'
import {BulletinReadingWorkspace} from './BulletinReadingWorkspace'
import {BulletinTextEditor} from './BulletinTextEditor'
import {newBlock,type Component} from './online-content'
import {target} from './simplified-publication-fixtures'
import {textEditor} from './rich-text-test-utils'

function setup(secondPage?:number){
  const block=newBlock(),box={x:0,y:0,width:1,height:.1}
  block.sentences=[
    {id:'first',spans:[{text:'Alpha',fontRole:'body'}],source:{page:2,box}},
    {id:'second',spans:[{text:'Bravo',fontRole:'body'}],...(secondPage?{source:{page:secondPage,box}}:{})},
  ]
  const current:Component={id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}}
  const original={...target.local!.document,components:[current],sourcePageCount:4}
  const onCompare=vi.fn()
  function Workspace(){
    const [comparing,setComparing]=useState(false)
    return <main className="workspace"><BulletinReadingWorkspace components={[current]} current={current} original={original} compact comparing={comparing} editing canEdit disabled={false}
      form={<BulletinTextEditor block={block} label="Text" onChange={()=>{}}/>} preview={null} onSelect={()=>{}} onEdit={()=>{}} onFinish={()=>{}}
      onCompare={page=>{onCompare(page);setComparing(true)}} onClose={()=>setComparing(false)}/></main>
  }
  render(<LocaleProvider><Workspace/></LocaleProvider>)
  const editor=textEditor('AlphaBravo')
  editor.focus()
  const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT)
  walker.nextNode()
  const range=document.createRange()
  range.setStart(walker.nextNode()!,1)
  range.collapse(true)
  const selection=window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  return {editor,onCompare}
}

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})

describe('compact original comparison',()=>{
  it.each([[4,4],[undefined,2]])('opens the selected sentence source or the paragraph fallback (%s)',(page,expected)=>{
    const {onCompare}=setup(page)
    fireEvent.click(screen.getByRole('button',{name:'Compare original'}))
    expect(onCompare).toHaveBeenCalledWith(expected)
  })

  it('preserves the sentence selection across focus changes on non-editable controls',()=>{
    const {editor,onCompare}=setup(4)
    const compare=screen.getByRole('button',{name:'Compare original'})
    fireEvent.blur(editor)
    compare.focus()
    fireEvent.click(compare)
    expect(onCompare).toHaveBeenCalledWith(4)
    fireEvent.click(screen.getByRole('button',{name:'Return to section'}))
    expect(editor).toHaveFocus()
  })

  it('keeps the returned caret visible when the keyboard reduces the viewport',()=>{
    const viewport=Object.assign(new EventTarget(),{height:600,offsetTop:0})
    vi.stubGlobal('visualViewport',viewport)
    setup(4)
    const workspace=screen.getByRole('main')
    workspace.scrollTop=400
    vi.spyOn(workspace,'getBoundingClientRect').mockReturnValue(new DOMRect(0,0,390,600))
    vi.spyOn(Range.prototype,'getBoundingClientRect').mockReturnValue(new DOMRect(10,500,0,18))
    fireEvent.click(screen.getByRole('button',{name:'Compare original'}))
    fireEvent.click(screen.getByRole('button',{name:'Return to section'}))
    expect(workspace.scrollTop).toBe(400)
    viewport.height=320
    viewport.dispatchEvent(new Event('resize'))
    expect(workspace.scrollTop).toBeGreaterThan(400)
  })

  it.each([[-200,true],[200,false]])('reveals the restored caret only when outside the reading area (%i)',(top,shouldScroll)=>{
    const {editor}=setup(4)
    const workspace=screen.getByRole('main')
    workspace.scrollTop=900
    vi.spyOn(workspace,'getBoundingClientRect').mockReturnValue(new DOMRect(0,0,390,600))
    vi.spyOn(Range.prototype,'getBoundingClientRect').mockReturnValue(new DOMRect(10,top,0,18))
    fireEvent.click(screen.getByRole('button',{name:'Compare original'}))
    fireEvent.click(screen.getByRole('button',{name:'Return to section'}))
    expect(editor).toHaveFocus()
    if(shouldScroll)expect(workspace.scrollTop).toBeLessThan(900)
    else expect(workspace.scrollTop).toBe(900)
  })
})

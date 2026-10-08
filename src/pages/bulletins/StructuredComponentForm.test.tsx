import {act,render,screen,fireEvent,within} from '@testing-library/react'
import {useState} from 'react'
import type {Editor} from '@tiptap/core'
import {BulletinBlocksEditor} from './BulletinTextEditor'
import {focusBulletinParagraph} from './bulletin-rich-text'
import {describe,it,expect,vi} from 'vitest'
import {LocaleProvider} from '../../preferences/locale-context'
import {StructuredComponentForm} from './StructuredComponentForm'
import {newBlock,type Component} from './online-content'
import {textEditor,replaceEditorText} from './rich-text-test-utils'

describe('structured component form',()=>{
  it('locates the requested paragraph inside a grouped editor',()=>{
    const blocks=[newBlock(),newBlock()];blocks[0]!.sentences[0]!.spans[0]!.text='第一段';blocks[1]!.sentences[0]!.spans[0]!.text='最後段'
    render(<LocaleProvider><BulletinBlocksEditor blocks={blocks} label="內容" onChange={()=>{}}/></LocaleProvider>)
    const element=textEditor('第一段最後段') as HTMLElement & {editor:Editor}
    const row=element.querySelectorAll('p')[1]!
    row.scrollIntoView=vi.fn()
    act(()=>focusBulletinParagraph(row))
    expect(element.editor.state.selection.$from.parent.attrs.blockId).toBe(blocks[1]!.id)
    expect(row.scrollIntoView).toHaveBeenCalledWith({block:'nearest'})
  })
  it('restores paragraph styles and sentence identities through delete, undo and redo',()=>{
    const first=newBlock(),second=newBlock()
    first.sentences=[{id:'first',spans:[{text:'甲',fontRole:'body'}]},{id:'second',spans:[{text:'乙',fontRole:'emphasis'}]}]
    second.style.indent=3;second.sentences[0]!.spans[0]!.text='下一段'
    let current=[first,second]
    function Controlled(){const [blocks,setBlocks]=useState(current);return <BulletinBlocksEditor blocks={blocks} label="內容" onChange={value=>{current=value;setBlocks(value)}}/>}
    render(<LocaleProvider><Controlled/></LocaleProvider>)
    const editor=(textEditor('甲乙下一段') as HTMLElement & {editor:Editor}).editor
    act(()=>{editor.commands.deleteRange({from:2,to:3})})
    expect(current[0]!.sentences).toHaveLength(1)
    act(()=>{editor.commands.undo()})
    expect(current[0]!.sentences).toEqual(first.sentences)
    act(()=>{editor.commands.redo()})
    expect(current[0]!.sentences).toHaveLength(1)
    act(()=>{editor.commands.undo();editor.commands.deleteRange({from:editor.state.doc.firstChild!.nodeSize,to:editor.state.doc.content.size})})
    expect(current).toHaveLength(1)
    act(()=>{editor.commands.undo()})
    expect(current[1]).toEqual(second)
    act(()=>{editor.commands.redo()})
    expect(current).toHaveLength(1)
  })
  it.each(['backSummary','announcements','victoriesAndPrayers'] as const)('groups %s items without exposing formatting runs',type=>{
    const block=newBlock();block.sentences[0]!.spans=[{text:'一般',fontRole:'body'},{text:'重點',fontRole:'emphasis'},{text:'經文',fontRole:'scripture'}]
    const change=vi.fn()
    render(<LocaleProvider><StructuredComponentForm component={{id:type,type,items:[{id:'item',blocks:[block]}]}} onChange={change}/></LocaleProvider>)
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    expect(textEditor('一般重點經文')).toBeVisible()
    expect(change).not.toHaveBeenCalled()
    replaceEditorText(textEditor('一般重點經文'),'修訂')
    expect(change.mock.lastCall![0].items[0].blocks[0].sentences[0].id).toBe(block.sentences[0]!.id)
  })
  it('groups Welcome runs and hymn lines into semantic editors',()=>{
    const block=newBlock();block.sentences[0]!.spans=[{text:'歡迎',fontRole:'body'},{text:'一起',fontRole:'emphasis'},{text:'敬拜',fontRole:'body'}]
    const {unmount}=render(<LocaleProvider><StructuredComponentForm component={{id:'cover',type:'cover',cover:{welcome:[block],worship:[],work:[],wordQuestions:[],weeklyVerses:[]}}} onChange={()=>{}}/></LocaleProvider>)
    expect(textEditor('歡迎一起敬拜')).toBeVisible()
    expect(screen.queryByText('Welcome 1')).not.toBeInTheDocument()
    unmount()
    const next=newBlock();next.sentences[0]!.spans[0]!.text='第二行'
    render(<LocaleProvider><StructuredComponentForm component={{id:'hymns',type:'hymnLyrics',hymnLyrics:{hymns:[{id:'song',title:newBlock(),sections:[{id:'verse',kind:'verse',lines:[block,next]}]}]}}} onChange={()=>{}}/></LocaleProvider>)
    expect(textEditor('歡迎一起敬拜第二行').querySelectorAll('p')).toHaveLength(2)
    expect(screen.getAllByRole('textbox')).toHaveLength(2)
  })
  it('edits a span without replacing its sentence ID and exposes explicit array actions',()=>{
    const block=newBlock();block.sentences[0]!.spans[0]!.text='Original sentence'
    const component:Component={id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}}
    const change=vi.fn()
    render(<LocaleProvider><StructuredComponentForm component={component} onChange={change}/></LocaleProvider>)
    expect(change).not.toHaveBeenCalled()
    replaceEditorText(textEditor('Original sentence'),'Corrected sentence')
    const edited=change.mock.lastCall![0] as typeof component
    expect(edited.bodySection.blocks[0]!.sentences[0]!.id).toBe(block.sentences[0]!.id)
    expect(edited.bodySection.blocks[0]!.sentences[0]!.spans[0]!.text).toBe('Corrected sentence')
    expect(screen.getByRole('button',{name:'Add Paragraph'})).toBeVisible()
    expect(screen.queryByRole('button',{name:'Split sentence'})).not.toBeInTheDocument()
  })
  it('requires confirmation before removing a paragraph',()=>{
    const block=newBlock();block.sentences[0]!.spans[0]!.text='Keep this paragraph'
    const change=vi.fn()
    render(<LocaleProvider><StructuredComponentForm component={{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}}} onChange={change}/></LocaleProvider>)
    fireEvent.click(screen.getByRole('button',{name:'Remove Paragraph 1'}))
    expect(change).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Remove'}))
    expect(change).toHaveBeenCalledWith(expect.objectContaining({bodySection:expect.objectContaining({blocks:[]})}))
  })
})

import {render,screen,fireEvent,within} from '@testing-library/react'
import {describe,it,expect,vi} from 'vitest'
import {LocaleProvider} from '../../preferences/locale-context'
import {StructuredComponentForm} from './StructuredComponentForm'
import {newBlock,type Component} from './online-content'

describe('structured component form',()=>{
  it('edits a span without replacing its sentence ID and exposes explicit array actions',()=>{
    const block=newBlock();block.sentences[0]!.spans[0]!.text='Original sentence'
    const component:Component={id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}}
    const change=vi.fn()
    render(<LocaleProvider><StructuredComponentForm component={component} onChange={change}/></LocaleProvider>)
    fireEvent.change(screen.getByDisplayValue('Original sentence'),{target:{value:'Corrected sentence'}})
    const edited=change.mock.lastCall![0] as typeof component
    expect(edited.bodySection.blocks[0]!.sentences[0]!.id).toBe(block.sentences[0]!.id)
    expect(edited.bodySection.blocks[0]!.sentences[0]!.spans[0]!.text).toBe('Corrected sentence')
    expect(screen.getByRole('button',{name:'Add Paragraph'})).toBeVisible()
    for(const summary of screen.getAllByText('Advanced text controls'))fireEvent.click(summary)
    expect(screen.getAllByRole('button',{name:'Split sentence'})).toHaveLength(2)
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

import {render,screen,fireEvent} from '@testing-library/react'
import {describe,it,expect,vi} from 'vitest'
import {LocaleProvider} from '../../preferences/locale-context'
import {ComponentTree} from './ComponentTree'
import {newBlock,type Component} from './online-content'

describe('bulletin component rail',()=>{
  it('groups editorial parts and selects source IDs by human titles',()=>{
    const title=newBlock();title.sentences[0]!.spans[0]!.text='Walking together'
    const components:Component[]=[
      {id:'cover-id',type:'cover',cover:{welcome:[],worship:[],work:[],wordQuestions:[],weeklyVerses:[]}},
      {id:'article-id',type:'bodySection',bodySection:{kind:'sermon',title,blocks:[]}},
      {id:'lyrics-id',type:'hymnLyrics',hymnLyrics:{hymns:[]}},
      {id:'summary-id',type:'backSummary',items:[]},
      {id:'announcements-id',type:'announcements',items:[]},
      {id:'prayers-id',type:'victoriesAndPrayers',items:[]},
    ]
    const select=vi.fn()
    render(<LocaleProvider><ComponentTree components={components} selected="article-id" onSelect={select}/></LocaleProvider>)
    const nav=screen.getByRole('navigation',{name:'Components'})
    expect([...nav.querySelectorAll(':scope > details > summary')].map(el=>el.textContent)).toEqual(['Cover1','Body1','Worship1','Back cover3'])
    expect(nav.querySelector('details[data-editor-group="body"]')).toHaveAttribute('open')
    fireEvent.click(screen.getByRole('button',{name:/Walking together/}))
    expect(select).toHaveBeenCalledWith('article-id')
    expect(screen.getByRole('button',{name:/Walking together/})).toHaveAttribute('aria-current','true')
    expect(nav).not.toHaveTextContent('article-id')
  })
  it('uses a section fallback for an empty title without inventing numbering',()=>{
    render(<LocaleProvider><ComponentTree components={[{id:'empty',type:'bodySection',bodySection:{kind:'unknown',title:newBlock(),blocks:[]}}]} selected="empty" onSelect={()=>{}}/></LocaleProvider>)
    expect(screen.getByRole('button',{name:/Body section/})).toBeVisible()
    expect(screen.getByRole('button',{name:/Body section/})).toHaveTextContent(/^Body section$/)
  })
})

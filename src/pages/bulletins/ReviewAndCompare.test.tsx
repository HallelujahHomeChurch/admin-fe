import {render,screen,fireEvent,within} from '@testing-library/react'
import {describe,it,expect,vi} from 'vitest'
import type {OnlineBulletinDocument,OnlineBulletinComparison} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {ReviewIssueList} from './ReviewIssueList'
import {ThreeWayCompare} from './ThreeWayCompare'
import {ComponentTree} from './ComponentTree'
import {newBlock,reviewKey,editableComponents} from './online-content'
import {textEditor,replaceEditorText} from './rich-text-test-utils'

describe('review and comparison safety',()=>{
  it('reopens a collapsed manual edit with invalid formatting before applying',()=>{
    const base=newBlock();base.sentences[0]!.spans[0]!.text='Original words'
    const comparison:OnlineBulletinComparison={documentId:'d',version:2,canonicalVersion:1,baseRevision:1,localRevision:1,incomingRevision:2,units:[{componentId:'body',blockId:base.id,base,local:base,incoming:base,suggestion:'incoming'}]}
    const apply=vi.fn()
    render(<LocaleProvider><ThreeWayCompare comparison={comparison} onApply={apply} disabled={false}/></LocaleProvider>)
    const group=document.querySelector<HTMLDetailsElement>('.online-compare-unit')!
    group.open=true
    fireEvent.click(screen.getByRole('radio',{name:'Manual Merge'}))
    replaceEditorText(textEditor('Original words'),'My retained edit')
    const indent=document.querySelector<HTMLInputElement>('.online-style-fields input')!
    fireEvent.change(indent,{target:{value:'21'}})
    group.open=false
    fireEvent.click(screen.getByRole('button',{name:'Apply choices as draft'}))
    expect(apply).not.toHaveBeenCalled()
    expect(group).toHaveAttribute('open')
    expect(indent.closest('details')).toHaveAttribute('open')
    fireEvent.change(indent,{target:{value:'2'}})
    group.open=false
    fireEvent.click(screen.getByRole('button',{name:'Apply choices as draft'}))
    expect(apply.mock.lastCall?.[0][0].value.sentences[0].spans[0].text).toBe('My retained edit')
  })
  it('collapses suggested changes without losing their choices while exposing unresolved conflicts',()=>{
    const automatic=newBlock(),conflict=newBlock()
    const comparison:OnlineBulletinComparison={documentId:'d',version:2,canonicalVersion:1,baseRevision:1,localRevision:1,incomingRevision:2,units:[
      {componentId:'body',blockId:automatic.id,base:automatic,local:automatic,incoming:automatic,suggestion:'incoming'},
      {componentId:'body',blockId:conflict.id,base:conflict,local:conflict,incoming:conflict,suggestion:'conflict'},
    ]}
    const apply=vi.fn()
    render(<LocaleProvider><ThreeWayCompare comparison={comparison} onApply={apply} disabled={false}/></LocaleProvider>)
    const groups=document.querySelectorAll('.online-compare-unit')
    expect(groups[0]?.tagName).toBe('DETAILS')
    expect(groups[0]).not.toHaveAttribute('open')
    expect(groups[1]).toHaveAttribute('open')
    expect(screen.getByRole('button',{name:'Apply choices as draft'})).toBeDisabled()
    fireEvent.click(within(groups[1] as HTMLElement).getByRole('radio',{name:'Keep Local'}))
    fireEvent.click(screen.getByRole('button',{name:'Apply choices as draft'}))
    expect(apply).toHaveBeenCalledWith([{componentId:'body',blockId:automatic.id,choice:'incoming'},{componentId:'body',blockId:conflict.id,choice:'local'}])
  })
  it('identifies cover changes by semantic section without numbering Welcome fragments',()=>{
    const welcome=[newBlock(),newBlock()],verse=newBlock(),work=newBlock()
    const cover={id:'cover',type:'cover' as const,cover:{welcome,worship:[],work:[{id:'work-item',blocks:[work]}],wordQuestions:[],weeklyVerses:[verse]}}
    const blocks=[...welcome,work,verse]
    const comparison:OnlineBulletinComparison={documentId:'d',version:2,canonicalVersion:1,baseRevision:1,localRevision:1,incomingRevision:2,units:blocks.map(block=>({componentId:'cover',blockId:block.id,base:block,local:block,incoming:block,suggestion:'incoming'}))}
    render(<LocaleProvider><ThreeWayCompare components={[cover]} comparison={comparison} onApply={()=>{}} disabled={false}/></LocaleProvider>)
    expect(screen.getByRole('heading',{name:'1 · Welcome'})).toBeInTheDocument()
    expect(screen.getByRole('heading',{name:'2 · Welcome'})).toBeInTheDocument()
    expect(screen.getByRole('heading',{name:'3 · Work 1'})).toBeInTheDocument()
    expect(screen.getByRole('heading',{name:'4 · Weekly verses'})).toBeInTheDocument()
  })
  it('uses known section titles when the server compares only paragraph values',()=>{
    const title=newBlock();title.sentences[0]!.spans[0]!.text='Known article title'
    const paragraph=newBlock();paragraph.sentences[0]!.spans[0]!.text='Article words'
    const component={id:'body',type:'bodySection' as const,bodySection:{kind:'sermon' as const,title,blocks:[paragraph]}}
    const incoming=structuredClone(paragraph);incoming.style.lineHeight=18.00000000000001
    const comparison:OnlineBulletinComparison={documentId:'d',version:2,canonicalVersion:1,baseRevision:1,localRevision:1,incomingRevision:2,units:[{componentId:'',blockId:'',base:['body'],local:['body'],incoming:['body'],suggestion:'incoming'},{componentId:'body',blockId:paragraph.id,base:paragraph,local:paragraph,incoming,suggestion:'incoming'}]}
    render(<LocaleProvider><ThreeWayCompare components={[component]} comparison={comparison} onApply={()=>{}} disabled={false}/></LocaleProvider>)
    expect(screen.getByRole('heading',{name:'2 · Known article title'})).toBeInTheDocument()
    expect(screen.getByRole('heading',{name:'1 · Component order'})).toBeInTheDocument()
    expect(document.querySelector('.online-compare-panes')).toHaveTextContent('Known article title')
    expect(document.body).not.toHaveTextContent('18.00000000000001')
    expect(document.querySelector('details')).not.toHaveAttribute('open')
  })
  it('blocks mixed section choices that duplicate a moved paragraph before submission',()=>{
    const moved=newBlock();moved.sentences[0]!.spans[0]!.text='Moved paragraph'
    const first={id:'first',type:'bodySection' as const,bodySection:{kind:'sermon' as const,title:newBlock(),blocks:[moved]}}
    const second={id:'second',type:'bodySection' as const,bodySection:{kind:'sermon' as const,title:newBlock(),blocks:[newBlock()]}}
    const nextFirst=structuredClone(first);nextFirst.bodySection.blocks=[newBlock()]
    const nextSecond=structuredClone(second);nextSecond.bodySection.blocks.push(moved)
    const comparison:OnlineBulletinComparison={documentId:'d',version:2,canonicalVersion:1,baseRevision:1,localRevision:2,incomingRevision:3,units:[first,second].map((local,index)=>({componentId:local.id,blockId:'',base:local,local,incoming:index===0?nextFirst:nextSecond,suggestion:'conflict'}))}
    const apply=vi.fn()
    render(<LocaleProvider><ThreeWayCompare comparison={comparison} onApply={apply} disabled={false}/></LocaleProvider>)
    fireEvent.click(screen.getAllByRole('radio',{name:'Keep Local'})[0]!)
    fireEvent.click(screen.getAllByRole('radio',{name:'Use Incoming'})[1]!)
    expect(screen.getByRole('alert')).toHaveTextContent('same paragraph')
    expect(screen.getByRole('button',{name:'Apply choices as draft'})).toBeDisabled()
    expect(apply).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('radio',{name:'Use Incoming'})[0]!)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Apply choices as draft'}))
    expect(apply).toHaveBeenCalledOnce()
  })
  it('labels reordered components by title while preserving their IDs in the submitted order',()=>{
    const title=newBlock();title.sentences[0]!.spans[0]!.text='Recognizable article'
    const body={id:'opaque-component-id',type:'bodySection' as const,bodySection:{kind:'sermon' as const,title,blocks:[]}}
    const cover={id:'opaque-cover-id',type:'cover' as const,cover:{welcome:[],worship:[],work:[],wordQuestions:[],weeklyVerses:[]}}
    const comparison:OnlineBulletinComparison={documentId:'d',version:2,canonicalVersion:1,baseRevision:1,localRevision:2,incomingRevision:3,units:[{componentId:'',blockId:'',base:[body.id,cover.id],local:[body.id,cover.id],incoming:[cover.id,body.id],suggestion:'conflict'},...[body,cover].map(value=>({componentId:value.id,blockId:'',base:value,local:value,incoming:value,suggestion:'same' as const}))]}
    const apply=vi.fn()
    const {container}=render(<LocaleProvider><ThreeWayCompare comparison={comparison} onApply={apply} disabled={false}/></LocaleProvider>)
    expect(container).not.toHaveTextContent('opaque-component-id')
    expect(container.querySelector('.online-compare-panes')).toHaveTextContent('Recognizable article')
    fireEvent.click(screen.getByRole('radio',{name:'Manual Merge'}))
    fireEvent.click(screen.getAllByRole('button',{name:'Move down'})[0]!)
    fireEvent.click(screen.getByRole('button',{name:'Apply choices as draft'}))
    expect(apply).toHaveBeenCalledWith([{componentId:'',blockId:'',choice:'manual',value:[cover.id,body.id]}])
  })
  const fontKey=(componentId:string)=>reviewKey({code:'unknown_font_role',componentId,blocking:true})
  it('groups repeated issue types without combining individual confirmations',()=>{
    const accept=vi.fn()
    render(<LocaleProvider><ReviewIssueList document={{components:[]} as unknown as OnlineBulletinDocument} issues={[{code:'unknown_font_role',componentId:'a',blocking:true},{code:'ambiguous_body_heading',componentId:'b',blocking:true},{code:'unknown_font_role',componentId:'c',blocking:true},{code:'unknown_font_role',componentId:'a',blocking:true}]} accepted={new Set([fontKey('a')])} onAccept={accept} disabled={false}/></LocaleProvider>)
    const groups=document.querySelectorAll('.online-review-group')
    expect(groups).toHaveLength(2)
    expect(groups[0]?.querySelector('summary')).toHaveTextContent('1 / 2')
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
    fireEvent.click(screen.getAllByRole('checkbox')[1]!)
    expect(accept).toHaveBeenCalledWith(new Set([fontKey('a'),fontKey('c')]))
    expect(document.activeElement).toHaveAttribute('data-review-index','2')
  })
  it('does not mislabel output page slots as source pages when source coordinates are absent',()=>{
    const body=newBlock();body.sentences[0]!.spans[0]!.text='Merged paragraph'
    const component={id:'body',type:'bodySection' as const,bodySection:{kind:'sermon' as const,title:body,blocks:[]}}
    const document={components:[component],pages:[{id:'p1'},{id:'p2'}],layoutManifest:{pages:[{pageId:'p1',slots:[]},{pageId:'p2',slots:[{componentId:'body',blockId:body.id}]}]}} as unknown as OnlineBulletinDocument
    render(<LocaleProvider><ComponentTree components={document.components} sourceDocument={document} selected="body" onSelect={()=>{}}/><ReviewIssueList document={document} issues={[{code:'unknown_font_role',componentId:'body',blocking:true}]} accepted={new Set()} onAccept={()=>{}} disabled={false}/></LocaleProvider>)
    expect(screen.queryByText(/^Source pages:/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Merged paragraph · .*2/)).not.toBeInTheDocument()
  })
  it('never offers confirmation for hard or unknown issues',()=>{
    const accept=vi.fn()
    render(<LocaleProvider><ReviewIssueList document={{components:[]} as unknown as OnlineBulletinDocument} issues={[{code:'unknown_font_role',componentId:'a',blocking:true},{code:'layout_overflow',componentId:'b',blocking:true},{code:'future_unknown_issue',componentId:'c',blocking:true}]} accepted={new Set()} onAccept={accept} onSelect={()=>{}} disabled={false}/></LocaleProvider>)
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    expect(screen.getAllByRole('alert')).toHaveLength(2)
    expect(document.querySelectorAll('.online-review-group')[1]?.querySelector('summary')).not.toHaveTextContent('Accepted')
    fireEvent.click(screen.getByRole('checkbox'))
    expect(accept).toHaveBeenCalledWith(new Set([fontKey('a')]))
    expect(document.activeElement).toHaveAttribute('data-review-index','1')
  })
  it('uses the draft-save transformation for manual component choices without mutating source evidence',()=>{
    const title=newBlock();title.sentences[0]!.spans[0]!.text='Title'
    title.sentences[0]={...title.sentences[0]!,source:{page:7,box:{x:0,y:0,width:1,height:1}}}
    const local:OnlineBulletinDocument['components'][number]={id:'body',type:'bodySection',bodySection:{kind:'sermon',title,blocks:[{...structuredClone(title),id:'paragraph',sentences:title.sentences.map(sentence=>({...sentence,id:'paragraph-sentence'}))}]}}
    const before=structuredClone(local),apply=vi.fn()
    const comparison:OnlineBulletinComparison={documentId:'d',version:2,canonicalVersion:1,baseRevision:1,localRevision:2,incomingRevision:3,units:[{componentId:'body',blockId:'',base:null,local,incoming:null,suggestion:'conflict'}]}
    render(<LocaleProvider><ThreeWayCompare comparison={comparison} onApply={apply} disabled={false}/></LocaleProvider>)
    fireEvent.click(screen.getByRole('radio',{name:'Manual Merge'}))
    fireEvent.click(screen.getByRole('button',{name:'Apply choices as draft'}))
    expect(apply).toHaveBeenCalledWith([{componentId:'body',blockId:'',choice:'manual',value:editableComponents([local])[0]}])
    expect(local).toEqual(before)
    expect(JSON.stringify(apply.mock.lastCall?.[0])).not.toContain('"source"')
  })
  it('requires each conflict decision and sends manual content without source geometry',()=>{
    const local=newBlock();local.sentences[0]!.spans[0]!.text='Local wording'
    const incoming=structuredClone(local);incoming.sentences[0]!.spans[0]!.text='Incoming wording'
    const apply=vi.fn()
    const comparison:OnlineBulletinComparison={documentId:'d',version:2,canonicalVersion:1,baseRevision:1,localRevision:2,incomingRevision:3,units:[{componentId:'body',blockId:local.id,base:local,local,incoming,suggestion:'conflict'}]}
    render(<LocaleProvider><ThreeWayCompare comparison={comparison} onApply={apply} disabled={false}/></LocaleProvider>)
    const button=screen.getByRole('button',{name:'Apply choices as draft'})
    expect(button).toBeDisabled()
    fireEvent.click(screen.getByRole('radio',{name:'Use Incoming'}))
    fireEvent.click(button)
    expect(apply).toHaveBeenLastCalledWith([{componentId:'body',blockId:local.id,choice:'incoming'}])
    fireEvent.click(screen.getByRole('radio',{name:'Manual Merge'}))
    replaceEditorText(textEditor('Local wording'),'Reviewed wording')
    fireEvent.click(button)
    expect(apply.mock.lastCall?.[0][0].value.sentences[0].spans[0].text).toBe('Reviewed wording')
  })
  it('shows changed typography even when all three versions have the same words',()=>{
    const base=newBlock();base.sentences[0]!.spans[0]!.text='Same verse'
    const local=structuredClone(base),incoming=structuredClone(base)
    local.sentences[0]!.spans[0]!.fontRole='scripture'
    incoming.style.firstLineIndent=2
    const comparison:OnlineBulletinComparison={documentId:'d',version:2,canonicalVersion:1,baseRevision:1,localRevision:2,incomingRevision:3,units:[{componentId:'body',blockId:base.id,base,local,incoming,suggestion:'conflict'}]}
    render(<LocaleProvider><ThreeWayCompare comparison={comparison} onApply={()=>{}} disabled={false}/></LocaleProvider>)
    const panes=document.querySelectorAll('.online-compare-panes > section')
    expect(within(panes[1] as HTMLElement).getByText('Scripture')).toBeInTheDocument()
    expect(within(panes[2] as HTMLElement).getByText('2')).toBeInTheDocument()
    expect(within(panes[0] as HTMLElement).getByText(/First-line indent/)).toBeInTheDocument()
    expect(within(panes[0] as HTMLElement).queryByText(/Line height/)).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Apply choices as draft'})).toBeDisabled()
  })
  it('shows classification and credit-role changes but excludes internal IDs and source geometry',()=>{
    const title=newBlock();title.sentences[0]!.spans[0]!.text='Title'
    const base={id:'body',type:'bodySection' as const,bodySection:{kind:'sermon' as const,title,contributors:[{role:'speaker' as const,name:newBlock()}],blocks:[]}}
    const incoming={...structuredClone(base),bodySection:{...structuredClone(base.bodySection),kind:'testimony' as const,contributors:[{role:'author' as const,name:newBlock()}]}}
    incoming.bodySection.title.sentences[0]={...incoming.bodySection.title.sentences[0]!,source:{page:9,box:{x:10,y:20,width:30,height:40}}}
    const comparison:OnlineBulletinComparison={documentId:'d',version:2,canonicalVersion:1,baseRevision:1,localRevision:2,incomingRevision:3,units:[{componentId:'body',blockId:'',base,local:base,incoming,suggestion:'incoming'}]}
    render(<LocaleProvider><ThreeWayCompare comparison={comparison} onApply={()=>{}} disabled={false}/></LocaleProvider>)
    const pane=document.querySelectorAll('.online-compare-panes > section')[2] as HTMLElement
    expect(within(pane).getByText('Testimony')).toBeInTheDocument()
    expect(within(pane).getByText('Author')).toBeInTheDocument()
    expect(pane).not.toHaveTextContent('width')
    expect(pane).not.toHaveTextContent(title.id)
  })
  it('keeps a deleted side empty while showing the original formatting for review',()=>{
    const base=newBlock();base.sentences[0]!.spans[0]!.text='Deleted verse'
    const comparison:OnlineBulletinComparison={documentId:'d',version:2,canonicalVersion:1,baseRevision:1,localRevision:2,incomingRevision:3,units:[{componentId:'body',blockId:base.id,base,local:base,incoming:null,suggestion:'incoming'}]}
    const apply=vi.fn()
    render(<LocaleProvider><ThreeWayCompare comparison={comparison} onApply={apply} disabled={false}/></LocaleProvider>)
    const pane=document.querySelectorAll('.online-compare-panes > section')[2] as HTMLElement
    expect(pane.querySelector('p')).toBeEmptyDOMElement()
    expect(within(pane).getAllByText('—').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button',{name:'Apply choices as draft'}))
    expect(apply).toHaveBeenCalledWith([{componentId:'body',blockId:base.id,choice:'incoming'}])
  })
})

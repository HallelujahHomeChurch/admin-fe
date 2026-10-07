import {render,screen,fireEvent} from '@testing-library/react'
import {describe,it,expect,vi} from 'vitest'
import type {OnlineBulletinDocument,OnlineBulletinComparison} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {ReviewIssueList} from './ReviewIssueList'
import {ThreeWayCompare} from './ThreeWayCompare'
import {ComponentTree} from './ComponentTree'
import {newBlock} from './online-content'
import {textEditor,replaceEditorText} from './rich-text-test-utils'

describe('review and comparison safety',()=>{
  it('locates merged components using page slots when sentence coordinates are absent',()=>{
    const body=newBlock();body.sentences[0]!.spans[0]!.text='Merged paragraph'
    const component={id:'body',type:'bodySection' as const,bodySection:{kind:'sermon' as const,title:body,blocks:[]}}
    const document={components:[component],pages:[{id:'p1'},{id:'p2'}],layoutManifest:{pages:[{pageId:'p1',slots:[]},{pageId:'p2',slots:[{componentId:'body',blockId:body.id}]}]}} as unknown as OnlineBulletinDocument
    render(<LocaleProvider><ComponentTree components={document.components} sourceDocument={document} selected="body" onSelect={()=>{}}/><ReviewIssueList document={document} issues={[{code:'unknown_font_role',componentId:'body',blocking:true}]} accepted={new Set()} onAccept={()=>{}} disabled={false}/></LocaleProvider>)
    expect(screen.getByText('Source pages: 2')).toBeInTheDocument()
    expect(screen.getByText(/Merged paragraph · Page 2/)).toBeInTheDocument()
  })
  it('never offers confirmation for hard or unknown issues',()=>{
    const accept=vi.fn()
    render(<LocaleProvider><ReviewIssueList document={{components:[]} as unknown as OnlineBulletinDocument} issues={[{code:'unknown_font_role',componentId:'a',blocking:true},{code:'layout_overflow',componentId:'b',blocking:true},{code:'future_unknown_issue',componentId:'c',blocking:true}]} accepted={new Set()} onAccept={accept} onSelect={()=>{}} disabled={false}/></LocaleProvider>)
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    expect(screen.getAllByRole('alert')).toHaveLength(2)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(accept).toHaveBeenCalledWith(new Set(['unknown_font_role:a']))
    expect(document.activeElement).toHaveAttribute('data-review-index','1')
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
})

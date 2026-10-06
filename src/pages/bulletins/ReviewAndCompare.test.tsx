import {render,screen,fireEvent,within} from '@testing-library/react'
import {describe,it,expect,vi} from 'vitest'
import type {OnlineBulletinDocument,OnlineBulletinComparison} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {ReviewIssueList} from './ReviewIssueList'
import {ThreeWayCompare} from './ThreeWayCompare'
import {newBlock} from './online-content'

describe('review and comparison safety',()=>{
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
    fireEvent.change(within(screen.getByRole('group',{name:'Manual Merge'})).getByDisplayValue('Local wording'),{target:{value:'Reviewed wording'}})
    fireEvent.click(button)
    expect(apply.mock.lastCall?.[0][0].value.sentences[0].spans[0].text).toBe('Reviewed wording')
  })
})

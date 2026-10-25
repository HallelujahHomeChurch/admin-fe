import {fireEvent,render,screen} from '@testing-library/react'
import {useState} from 'react'
import {expect,it,vi} from 'vitest'
import type {OnlineBulletinDocument} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {newBlock,reviewKey,type ReviewIssue} from './online-content'
import {ReviewIssueList} from './ReviewIssueList'

it('guides required corrections first without turning them into acceptance tasks',()=>{
  const onMetadata=vi.fn()
  render(<LocaleProvider><ReviewIssueList guided issues={[{code:'unknown_font_role',sourcePage:2,blocking:true},{code:'canonical_source_mismatch',sourcePage:1,blocking:true}]} accepted={new Set()} onAccept={vi.fn()} onMetadata={onMetadata} disabled={false}/></LocaleProvider>)
  const tasks=screen.getByRole('navigation',{name:'Issues to resolve'})
  expect(tasks.querySelector('[aria-current="step"]')).toHaveTextContent('Must fix')
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Edit bulletin details'}))
  expect(onMetadata).toHaveBeenCalledOnce()
})

it('moves to the next unreviewed task and aligns its source after acceptance',()=>{
  const onSourcePage=vi.fn()
  function Controlled(){
    const [accepted,onAccept]=useState(new Set<string>())
    return <ReviewIssueList guided issues={[{code:'unknown_font_role',sourcePage:2,blocking:true},{code:'unknown_font_role',sourcePage:9,blocking:true}]} accepted={accepted} onAccept={onAccept} onSourcePage={onSourcePage} disabled={false}/>
  }
  render(<LocaleProvider><Controlled/></LocaleProvider>)
  expect(screen.getByRole('heading')).toHaveTextContent('2')
  fireEvent.click(screen.getByRole('checkbox'))
  expect(screen.getByRole('heading')).toHaveTextContent('9')
  expect(screen.getByRole('checkbox')).not.toBeChecked()
  expect(onSourcePage).toHaveBeenCalledWith(9)
})

it('routes a canonical mismatch to bulletin details instead of unrelated body editing',()=>{
  const title=newBlock(),paragraph=newBlock();paragraph.sentences[0]!.spans[0]!.text='Unrelated cover content'
  const document={components:[{id:'cover',type:'bodySection',bodySection:{kind:'sermon',title,blocks:[paragraph]}}]} as OnlineBulletinDocument
  const onMetadata=vi.fn(),onSelect=vi.fn()
  render(<LocaleProvider><ReviewIssueList document={document} canonicalMetadata={{title:'Current title',subtitle:'Current subtitle',date:'2026-10-25',issueNumber:1744}} issues={[{code:'canonical_source_mismatch',componentId:'cover',sourcePage:1,blocking:true}]} accepted={new Set()} onAccept={vi.fn()} onSelect={onSelect} onMetadata={onMetadata} disabled={false}/></LocaleProvider>)
  expect(screen.getByText(/Current subtitle/)).toBeVisible()
  expect(screen.queryByRole('button',{name:'Locate content'})).not.toBeInTheDocument()
  expect(screen.queryByText('Unrelated cover content')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Edit bulletin details'}))
  expect(onMetadata).toHaveBeenCalledOnce()
  expect(onSelect).not.toHaveBeenCalled()
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
})

it('shows persisted review completion without offering a fresh unchecked approval',()=>{
  render(<LocaleProvider><ReviewIssueList issues={[{code:'unknown_font_role',sourcePage:10,blocking:true}]} accepted={new Set()} onAccept={vi.fn()} disabled={false} confirmed/></LocaleProvider>)
  expect(screen.getByRole('checkbox')).toBeChecked()
  expect(screen.getByRole('checkbox')).toBeDisabled()
})

it('locates a V6 inferred cover in the original without accepting a readonly proposal',()=>{
  const welcome=newBlock()
  const document:OnlineBulletinDocument={issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:8,components:[{id:'cover',type:'cover',cover:{welcome:[welcome],worship:[],work:[],wordQuestions:[],weeklyVerses:[]}}],pages:[],layoutManifest:{templateVersion:'v1',rendererVersion:'v6',rendererArtifactSha256:'142cdc601bfb33e2715b46efea7823bac8ee89b1b9620f5186599e34a4363d27',assets:[],pages:[]}}
  const onAccept=vi.fn(),onSelect=vi.fn(),onSourcePage=vi.fn()
  render(<LocaleProvider><ReviewIssueList issues={[{code:'unmapped_fixed_template',componentId:'cover',sourcePage:1,blocking:true}]} document={document} accepted={new Set()} onAccept={onAccept} onSelect={onSelect} onSourcePage={onSourcePage} disabled/></LocaleProvider>)
  expect(screen.getByRole('checkbox')).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Original PDF'}))
  expect(onSourcePage).toHaveBeenCalledWith(1)
  expect(onAccept).not.toHaveBeenCalled();expect(onSelect).not.toHaveBeenCalled()
})

it.each([
  {componentId:'removed'},
  {componentId:'body',blockId:'removed'},
  {componentId:'body',sentenceId:'removed'},
])('does not offer a dead editor link for $componentId/$blockId/$sentenceId',location=>{
  const title=newBlock(),paragraph=newBlock()
  const document={components:[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title,blocks:[paragraph]}}],sourcePageCount:8} as OnlineBulletinDocument
  const onSelect=vi.fn(),onSourcePage=vi.fn()
  render(<LocaleProvider><ReviewIssueList issues={[{code:'unknown_font_role',...location,sourcePage:7,blocking:true}]} document={document} accepted={new Set()} onAccept={vi.fn()} onSelect={onSelect} onSourcePage={onSourcePage} disabled={false}/></LocaleProvider>)
  expect(screen.queryByRole('button',{name:'Locate content'})).not.toBeInTheDocument()
  expect(screen.getByText(/no longer matches the current content/)).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'Original PDF'}))
  expect(onSourcePage).toHaveBeenCalledWith(7)
  expect(onSelect).not.toHaveBeenCalled()
})

it('resolves a block-only finding to its actual component without guessing',()=>{
  const title=newBlock(),paragraph=newBlock();title.sentences[0]!.spans[0]!.text='Actual section'
  const document={components:[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title,blocks:[paragraph]}}],sourcePageCount:8} as OnlineBulletinDocument
  const onSelect=vi.fn()
  const issue:ReviewIssue={code:'unknown_font_role',blockId:paragraph.id,blocking:true}
  render(<LocaleProvider><ReviewIssueList issues={[issue]} document={document} accepted={new Set()} onAccept={vi.fn()} onSelect={onSelect} disabled={false}/></LocaleProvider>)
  expect(screen.getByRole('heading')).toHaveTextContent('Actual section')
  fireEvent.click(screen.getByRole('button',{name:'Locate content'}))
  expect(onSelect).toHaveBeenCalledWith('body',undefined,paragraph.id)
})

it('opens a known source page for issues without an editable component',()=>{
  const onSourcePage=vi.fn()
  render(<LocaleProvider><ReviewIssueList issues={[{code:'unknown_source_image',sourcePage:7,blocking:true}]} document={{components:[]} as unknown as OnlineBulletinDocument} accepted={new Set()} onAccept={vi.fn()} onSourcePage={onSourcePage} disabled={false}/></LocaleProvider>)
  fireEvent.click(screen.getByRole('button',{name:'Original PDF'}))
  expect(onSourcePage).toHaveBeenCalledWith(7)
  expect(screen.queryByRole('button',{name:'Locate content'})).not.toBeInTheDocument()
})

it('opens the first actual source page of a readonly paragraph finding',()=>{
  const title=newBlock(),paragraph=newBlock()
  title.sentences[0]!.spans[0]!.text='Affected section'
  paragraph.sentences=[7,8].map(page=>({...newBlock().sentences[0]!,source:{page,box:{x:.1,y:.2,width:.7,height:.04}}}))
  const document={components:[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title,blocks:[paragraph]}}],sourcePageCount:8} as OnlineBulletinDocument
  const onSourcePage=vi.fn()
  render(<LocaleProvider><ReviewIssueList issues={[{code:'non_uniform_source_tracking',componentId:'body',blockId:paragraph.id,blocking:true}]} document={document} accepted={new Set()} onAccept={vi.fn()} onSourcePage={onSourcePage} disabled/></LocaleProvider>)
  expect(screen.getByRole('heading')).toHaveTextContent('Source pages: 7, 8')
  fireEvent.click(screen.getByRole('button',{name:'Original PDF'}))
  expect(onSourcePage).toHaveBeenCalledWith(7)
  expect(screen.queryByRole('button',{name:'Locate content'})).not.toBeInTheDocument()
})

it('does not invent a PDF destination when source provenance is missing',()=>{
  const title=newBlock(),paragraph=newBlock()
  const document={components:[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title,blocks:[paragraph]}}],sourcePageCount:8} as OnlineBulletinDocument
  render(<LocaleProvider><ReviewIssueList issues={[{code:'non_uniform_source_tracking',componentId:'body',blockId:paragraph.id,blocking:true}]} document={document} accepted={new Set()} onAccept={vi.fn()} onSourcePage={vi.fn()} disabled/></LocaleProvider>)
  expect(screen.queryByRole('button',{name:'Original PDF'})).not.toBeInTheDocument()
})

it('shows the affected sentence and source page and keeps distinct paragraph findings separate',()=>{
  const first=newBlock(),second=newBlock();first.sentences[0]!.spans[0]!.text='Unrelated opening';second.sentences[0]!.spans[0]!.text='Affected text'
  const document:OnlineBulletinDocument={issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:8,components:[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:first,blocks:[second]}}],pages:[],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:'a'.repeat(64),assets:[],pages:[]}}
  const issue={code:'unknown_font_role',componentId:'body',blockId:second.id,sentenceId:second.sentences[0]!.id,sourcePage:7,blocking:true}
  const other={...issue,blockId:first.id,sentenceId:first.sentences[0]!.id,sourcePage:2}
  expect(reviewKey(issue)).not.toBe(reviewKey(other))
  const onSelect=vi.fn()
  render(<LocaleProvider><ReviewIssueList issues={[issue]} document={document} accepted={new Set()} onAccept={vi.fn()} onSelect={onSelect} disabled={false}/></LocaleProvider>)
  expect(screen.getByRole('heading')).toHaveTextContent('Source pages: 7')
  fireEvent.click(screen.getByText('Content',{selector:'summary'}))
  expect(screen.getByText('Affected text')).toBeInTheDocument()
  expect(screen.queryByText('Unrelated opening',{selector:'p'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Locate content'}))
  expect(onSelect).toHaveBeenCalledWith('body',second.sentences[0]!.id,second.id)
})
it.each([
  ['unknown_body_kind','Locate the content, choose its section type'],
  ['ambiguous_body_heading','Check the title inside the frame'],
  ['ambiguous_inline_speaker','Check the name after'],
  ['unmapped_fixed_template','Check the indicated PDF area'],
  ['layout_validation_failed','Open the affected page'],
  ['unknown_font_role','Compare the source text and choose Body, Scripture or Emphasis'],
  ['fixed_template_source_mismatch','Compare the fixed information with the original PDF'],
])('explains the next action for %s without accepting it',(code,guidance)=>{
  const accept=vi.fn()
  render(<LocaleProvider><ReviewIssueList issues={[{code,componentId:'body',blocking:true}]} accepted={new Set()} onAccept={accept} disabled={false}/></LocaleProvider>)
  expect(screen.getByText(guidance,{exact:false})).toBeVisible()
  expect(accept).not.toHaveBeenCalled()
  if(code==='unknown_body_kind')expect(screen.queryByText(/does not block publication/)).not.toBeInTheDocument()
  if(code==='fixed_template_source_mismatch')expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
})

it('keeps unknown future findings actionable without hiding or accepting them',()=>{
  const accept=vi.fn()
  render(<LocaleProvider><ReviewIssueList issues={[{code:'new_source_pattern',sourcePage:3,blocking:true}]} accepted={new Set()} onAccept={accept} disabled={false}/></LocaleProvider>)
  expect(screen.getByText(/Compare the located content with the original PDF/)).toBeVisible()
  expect(screen.getByText('new_source_pattern')).toBeInTheDocument()
  expect(accept).not.toHaveBeenCalled()
})

it('keeps immutable PDF evidence when the unsaved draft deletes the matching block',()=>{
  const title=newBlock(),paragraph=newBlock()
  paragraph.sentences[0]={...paragraph.sentences[0]!,source:{page:7,box:{x:0,y:0,width:1,height:1}}}
  const original={id:'body',type:'bodySection' as const,bodySection:{kind:'sermon' as const,title,blocks:[paragraph]}}
  const document={components:[original]} as OnlineBulletinDocument
  const currentComponents=[{...original,bodySection:{...original.bodySection,blocks:[]}}]
  const onSelect=vi.fn(),onSourcePage=vi.fn()
  render(<LocaleProvider><ReviewIssueList issues={[{code:'unknown_font_role',blockId:paragraph.id,blocking:true}]} document={document} currentComponents={currentComponents} accepted={new Set()} onAccept={vi.fn()} onSelect={onSelect} onSourcePage={onSourcePage} disabled={false}/></LocaleProvider>)
  expect(screen.queryByRole('button',{name:'Locate content'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Original PDF'}))
  expect(onSourcePage).toHaveBeenCalledWith(7)
  expect(onSelect).not.toHaveBeenCalled()
})

 it('shows unreadable source metadata and opens the exact original page for a human decision',()=>{
  const onSourcePage=vi.fn(),onAccept=vi.fn()
  render(<LocaleProvider><ReviewIssueList issues={[{code:'source_metadata_confirmation',sourcePage:2,blocking:true}]} canonicalMetadata={{title:'This issue title',subtitle:'This issue subtitle',date:'2026-10-18',issueNumber:1743}} accepted={new Set()} onAccept={onAccept} onSourcePage={onSourcePage} disabled={false}/></LocaleProvider>)
  expect(screen.getByText(/This issue title/)).toHaveTextContent('This issue subtitle')
  fireEvent.click(screen.getByRole('button',{name:'Original PDF'}))
  expect(onSourcePage).toHaveBeenCalledWith(2)
  fireEvent.click(screen.getByRole('checkbox'))
  expect(onAccept).toHaveBeenCalledWith(expect.any(Set))
 })

it('identifies a fixed cover layout failure and requires system repair without a waiver',()=>{
 const issue={code:'layout_validation_failed',sourcePage:1,fixedElement:'visionMission',blocking:true}
 render(<LocaleProvider><ReviewIssueList issues={[issue]} accepted={new Set()} onAccept={vi.fn()} onSourcePage={vi.fn()} disabled={false}/></LocaleProvider>)
 expect(screen.getByRole('heading',{name:/Vision and mission/})).toBeVisible()
 expect(screen.getByRole('alert')).toHaveTextContent('requires a system correction')
 expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Locate content'})).not.toBeInTheDocument()
})

it('shows optional classification as information without an acceptance checkbox or blocking alert',()=>{
 render(<LocaleProvider><ReviewIssueList guided issues={[{code:'unknown_body_kind',blocking:false}]} accepted={new Set()} onAccept={vi.fn()} disabled={false}/></LocaleProvider>)
 expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
 expect(screen.queryByRole('alert')).not.toBeInTheDocument()
 expect(screen.getByText('This does not block publication. No acceptance is needed.')).toBeVisible()
})

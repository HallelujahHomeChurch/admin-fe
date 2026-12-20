import {render,screen} from '@testing-library/react'
import {expect,it} from 'vitest'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {BulletinProductionProgress} from './BulletinProductionProgress'
import {OnlineBulletinOverview} from './OnlineBulletinOverview'

const initial:OnlineBulletinState={issueId:'issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:1,canonicalMetadata:{title:'Weekly',subtitle:'',issueNumber:1743,date:'2026-10-18'},pdfStatus:'published',documentId:'document',version:1,draftStatus:'ready',baseRevision:7,incomingRevision:null,publishedRevision:7,publishedMetadata:null,metadataSyncPending:false,confirmed:true,extraction:null,layout:{id:'layout',status:'ready',attempts:1,errorCode:''},local:{revision:7,reviewIssues:[],document:{issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:1,components:[],pages:[],layoutManifest:{templateVersion:'v1',rendererVersion:'v10',rendererArtifactSha256:'b'.repeat(64),assets:[],pages:[]}}}}

it('keeps the workflow on corrections when a published revision has unsaved edits',()=>{
  const state=structuredClone(initial)
  render(<LocaleProvider><BulletinProductionProgress state={state} dirty comparisonPending={false}/></LocaleProvider>)
  expect(screen.getByLabelText('Publication steps').querySelector('[aria-current="step"]')).toHaveTextContent('Processing')
  expect(screen.getByText('The existing online edition remains available while you prepare this draft.')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent('Save your changes')
})

it('directs a failed layout to correction rather than telling staff to wait forever',()=>{
  const state={...structuredClone(initial),confirmed:false,local:{...initial.local!,revision:8},layout:{...initial.layout!,status:'failed' as const}}
  render(<LocaleProvider><BulletinProductionProgress state={state} dirty={false} comparisonPending={false}/></LocaleProvider>)
  expect(screen.getByRole('status')).toHaveTextContent('Correct it and save')
  expect(screen.getByLabelText('Publication steps').querySelector('[aria-current="step"]')).toHaveTextContent('Processing')
})

it('keeps the normal overview free of a separate confirmation step',()=>{
 const state={...structuredClone(initial),confirmed:false,publishedRevision:null}
 render(<LocaleProvider><BulletinProductionProgress state={state} dirty={false} comparisonPending={false}/></LocaleProvider>)
 expect(screen.getByRole('status')).toHaveTextContent('Saved corrections remain a draft until you publish them.')
 expect(screen.getByLabelText('Publication steps').querySelectorAll('li')).toHaveLength(3)
})

it('shows the online publication independently of an unpublished PDF when automation is disabled',()=>{
 const state={...structuredClone(initial),pdfStatus:'unpublished' as const,automation:{autoPublish:false,summary:'',changeKind:'' as const,update:null}}
 render(<LocaleProvider><BulletinProductionProgress state={state} dirty={false} comparisonPending={false}/></LocaleProvider>)
 expect(screen.getByRole('status')).toHaveTextContent(/^Published$/)
})

it('keeps the overview online publication available when the PDF is unpublished',()=>{
 const state={...structuredClone(initial),pdfStatus:'unpublished' as const,automation:{autoPublish:false,summary:'',changeKind:'' as const,update:null}}
 render(<LocaleProvider><OnlineBulletinOverview state={state} document={state.local!.document} dirty={false}/></LocaleProvider>)
 expect(screen.getByRole('heading',{name:'The online edition is published.'})).toBeVisible()
 expect(screen.getByRole('link',{name:'Open online reading'})).toHaveAttribute('href','https://www.alive.org.tw/zh-Hant/literature-ministry/1743/read/general/zh-Hant')
})

it('does not deny PDF publication when automatic online checks need attention',()=>{
 const state={...structuredClone(initial),publishedRevision:null,layout:{id:'layout',status:'failed' as const,attempts:1,errorCode:'layout_failed'},automation:{autoPublish:true,summary:'',changeKind:'' as const,update:null}}
 render(<LocaleProvider><OnlineBulletinOverview state={state} document={state.local!.document} dirty={false}/></LocaleProvider>)
 expect(screen.getByText('Automatic publication needs attention. Review saved content and the PDF and online statuses before retrying.')).toBeVisible()
 expect(screen.queryByText(/Nothing new was published/)).not.toBeInTheDocument()
})

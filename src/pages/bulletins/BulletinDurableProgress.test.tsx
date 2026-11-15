import {render,screen,within} from '@testing-library/react'
import {afterEach,beforeEach,expect,it} from 'vitest'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {BulletinDurableProgress} from './BulletinDurableProgress'

const state:OnlineBulletinState={issueId:'issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:5,canonicalMetadata:{title:'Weekly',subtitle:'',issueNumber:1743,date:'2026-11-13'},pdfStatus:'published',documentId:'document',version:3,draftStatus:'extracting',baseRevision:null,incomingRevision:null,publishedRevision:null,publishedMetadata:null,metadataSyncPending:false,confirmed:false,local:null,extraction:null,layout:null,production:{sourceIdentity:'source',jobId:'job',attemptId:'attempt',progressVersion:1,phase:'reconciliation',status:'completed',totalPages:4,currentPage:null,verifiedPages:4,subphase:'verified',startedAt:null,lastProgressAt:'2026-11-13T12:00:00Z',heartbeatAt:null,observedAt:'2026-11-13T12:00:01Z',verifiedReuseCount:0}}
const draw=(value=state)=>render(<LocaleProvider><BulletinDurableProgress state={value}/></LocaleProvider>)
beforeEach(()=>{document.cookie='hhc_admin_locale=en; Path=/'})
afterEach(()=>{document.cookie='hhc_admin_locale=; Max-Age=0; Path=/'})

it('shows five independent phases without declaring semantic or publication complete from extraction',()=>{
 draw()
 const region=screen.getByRole('region',{name:'Bulletin production progress'})
 const stages=within(region).getAllByRole('listitem')
 expect(stages).toHaveLength(5)
 expect(stages[1]).toHaveTextContent('Verified recognitionCompleted')
 expect(stages[2]).toHaveTextContent('Semantic reconciliationUnknown')
 expect(stages[4]).toHaveTextContent('PublicationWaiting')
 expect(within(region).getByText('PDF: Published')).toBeVisible()
 expect(within(region).getByText('Online: Not published')).toBeVisible()
 expect(within(region).getByText('4 of 4 pages verified')).toBeVisible()
 expect(within(region).getByText(/Server last verified progress/)).toBeVisible()
})
it('keeps unknown totals explicit and never renders percentages, estimates or a browser timer',()=>{
 draw({...state,production:{...state.production!,phase:'recognition',status:'running',verifiedPages:1,totalPages:null,lastProgressAt:null}})
 expect(screen.getByText('1 page verified · Total pages unknown')).toBeVisible()
 expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
 expect(document.body.textContent).not.toMatch(/%|remaining|estimated/i)
})
it('labels extraction assembly without asserting that completed work is still running',()=>{
 draw()
 expect(document.body).not.toHaveTextContent('is being assembled')
 expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Source scanUnknown')
})
it('retains an assembly failure separately when pages are verified and automation is disabled',()=>{
 draw({...state,production:{...state.production!,phase:'reconciliation',status:'failed'},automation:{autoPublish:false,changeKind:'',summary:'',update:null}})
 expect(screen.getByText('Extraction: Failed')).toBeVisible()
 const stages=screen.getAllByRole('listitem')
 expect(stages[1]).toHaveTextContent('Completed')
 expect(stages[2]).toHaveTextContent('Unknown')
})
it('keeps existing channel availability separate from a replacement pipeline awaiting review',()=>{
 const local:NonNullable<OnlineBulletinState['local']>={revision:7,reviewIssues:[],document:{issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:4,components:[],pages:[],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:'b'.repeat(64),assets:[],pages:[]}}}
 draw({...state,local,publishedRevision:7,incomingRevision:8})
 expect(screen.getByText('Online: Published')).toBeVisible()
 expect(screen.getAllByRole('listitem')[4]).toHaveTextContent('PublicationWaiting')
})
it('re-enters terminal failed work with its confirmed count and a separate semantic status',()=>{
 draw({...state,production:{...state.production!,phase:'recognition',status:'failed',verifiedPages:1},automation:{autoPublish:true,changeKind:'',summary:'',update:{id:'semantic',status:'failed',attempts:1,errorCode:'private-error',resultRevision:null}}})
 const stages=screen.getAllByRole('listitem')
 expect(stages[1]).toHaveTextContent('Failed')
 expect(stages[2]).toHaveTextContent('Failed')
 expect(document.body).not.toHaveTextContent('private-error')
})
it('localizes the phases for Traditional Chinese',()=>{
 document.cookie='hhc_admin_locale=zh-Hant; Path=/'
 draw()
 expect(screen.getByRole('region',{name:'週報製作進度'})).toBeVisible()
 expect(screen.getByText('語意整理')).toBeVisible()
})
it('handles future unknown lifecycle values without exposing raw status text',()=>{
 const next:OnlineBulletinState=JSON.parse(JSON.stringify(state))
 Object.assign(next.production!,{phase:'future-phase',status:'private-provider-response',totalPages:null,verifiedPages:-1})
 draw(next)
 expect(screen.getByText('Verified page progress unavailable')).toBeVisible()
 expect(document.body).not.toHaveTextContent('private-provider-response')
 expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('Unknown')
})

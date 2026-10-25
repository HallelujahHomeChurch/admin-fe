import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import type {components,OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {newBlock} from './online-content'
import {SourceRepairDialog} from './SourceRepairDialog'

const api={getOnlineBulletinSourceParts:vi.fn()}
vi.mock('../../auth/auth-context',()=>({useAuth:()=>({cmsApi:{onlineBulletins:api}})}))
const state:OnlineBulletinState={issueId:'issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:5,canonicalMetadata:{title:'Title',subtitle:'',date:'2026-10-18',issueNumber:1743},pdfStatus:'published',documentId:'document',version:3,draftStatus:'reviewRequired',baseRevision:1,incomingRevision:null,publishedRevision:1,publishedMetadata:null,metadataSyncPending:false,confirmed:false,extraction:null,layout:null,local:{revision:2,reviewIssues:[],document:{issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:4,pages:['p1','p2','p3','p4'].map(id=>({id,width:600,height:800})),components:[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:{...newBlock(),id:'title'},blocks:[{...newBlock(),id:'paragraph'}]}}],layoutManifest:{templateVersion:'v1',rendererVersion:'v10',rendererArtifactSha256:'b'.repeat(64),assets:[],pages:[{pageId:'p1',slots:[]},{pageId:'p2',slots:[{id:'slot',componentId:'body',blockId:'paragraph',box:{x:.1,y:.1,width:.8,height:.1},fragments:[]}]}]}}}}
const catalog:components['schemas']['OnlineBulletinSourceRepairCatalog']={documentId:'document',version:3,revision:2,canonicalVersion:5,sourceChecksum:'a'.repeat(64),parts:[{id:'c'.repeat(64),kind:'image',page:2,available:true,box:{x:.2,y:.4,width:.4,height:.2}},{id:'d'.repeat(64),kind:'text',page:2,text:'原稿保留的文字',available:true,box:{x:.1,y:.2,width:.8,height:.02}}]}
beforeEach(()=>{api.getOnlineBulletinSourceParts.mockReset();api.getOnlineBulletinSourceParts.mockResolvedValue(structuredClone(catalog))})

it('restores a selected source part through a bounded versioned input without browser coordinates or assets',async()=>{
  const repair=vi.fn().mockResolvedValue({status:'saved'}),close=vi.fn(),source=vi.fn()
  render(<LocaleProvider><SourceRepairDialog state={state} page={2} kind="image" onClose={close} onSourcePage={source} onRepair={repair}/></LocaleProvider>)
  fireEvent.click(await screen.findByRole('radio'))
  fireEvent.change(screen.getByLabelText('Place in section'),{target:{value:'body'}})
  fireEvent.change(screen.getByLabelText('Reading position'),{target:{value:'paragraph'}})
  expect(screen.getByRole('button',{name:'Restore and validate'})).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Describe the image for readers'),{target:{value:'Illustration from the source'}})
  fireEvent.click(screen.getByRole('button',{name:'Restore and validate'}))
  await waitFor(()=>expect(close).toHaveBeenCalledOnce())
  expect(repair).toHaveBeenCalledWith({canonicalVersion:5,revision:2,sourceChecksum:'a'.repeat(64),partId:'c'.repeat(64),componentId:'body',afterBlockId:'paragraph',alt:'Illustration from the source'})
  expect(source).toHaveBeenCalledWith(2)
  expect(source).toHaveBeenLastCalledWith(2,true)
})

it('keeps selection available for retry while the ordinary asset scan is pending',async()=>{
  const repair=vi.fn().mockResolvedValue({status:'waitingForScan'}),close=vi.fn()
  render(<LocaleProvider><SourceRepairDialog state={state} page={2} kind="image" onClose={close} onSourcePage={vi.fn()} onRepair={repair}/></LocaleProvider>)
  fireEvent.click(await screen.findByRole('radio'));fireEvent.change(screen.getByLabelText('Place in section'),{target:{value:'body'}});fireEvent.change(screen.getByLabelText('Describe the image for readers'),{target:{value:'Image'}})
  fireEvent.click(screen.getByRole('button',{name:'Restore and validate'}))
  expect(await screen.findByText(/The image is being checked/)).toBeVisible()
  expect(close).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'Retry'})).toBeEnabled()
})

it('rejects a source catalog from a different saved revision',async()=>{
  api.getOnlineBulletinSourceParts.mockResolvedValue({...catalog,revision:4})
  render(<LocaleProvider><SourceRepairDialog state={state} page={2} onClose={vi.fn()} onSourcePage={vi.fn()} onRepair={vi.fn()}/></LocaleProvider>)
  expect(await screen.findByRole('alert')).toHaveTextContent('Source repair was not completed')
  expect(screen.queryByRole('radio')).not.toBeInTheDocument()
})

it('explains unavailable legacy images instead of offering a repair that cannot run',async()=>{
  api.getOnlineBulletinSourceParts.mockResolvedValue({...catalog,parts:[{...catalog.parts[0],available:false}]})
  render(<LocaleProvider><SourceRepairDialog state={state} page={2} onClose={vi.fn()} onSourcePage={vi.fn()} onRepair={vi.fn()}/></LocaleProvider>)
  expect(await screen.findByRole('radio')).toBeDisabled()
  expect(screen.getByText('Reconvert this PDF to prepare its source image.')).toBeVisible()
})

it('can remove a restored image even when its asset is unavailable',async()=>{
  const current=structuredClone(state),repair=vi.fn().mockResolvedValue({status:'saved'}),close=vi.fn()
  current.local!.document.components[0].illustrations=[{id:catalog.parts[0].id,componentId:'body',pageId:'p2',box:catalog.parts[0].box,alt:'Old image',sha256:'e'.repeat(64),sizeBytes:100}]
  api.getOnlineBulletinSourceParts.mockResolvedValue({...catalog,parts:[{...catalog.parts[0],available:false}]})
  render(<LocaleProvider><SourceRepairDialog state={current} page={2} onClose={close} onSourcePage={vi.fn()} onRepair={repair}/></LocaleProvider>)
  fireEvent.click(await screen.findByRole('radio'))
  fireEvent.click(screen.getByRole('button',{name:'Remove restored image and validate'}))
  await waitFor(()=>expect(close).toHaveBeenCalledOnce())
  expect(repair).toHaveBeenCalledWith({canonicalVersion:5,revision:2,sourceChecksum:'a'.repeat(64),partId:catalog.parts[0].id,componentId:'body',remove:true})
})

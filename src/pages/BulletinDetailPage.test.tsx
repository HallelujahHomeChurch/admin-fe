import { pasteText } from '../test/paste-text'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider,BULLETIN_RENDERER_V1_DIGEST } from '@hallelujahhomechurch/ui'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import type { ReactNode } from 'react'
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../auth/auth-context'
import { CmsApiError, type BulletinIssue } from '../lib/cms-api'
import { LocaleProvider } from '../preferences/locale-context'
import { BulletinDetailPage } from './BulletinDetailPage'
import {writePendingUpload,type PendingBulletinUpload} from './bulletins/pending-bulletin-upload'
import { CmsPage } from './CmsPage'

vi.mock('../auth/auth-context', () => ({ useAuth: vi.fn() }))

const issue = {
  id: 'issue-1',
  issueNumber: 1732,
  issueDate: '2026-07-13',
  status: 'draft' as const,
  version: 2,
  createdAt: '2026-07-13T00:00:00Z',
  updatedAt: '2026-07-13T00:00:00Z',
  createdBy: 'admin',
  updatedBy: 'admin',
  versions: [{
    id: 'version-1',
    issueId: 'issue-1',
    series: 'general' as const,
    locale: 'zh-Hant' as const,
    title: '2026-07-13 週報',
    subtitle: '',
    pdfAssetId: 'asset-1',
    pdfFileName: 'weekly.pdf',
    status: 'draft' as const,
    version: 1,
    createdAt: '2026-07-13T00:00:00Z',
    updatedAt: '2026-07-13T00:00:00Z',
  }],
}

const savedOnlineLocal=(revision:number):NonNullable<OnlineBulletinState['local']>=>({revision,reviewIssues:[],document:{issueId:'issue-1',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:1,components:[],pages:[{id:'p',width:600,height:800}],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:BULLETIN_RENDERER_V1_DIGEST,layoutValidationHash:'b'.repeat(64),assets:[],pages:[{pageId:'p',slots:[]}]}}})

const cmsApi = {
  onlineBulletins: {getOnlineBulletinState:vi.fn()},
  getAdminBulletinAccess: vi.fn(),
  listBulletins: vi.fn(),
  listCampaigns: vi.fn(),
  getBulletin: vi.fn(),
  getBulletinAssetStatus: vi.fn(),
  retryBulletinAssetScan: vi.fn(),
  createBulletin: vi.fn(),
  updateBulletin: vi.fn(),
  updateBulletinPublication: vi.fn(),
  createBulletinUpload: vi.fn(),
  uploadFile: vi.fn(),
  completeBulletinUpload: vi.fn(),
  publishBulletin: vi.fn(),
  unpublishBulletin: vi.fn(),
  deleteBulletin: vi.fn(),
  updateBulletinVersion: vi.fn(),
  deleteBulletinVersion: vi.fn(),
  listBulletinRevisions: vi.fn(),
  restoreBulletinRevision: vi.fn(),
  previewBulletinTranslation: vi.fn(),
  listBulletinWatermarkVersions: vi.fn(),
  listBulletinWatermarkInvestigations: vi.fn(),
}

function Providers({ children }: { children: ReactNode }) {
  return <LocaleProvider><ToastProvider dismissLabel="Close">{children}</ToastProvider></LocaleProvider>
}

function renderDetail() {
  const router = createMemoryRouter([
    { path: '/content/bulletins/:issueId', element: <Providers><Link to="/other">Other navigation</Link><BulletinDetailPage /></Providers> },
    { path: '/content/bulletins', element: <h1>Bulletin list</h1> },
    { path: '/other', element: <h1>Other page</h1> },
    { path: '/content/bulletins/:issueId/online/general/zh-Hant', element: <h1>Online editor</h1> },
  ], { initialEntries: ['/content/bulletins/issue-1'] })
  render(<RouterProvider router={router} />)
  return router
}

async function editionRow(series: 'General bulletin' | "Children's bulletin", locale: string) {
  const group = (await screen.findByRole('heading', {name: series})).closest('.cms-locale-list') as HTMLElement
  return within(group).getByText(locale).closest('.cms-locale-row') as HTMLElement
}

async function fillNewBulletin() {
  await userEvent.click(await screen.findByRole('button', {name: 'Create issue'}))
  await userEvent.type(screen.getByLabelText('Issue number'), '1748')
  const [month, day, year] = await screen.findAllByRole('spinbutton')
  await userEvent.type(month!, '7')
  await userEvent.type(day!, '20')
  await userEvent.type(year!, '2026')
  await userEvent.type(screen.getByRole('textbox', {name: 'Title'}), 'Weekly bulletin')
  const subtitle = screen.getByRole('textbox', {name: 'Subtitle'})
  await pasteText(subtitle, 'Weekly message')
  expect(subtitle).toHaveValue('Weekly message')
  await userEvent.upload(screen.getByLabelText('PDF file'), new File(['PDF'], 'weekly.pdf', {type: 'application/pdf'}))
}

describe('weekly bulletin routes', () => {
  beforeEach(() => {
    sessionStorage.clear()
    for (const method of Object.values(cmsApi)) if(typeof method==='function')method.mockReset()
    cmsApi.onlineBulletins.getOnlineBulletinState.mockReset().mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,automation:{autoPublish:false,update:null},version:0,documentId:'',publishedRevision:null,local:null})
    cmsApi.getAdminBulletinAccess.mockResolvedValue({ requestedEnabled: true, effectiveEnabled: true, status: 'enabled', version: 1, operationId: null, completed: 0, total: 0 })
    cmsApi.listBulletins.mockResolvedValue({ data: [issue], meta: { page: 1, pageSize: 20, total: 1 } })
    cmsApi.listCampaigns.mockResolvedValue({items:[],page:1,perPage:20,total:0})
    cmsApi.getBulletin.mockResolvedValue(issue)
    cmsApi.getBulletinAssetStatus.mockResolvedValue({ id: 'asset-1', uploadStatus: 'completed', scanStatus: 'clean', processingStatus: 'not_required', retryable: false })
    cmsApi.createBulletinUpload.mockResolvedValue({ asset: { id: 'asset-2' }, uploadTarget: { url: 'https://upload.example.test/file', method: 'PUT', headers: {}, expiresAt: '2026-07-13T01:00:00Z' } })
    cmsApi.uploadFile.mockResolvedValue(undefined)
    cmsApi.completeBulletinUpload.mockResolvedValue({ ...issue, version: 3, versions: [{ ...issue.versions[0], pdfAssetId: 'asset-2', pdfFileName: 'replacement.pdf', version: 2 }] })
    cmsApi.listBulletinWatermarkVersions.mockResolvedValue([])
    cmsApi.listBulletinWatermarkInvestigations.mockResolvedValue({items: []})
    vi.mocked(useAuth).mockReturnValue({
      cmsApi,
      profile: {id:'admin', permissions: ['cms:bulletins:read', 'cms:bulletins:write', 'cms:bulletins:publish'] },
    } as never)
  })

  it('shows three general PDFs, folds children, and places manual publication on the PDF row',async()=>{
    const channels={pdf:false,traditional:false,simplified:false}
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1748,publicationOutcome:{status:'draft',nextAction:'publish',availability:channels,current:channels}})
    renderDetail()
    const publish=await screen.findByRole('button',{name:/^Publish General bulletin/})
    expect(publish.closest('.cms-locale-row')).toHaveTextContent('weekly.pdf')
    const general=(await screen.findByRole('heading',{name:'General bulletin'})).closest('.cms-locale-list')!
    expect(general.querySelectorAll('.cms-locale-row')).toHaveLength(3)
    expect(screen.queryByRole('heading',{name:"Children's bulletin"})).not.toBeInTheDocument()
    expect(within(screen.getByRole('region',{name:'Publication status'})).getAllByText('Unavailable')).toHaveLength(5)
    await userEvent.click(screen.getByRole('button',{name:'Other PDF editions'}))
    expect(screen.getByRole('heading',{name:"Children's bulletin"})).toBeVisible()
    expect(general.querySelectorAll('.cms-locale-row')).toHaveLength(3)
  })

  it('shows an existing public issue as published and refuses the old server draft action',async()=>{
    const channels={pdf:true,traditional:true,simplified:true}
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747,versions:[{...issue.versions[0],status:'published'}],publicationOutcome:{status:'draft',nextAction:'publish',availability:channels,current:{...channels,traditional:false}}})
    renderDetail()
    expect(await screen.findByText('Published')).toBeVisible()
    expect(screen.queryByRole('button',{name:'Publish bulletin'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Publish changes'})).not.toBeInTheDocument()
    const card = screen.getByRole('region', {name: 'Publication status'})
    expect(within(card).getByText('Previous version available').closest('dd')?.previousElementSibling).toHaveTextContent('Traditional Chinese')
    expect(within(card).getAllByText('Unavailable')).toHaveLength(2)
    expect(screen.queryByRole('heading',{name:'Draft'})).not.toBeInTheDocument()
    expect(cmsApi.updateBulletinPublication).not.toHaveBeenCalled()
  })

  it('reads general PDF availability by language even while a replacement is a draft',async()=>{
    const channels={pdf:false,traditional:false,simplified:false}
    const versions=[
      {...issue.versions[0],locale:'zh-Hans',status:'draft',pdfAvailability:'previous'},
      {...issue.versions[0],locale:'en',status:'published',pdfAvailability:'current'},
      {...issue.versions[0],series:'children',locale:'zh-Hant',status:'published',pdfAvailability:'current'},
    ]
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1748,versions,publicationOutcome:{status:'draft',availability:channels,current:channels}})
    renderDetail()
    const card=await screen.findByRole('region',{name:'Publication status'})
    const pdf=within(card).getByRole('heading',{name:'PDF'}).parentElement!
    const status=(language:string)=>within(pdf).getByText(language).nextElementSibling
    expect(status('Traditional Chinese')).toHaveTextContent('Unavailable')
    expect(status('Simplified Chinese')).toHaveTextContent('Previous version available')
    expect(status('English')).toHaveTextContent('Available')
    expect(within(card).queryByRole('button')).not.toBeInTheDocument()
  })

  it('keeps a withdrawn online edition independently restorable in the online editor',async()=>{
    const channels={pdf:true,traditional:true,simplified:false}
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747,versions:[{...issue.versions[0],status:'published'}],publicationOutcome:{status:'withdrawn',nextAction:'publish',availability:channels,current:channels}})
    renderDetail()
    expect(await screen.findByText('Published')).toBeVisible()
    expect(screen.queryByRole('button',{name:'Publish changes'})).not.toBeInTheDocument()
    expect(cmsApi.updateBulletinPublication).not.toHaveBeenCalled()
  })

  it('creates and uploads from one form without a second publish action',async()=>{
    cmsApi.createBulletin.mockResolvedValue({...issue,issueNumber:1748,versions:[]})
    const router=createMemoryRouter([
      {path:'/content/bulletins',element:<Providers><CmsPage/></Providers>},
      {path:'/content/bulletins/:issueId',element:<h1>Upload accepted</h1>},
    ],{initialEntries:['/content/bulletins']})
    render(<RouterProvider router={router}/>)
    await fillNewBulletin()
    await userEvent.click(screen.getByRole('button',{name:'Upload'}))
    expect(await screen.findByRole('heading',{name:'Upload accepted'})).toBeVisible()
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledWith('issue-1','asset-2',2,expect.objectContaining({autoPublish:true,notifySubscribers:false,fileName:'weekly.pdf'}),expect.any(AbortSignal))
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
    expect(sessionStorage.length).toBe(0)
  })

  it('keeps manual publication available for additional PDF editions',async()=>{
    const channels={pdf:true,traditional:true,simplified:true}
    const child={...issue.versions[0],id:'child',series:'children',locale:'en'}
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747,publicationOutcome:{commandToken:'a'.repeat(64),status:'published',availability:channels,current:channels},versions:[{...issue.versions[0],status:'published'},child]})
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Other PDF editions'}))
    expect(await screen.findByRole('button',{name:"Publish Children's bulletin English"})).toBeEnabled()
  })

  it('lets an unsuccessful metadata correction be edited and resubmitted',async()=>{
    const channels={pdf:true,traditional:true,simplified:true}
    const pending={issueNumber:1748,issueDate:'2026-07-13',title:'Pending title',subtitle:'Pending subtitle'}
    const current={...issue,issueNumber:1747,publicationOutcome:{commandToken:'a'.repeat(64),status:'needs_attention',reason:'metadata_mismatch',nextAction:'update_metadata',pendingMetadata:pending,availability:channels,current:channels},versions:[{...issue.versions[0],status:'published'}]}
    cmsApi.getBulletin.mockResolvedValue(current)
    cmsApi.updateBulletinPublication.mockResolvedValue({issue:current,outcome:current.publicationOutcome})
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Check details'}))
    const number=screen.getByRole('textbox',{name:'Issue number'})
    expect(number).toHaveFocus();expect(number).toHaveValue('1748')
    await userEvent.clear(number);await userEvent.type(number,'1749')
    await userEvent.click(screen.getByRole('button',{name:'Save and update'}))
    await waitFor(()=>expect(cmsApi.updateBulletinPublication).toHaveBeenCalledWith('issue-1',2,{commandToken:'a'.repeat(64),metadata:{...pending,issueNumber:1749}},expect.any(String),expect.any(AbortSignal)))
  })

  it('waits for a current read before releasing the pending command',async()=>{
    const channels={pdf:false,traditional:false,simplified:false}
    const current={...issue,issueNumber:1747,publicationOutcome:{commandToken:'a'.repeat(64),status:'needs_attention',reason:'processing_failed',nextAction:'resume',availability:channels,current:channels}}
    cmsApi.getBulletin.mockResolvedValue(current)
    cmsApi.updateBulletinPublication.mockResolvedValue({issue:current,outcome:current.publicationOutcome})
    renderDetail()
    const retry=await screen.findByRole('button',{name:'Retry update'})
    let finish!:(value:unknown)=>void
    cmsApi.getBulletin.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
    await userEvent.click(retry)
    await waitFor(()=>expect(finish).toBeTypeOf('function'))
    const signal=cmsApi.getBulletin.mock.calls.at(-1)![1] as AbortSignal
    expect(signal.aborted).toBe(false)
    expect(sessionStorage.length).toBe(1)
    await act(async()=>finish({...current,version:3,publicationOutcome:{commandToken:'a'.repeat(64),status:'published',availability:{pdf:true,traditional:true,simplified:true},current:{pdf:true,traditional:true,simplified:true}}}))
    expect(await screen.findByText('Published')).toBeVisible()
    expect(sessionStorage.length).toBe(0)
  })

  it('retains the selected PDF and retries the existing draft when request storage fails',async()=>{
    cmsApi.createBulletin.mockResolvedValue({...issue,issueNumber:1748,versions:[]})
    const router=createMemoryRouter([
      {path:'/content/bulletins',element:<CmsPage/>},
      {path:'/content/bulletins/:issueId',element:<h1>Saved draft</h1>},
    ],{initialEntries:['/content/bulletins']})
    render(<Providers><RouterProvider router={router}/></Providers>)
    await fillNewBulletin()
    const storage=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('full')})
    try{
      await userEvent.click(screen.getByRole('button',{name:'Upload'}))
      expect(await screen.findByText('Upload not completed. Your details are kept here; please retry.')).toBeVisible()
      expect((screen.getByLabelText('PDF file') as HTMLInputElement).files?.[0]?.name).toBe('weekly.pdf')
      expect(cmsApi.completeBulletinUpload).not.toHaveBeenCalled()
      storage.mockRestore()
      await userEvent.click(screen.getByRole('button',{name:'Upload'}))
      expect(await screen.findByRole('heading',{name:'Saved draft'})).toBeVisible()
      expect(cmsApi.createBulletin).toHaveBeenCalledTimes(1)
    }finally{storage.mockRestore()}
  })

  it('retries a draft attachment with the original file and settings after a lost reply',async()=>{
    cmsApi.createBulletin.mockResolvedValue({...issue,issueNumber:1748,versions:[]})
    cmsApi.completeBulletinUpload.mockRejectedValueOnce(new Error('reply lost')).mockResolvedValueOnce(issue)
    const router=createMemoryRouter([{path:'/content/bulletins',element:<CmsPage/>},{path:'/content/bulletins/:issueId',element:<h1>Saved draft</h1>}],{initialEntries:['/content/bulletins']})
    render(<Providers><RouterProvider router={router}/></Providers>)
    await fillNewBulletin()
    await userEvent.click(screen.getByRole('checkbox',{name:'Publish automatically'}))
    await userEvent.click(screen.getByRole('button',{name:'Upload'}))
    expect(await screen.findByText('Upload not completed. Your details are kept here; please retry.')).toBeVisible()
    await userEvent.click(screen.getByRole('button',{name:'Upload'}))
    expect(await screen.findByRole('heading',{name:'Saved draft'})).toBeVisible()
    expect(cmsApi.createBulletin).toHaveBeenCalledTimes(1)
    expect(cmsApi.createBulletinUpload).toHaveBeenCalledTimes(1)
    expect(cmsApi.uploadFile).toHaveBeenCalledTimes(1)
    const [first,second]=cmsApi.completeBulletinUpload.mock.calls
    expect(second!.slice(0,4)).toEqual(first!.slice(0,4))
    expect(second![3].autoPublish).toBe(false)
  })

  it('publishes an explicit draft without another upload',async()=>{
    const channels={pdf:false,traditional:false,simplified:false}
    const current={...issue,issueNumber:1747,publicationOutcome:{commandToken:'a'.repeat(64),status:'draft',nextAction:'publish',availability:channels,current:channels}}
    cmsApi.getBulletin.mockResolvedValue(current)
    cmsApi.updateBulletinPublication.mockResolvedValue({issue:current,outcome:current.publicationOutcome})
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:/^Publish General bulletin/}))
    const dialog=await screen.findByRole('dialog')
    expect(within(dialog).getByRole('checkbox',{name:'Notify subscribers'})).not.toBeChecked()
    await userEvent.click(within(dialog).getByRole('button',{name:'Publish'}))
    await waitFor(()=>expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1',2,{series:'general',locale:'zh-Hant'},{notifySubscribers:false}))
    expect(cmsApi.updateBulletinPublication).not.toHaveBeenCalled()
    expect(cmsApi.completeBulletinUpload).not.toHaveBeenCalled()
  })

  it('requires saving local edits before publishing an explicit draft',async()=>{
    const channels={pdf:false,traditional:false,simplified:false}
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747,publicationOutcome:{commandToken:'a'.repeat(64),status:'draft',nextAction:'publish',availability:channels,current:channels}})
    renderDetail()
    const number=await screen.findByRole('textbox',{name:'Issue number'})
    await userEvent.clear(number);await userEvent.type(number,'1748')
    const publish=screen.getByRole('button',{name:/^Publish General bulletin/})
    expect(publish).toBeDisabled()
    await userEvent.click(publish)
    expect(cmsApi.updateBulletinPublication).not.toHaveBeenCalled()
    expect(number).toHaveValue('1748')
  })

  it('warns before leaving an unconfirmed publication request',async()=>{
    const channels={pdf:false,traditional:false,simplified:false}
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747,publicationOutcome:{commandToken:'a'.repeat(64),status:'needs_attention',nextAction:'resume',availability:channels,current:channels}})
    cmsApi.updateBulletinPublication.mockImplementation(()=>new Promise(()=>{}))
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Retry update'}))
    expect(await screen.findByText('Submitting your request. Please wait for confirmation.')).toBeVisible()
    expect(screen.queryByText('You can leave this page.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button',{name:'Back'}))
    expect(await screen.findByRole('alertdialog',{name:'Request not confirmed'})).toBeVisible()
    await userEvent.click(screen.getByRole('button',{name:'Stay here'}))
    expect(screen.getByText('Submitting your request. Please wait for confirmation.')).toBeVisible()
    const event=new Event('beforeunload',{cancelable:true})
    window.dispatchEvent(event);expect(event.defaultPrevented).toBe(true)
  })

  it('preserves empty title and changed subtitle and asks for a title before saving',async()=>{
    renderDetail()
    const fields=within(await editionRow('General bulletin','繁體中文')).getAllByRole('textbox')
    await userEvent.clear(fields[0]!);await userEvent.type(fields[1]!,'Keep this subtitle')
    await userEvent.click(screen.getByRole('button',{name:'Save draft'}))
    expect(await screen.findByText('Enter a title for each PDF version.')).toBeVisible()
    expect(fields[0]).toHaveValue('');expect(fields[1]).toHaveValue('Keep this subtitle')
    expect(cmsApi.updateBulletinVersion).not.toHaveBeenCalled()
    expect(cmsApi.updateBulletinPublication).not.toHaveBeenCalled()
  })

  it.each(['draft','withdrawn'] as const)('saves %s metadata without requesting publication',async(status)=>{
    const channels={pdf:false,traditional:false,simplified:false}
    const current={...issue,issueNumber:1747,publicationOutcome:{commandToken:'a'.repeat(64),status,nextAction:'publish' as const,availability:channels,current:channels}}
    cmsApi.getBulletin.mockResolvedValue(current)
    cmsApi.updateBulletinPublication.mockResolvedValue({issue:current,outcome:current.publicationOutcome})
    renderDetail()
    const number=await screen.findByRole('textbox',{name:'Issue number'})
    await userEvent.clear(number);await userEvent.type(number,'1748')
    await userEvent.click(screen.getByRole('button',{name:'Save draft'}))
    await waitFor(()=>expect(cmsApi.updateBulletinPublication).toHaveBeenCalledWith('issue-1',2,{metadata:{issueNumber:1748,issueDate:issue.issueDate,title:issue.versions[0].title,subtitle:''},commandToken:'a'.repeat(64)},expect.any(String),expect.any(AbortSignal)))
    expect(cmsApi.updateBulletin).not.toHaveBeenCalled()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it('keeps the successful version and unsaved fields when a later edition fails to save',async()=>{
    const child={...issue.versions[0],id:'child',series:'children' as const,locale:'en' as const,title:'Child'}
    let current={...issue,versions:[...issue.versions,child]},failed=false
    cmsApi.getBulletin.mockImplementation(async()=>structuredClone(current))
    cmsApi.updateBulletinVersion.mockImplementation(async(_id,edition,version,title,subtitle)=>{
      if(version!==current.version)throw new CmsApiError(412,'version_conflict','changed')
      if(edition.series==='children'&&!failed){failed=true;throw new Error('offline')}
      current={...current,version:version+1,versions:current.versions.map(v=>v.series===edition.series&&v.locale===edition.locale?{...v,title,subtitle}:v)}
      return structuredClone(current)
    })
    renderDetail()
    const source=within(await editionRow('General bulletin','繁體中文')).getAllByRole('textbox')[0]!
    const second=within(await editionRow("Children's bulletin",'English')).getAllByRole('textbox')[0]!
    await userEvent.clear(source);await userEvent.type(source,'Changed source')
    await userEvent.clear(second);await userEvent.type(second,'Changed child')
    await userEvent.click(screen.getByRole('button',{name:'Save draft'}))
    await screen.findByRole('alert')
    expect(source).toHaveValue('Changed source');expect(second).toHaveValue('Changed child')
    await userEvent.click(screen.getByRole('button',{name:'Save draft'}))
    await waitFor(()=>expect(current.version).toBe(4))
    expect(cmsApi.updateBulletinVersion).toHaveBeenCalledTimes(3)
    expect(cmsApi.updateBulletinVersion.mock.calls[2]![2]).toBe(3)
  })

  it('shows one outcome and saves published metadata as one coordinated update',async()=>{
    const published={...issue,issueNumber:1746,status:'published' as const,publicationOutcome:{commandToken:'a'.repeat(64),status:'published' as const,availability:{pdf:true,traditional:true,simplified:true},current:{pdf:true,traditional:true,simplified:true}},versions:[{...issue.versions[0],status:'published' as const}]}
    cmsApi.getBulletin.mockResolvedValue(published)
    cmsApi.updateBulletinPublication.mockResolvedValue({issue:published,outcome:{...published.publicationOutcome,status:'preparing'}})
    renderDetail()
    const number=await screen.findByLabelText('Issue number')
    expect(number).toBeEnabled()
    await userEvent.clear(number)
    await userEvent.type(number,'1747')
    await userEvent.click(screen.getByRole('button',{name:'Save and update'}))
    await waitFor(()=>expect(cmsApi.updateBulletinPublication).toHaveBeenCalledWith('issue-1',2,{commandToken:'a'.repeat(64),metadata:{issueNumber:1747,issueDate:'2026-07-13',title:issue.versions[0].title,subtitle:''}},expect.any(String),expect.any(AbortSignal)))
    expect(cmsApi.updateBulletin).not.toHaveBeenCalled()
    expect(screen.queryByText(/Unpublish every PDF/)).not.toBeInTheDocument()
    expect(screen.queryByText(/source_publication_changed/)).not.toBeInTheDocument()
  })

  it.each(['none','title','clear','number'])('reconciles background editions without inventing edits (local edit: %s)',async edit=>{
    const edited=edit!=='none'
    const channels={pdf:false,traditional:false,simplified:false}
    const current={...issue,issueNumber:1747,publicationOutcome:{status:'preparing',availability:channels,current:channels}}
    let finish!:(value:unknown)=>void
    const refreshed=new Promise(resolve=>{finish=resolve})
    cmsApi.getBulletin.mockResolvedValueOnce(current).mockReturnValue(refreshed)
    renderDetail()
    const row=await editionRow('General bulletin','繁體中文')
    const [title]=within(row).getAllByRole('textbox')
    if(edit==='title'||edit==='clear'){await userEvent.clear(title);if(edit==='title')await userEvent.type(title,'My unsaved title')}
    if(edit==='number'){const number=screen.getByRole('textbox',{name:'Issue number'});await userEvent.clear(number);await userEvent.type(number,'1748')}
    const available={pdf:true,traditional:true,simplified:true}
    await act(async()=>finish({...current,version:3,issueDate:'2026-07-20',versions:[{...issue.versions[0],subtitle:'Server subtitle'},{...issue.versions[0],id:'simplified',locale:'zh-Hans',title:'自动生成的标题'}],publicationOutcome:{status:'published',availability:available,current:available}}))
    await screen.findByText('Published')
    expect(title).toHaveValue(edit==='title'?'My unsaved title':edit==='clear'?'':issue.versions[0].title)
    expect(screen.getByRole('textbox',{name:'Issue number'})).toHaveValue(edit==='number'?'1748':'1747')
    expect(within(row).getAllByRole('textbox')[1]).toHaveValue('Server subtitle')
    await userEvent.click(screen.getByRole('button',{name:'Other PDF editions'}))
    const simplified=await editionRow('General bulletin','简体中文')
    expect(within(simplified).getAllByRole('textbox')[0]).toHaveValue('自动生成的标题')
    if(!edited)expect(screen.getByRole('button',{name:'Save and update'})).toBeDisabled()
    await userEvent.click(screen.getByRole('link',{name:'Other navigation'}))
    if(edited)expect(await screen.findByRole('alertdialog')).toHaveTextContent('unsaved')
    else expect(await screen.findByRole('heading',{name:'Other page'})).toBeVisible()
  })

  it('clears recovery feedback when a delayed upload receipt confirms the same request',async()=>{
    const channels={pdf:false,traditional:false,simplified:false}
    const current={...issue,issueNumber:1747,publicationOutcome:{status:'needs_attention',nextAction:'replace_source',availability:channels,current:channels}}
    const next={...current,version:3,versions:[{...issue.versions[0],pdfAssetId:'asset-2'}],publicationOutcome:{...current.publicationOutcome,status:'preparing',nextAction:undefined}}
    let complete!:(value:unknown)=>void
    cmsApi.getBulletin.mockResolvedValueOnce(current).mockResolvedValue(next)
    cmsApi.completeBulletinUpload.mockImplementation(()=>new Promise(resolve=>{complete=resolve}))
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:0,documentId:'',pdfStatus:'draft',local:null,publishedRevision:null,automation:{autoPublish:false,update:null}})
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Replace PDF'}))
    await userEvent.upload(screen.getByLabelText('PDF file'),new File(['replacement'],'replacement.pdf',{type:'application/pdf'}))
    await userEvent.click(screen.getByRole('button',{name:'Upload and publish automatically'}))
    await waitFor(()=>expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(1))
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:3,version:1,documentId:'online',pdfStatus:'draft',local:null,publishedRevision:null,automation:{autoPublish:true,update:null}})
    await screen.findByText('Your PDF is attached. Publication progress will update here.',{}, {timeout:5000})
    await act(async()=>complete(next))
    await waitFor(()=>expect(screen.queryByText('Your PDF is attached. Publication progress will update here.')).not.toBeInTheDocument())
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(1)
  })

  it('keeps polling when a terminal read is older than the confirmed upload',async()=>{
    const channels={pdf:false,traditional:false,simplified:false}
    const current={...issue,issueNumber:1747,publicationOutcome:{status:'needs_attention',nextAction:'replace_source',availability:channels,current:channels}}
    const receipt={...issue,issueNumber:1747,version:3,versions:[{...issue.versions[0],pdfAssetId:'asset-2'}]}
    const fresh={...receipt,publicationOutcome:{status:'published',availability:{pdf:true,traditional:true,simplified:true},current:{pdf:true,traditional:true,simplified:true}}}
    cmsApi.getBulletin.mockResolvedValueOnce(current).mockResolvedValueOnce(current).mockResolvedValue(fresh)
    cmsApi.completeBulletinUpload.mockResolvedValue(receipt)
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Replace PDF'}))
    await userEvent.upload(screen.getByLabelText('PDF file'),new File(['replacement'],'replacement.pdf',{type:'application/pdf'}))
    await userEvent.click(screen.getByRole('button',{name:'Upload and publish automatically'}))
    expect(await screen.findByText('Published',{}, {timeout:4000})).toBeVisible()
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(1)
  })

  it.each([false,true])('refreshes a confirmed upload without reverting to legacy UI (read failure: %s)',async failRead=>{
    const channels={pdf:false,traditional:false,simplified:false}
    const current={...issue,issueNumber:1747,publicationOutcome:{status:'needs_attention',reason:'unsupported_source',nextAction:'replace_source',availability:channels,current:channels}}
    let finishRead!:(value:unknown)=>void
    const readback=new Promise(resolve=>{finishRead=resolve})
    cmsApi.getBulletin.mockResolvedValueOnce(current).mockImplementation(()=>failRead?Promise.reject(new Error('offline')):readback)
    const receipt={...issue,issueNumber:1747,version:3,versions:[{...issue.versions[0],pdfAssetId:'asset-2',pdfFileName:'replacement.pdf',version:2}]}
    cmsApi.completeBulletinUpload.mockResolvedValue(receipt)
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:3,version:1,documentId:'online',pdfStatus:'draft',local:null,publishedRevision:null,automation:{autoPublish:true,update:null}})
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Replace PDF'}))
    await userEvent.upload(screen.getByLabelText('PDF file'),new File(['replacement'],'replacement.pdf',{type:'application/pdf'}))
    await userEvent.click(screen.getByRole('button',{name:'Upload and publish automatically'}))
    expect(await screen.findByText(failRead?'Unable to refresh. Showing the last confirmed status.':'Checking publication status…')).toBeVisible()
    expect(screen.getByRole('button',{name:'Other PDF editions'})).toBeVisible()
    expect(screen.queryByText(/Your PDF is attached/)).not.toBeInTheDocument()
    expect(sessionStorage.length).toBe(0)
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(1)
    if(failRead){
      await screen.findByText('Unable to refresh. Showing the last confirmed status.')
      expect(screen.queryByText(/Could not upload/)).not.toBeInTheDocument()
    }else{
      await act(async()=>finishRead({...receipt,publicationOutcome:{status:'preparing',availability:channels,current:channels}}))
      expect(await screen.findByText('Preparing your bulletin. You can leave this page.')).toBeVisible()
    }
  })

  it.each([true,false])('captures automatic publication or explicit draft on an eligible upload (%s)', async automatic => {
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1746})
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Upload PDF for General bulletin 繁體中文'}))
    const choice=screen.getByRole('checkbox',{name:'Publish automatically'})
    expect(choice).toBeChecked()
    if(!automatic)await userEvent.click(choice)
    expect(choice).toHaveAccessibleDescription(automatic?'The PDF is published after file and access checks. Online reading is published after content and layout checks.':'Publish the PDF on the issue page and the online edition in the online editor.')
    await userEvent.upload(screen.getByLabelText('PDF file'),new File(['replacement'],'replacement.pdf',{type:'application/pdf'}))
    await userEvent.click(screen.getByRole('button',{name:automatic?'Upload and publish automatically':'Upload and attach'}))
    await waitFor(()=>expect(cmsApi.completeBulletinUpload).toHaveBeenCalledWith('issue-1','asset-2',2,expect.objectContaining({autoPublish:automatic,notifySubscribers:false}),expect.any(AbortSignal)))
  })

  it('keeps write-only uploads as drafts without a publication choice',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1746})
    vi.mocked(useAuth).mockReturnValue({cmsApi,profile:{permissions:['cms:bulletins:read','cms:bulletins:write']}} as never)
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Upload PDF for General bulletin 繁體中文'}))
    expect(screen.queryByRole('checkbox',{name:'Publish automatically'})).not.toBeInTheDocument()
    await userEvent.upload(screen.getByLabelText('PDF file'),new File(['replacement'],'replacement.pdf',{type:'application/pdf'}))
    await userEvent.click(screen.getByRole('button',{name:'Upload and attach'}))
    await waitFor(()=>expect(cmsApi.completeBulletinUpload).toHaveBeenCalledWith('issue-1','asset-2',2,expect.objectContaining({autoPublish:false}),expect.any(AbortSignal)))
  })

  it('refreshes PDF state after asynchronous automatic publication and retains unsaved metadata',async()=>{
    let current:BulletinIssue={...issue,issueNumber:1746}
    let phase:'planning'|'publishing'|'published'='planning'
    cmsApi.getBulletin.mockImplementation(async()=>structuredClone(current))
    cmsApi.completeBulletinUpload.mockImplementation(async()=>{
      current={...current,version:3,versions:[{...current.versions[0]!,pdfAssetId:'asset-2'}]}
      return structuredClone(current)
    })
    cmsApi.onlineBulletins.getOnlineBulletinState.mockImplementation(async()=>{
      if(current.version===2)return {issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:1,documentId:'online',publishedRevision:null,local:null}
      if(phase!=='planning')current={...current,status:phase,version:phase==='published'?5:4,versions:[{...current.versions[0]!,status:phase}]}
      return {issueId:'issue-1',series:'general',contentLocale:'zh-Hant',version:phase==='planning'?2:3,canonicalVersion:current.version,documentId:'online',pdfStatus:current.versions[0]!.status,publishedRevision:phase==='published'?1:null,local:savedOnlineLocal(1),automation:{autoPublish:true,update:{status:phase==='planning'?'planning':'ready'}},metadataSyncPending:false}
    })
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Upload PDF for General bulletin 繁體中文'}))
    await userEvent.upload(screen.getByLabelText('PDF file'),new File(['replacement'],'replacement.pdf',{type:'application/pdf'}))
    await userEvent.click(screen.getByRole('button',{name:'Upload and publish automatically'}))
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const traditional=await editionRow('General bulletin','繁體中文')
    const subtitle=within(traditional).getAllByRole('textbox')[1]!
    await userEvent.type(subtitle,'Unsaved subtitle')
    phase='publishing'
    await waitFor(()=>expect(cmsApi.getBulletin.mock.calls.length).toBeGreaterThanOrEqual(3),{timeout:4000})
    expect(subtitle).toHaveValue('Unsaved subtitle')
    phase='published'
    await waitFor(()=>expect(screen.getByRole('button',{name:'Unpublish General bulletin 繁體中文'})).toBeVisible(),{timeout:4000})
    expect(subtitle).toHaveValue('Unsaved subtitle')
    expect(screen.queryByRole('button',{name:'Publish General bulletin 繁體中文'})).not.toBeInTheDocument()
  })

  it.each([
    ['ready', null, 'ready', 'New online draft: Layout ready; not published'],
    ['published', 2, 'ready', 'Online reading: Published'],
    ['failed', null, 'failed', 'New online draft: Checks need attention'],
  ])('shows independent PDF and online outcomes with automation disabled (%s)', async (_name,publishedRevision,layoutStatus,label) => {
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747,status:'published',versions:[{...issue.versions[0],status:'published'}]})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online',local:savedOnlineLocal(2),publishedRevision,layout:{status:layoutStatus},automation:{autoPublish:false,update:null},metadataSyncPending:false})
    const router=renderDetail()
    const row=await editionRow('General bulletin','繁體中文')
    expect(await within(row).findByText(label)).toBeVisible()
    expect(within(row).getByText('PDF')).toBeVisible()
    expect(within(row).getByText('Published',{exact:true})).toBeVisible()
    expect(screen.queryByText(/cancelled/i)).not.toBeInTheDocument()
    if(layoutStatus==='ready'&&publishedRevision===null){
      await userEvent.click(within(row).getByRole('button',{name:'Online reading'}))
      expect(router.state.location.pathname).toBe('/content/bulletins/issue-1/online/general/zh-Hant')
      expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
    }
  })

  it.each([true,false])('reconciles a lost automatic attach response without old false authority or a permanent lock (%s)',async(autoPublish)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    const fresh={issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:1,documentId:'online',local:null,publishedRevision:null,automation:{autoPublish:false,update:null}}
    let rejectAttach!:(reason:Error)=>void
    cmsApi.completeBulletinUpload.mockImplementation(()=>new Promise((_,reject)=>{rejectAttach=reject}))
    renderDetail()
    const publish=await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'})
    await waitFor(()=>expect(publish).toBeEnabled())
    await userEvent.click(screen.getByRole('button',{name:'Upload PDF for General bulletin 繁體中文'}))
    await userEvent.upload(screen.getByLabelText('PDF file'),new File(['replacement'],'replacement.pdf',{type:'application/pdf'}))
    let resolveFresh!:(value:unknown)=>void
    cmsApi.onlineBulletins.getOnlineBulletinState.mockImplementation(()=>new Promise(resolve=>{resolveFresh=resolve}))
    await userEvent.click(screen.getByRole('button',{name:'Upload and publish automatically'}))
    await waitFor(()=>expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(1))
    expect(publish).toBeDisabled()
    await act(async()=>rejectAttach(new Error('response lost')))
    expect(await screen.findByRole('button',{name:'Retry original attachment with original settings'})).toBeVisible()
    expect(publish).toBeDisabled()
    await waitFor(()=>expect(resolveFresh).toBeTypeOf('function'))
    await act(async()=>resolveFresh({...fresh,automation:{autoPublish,update:{status:'failed'}}}))
    await waitFor(()=>expect(publish).toBeDisabled())
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it('guards an unconfirmed replacement upload instead of promising background completion',async()=>{
    writePendingUpload({accountId:'admin',issueId:'issue-1',assetId:'asset-original',version:2,input:{series:'general',locale:'zh-Hant',title:'Original',subtitle:'',fileName:'original.pdf',mimeType:'application/pdf',sizeBytes:12,checksumSha256:'c'.repeat(64),autoPublish:true,notifySubscribers:false}})
    const channels={pdf:false,traditional:false,simplified:false}
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747,publicationOutcome:{status:'preparing',availability:channels,current:channels}})
    cmsApi.completeBulletinUpload.mockImplementation(()=>new Promise(()=>{}))
    renderDetail()
    expect(await screen.findByText('Submitting your request. Please wait for confirmation.')).toBeVisible()
    expect(screen.queryByText('You can leave this page.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button',{name:'Back'}))
    expect(await screen.findByRole('alertdialog',{name:'Request not confirmed'})).toBeVisible()
  })

  it.each(['attached','fenced','deleted','unknown'])('restores the original attach packet after reload and retries exact CAS without another upload (%s)',async(outcome)=>{
    const packet:PendingBulletinUpload={accountId:'admin',issueId:'issue-1',assetId:'asset-original',version:2,input:{series:'general',locale:'zh-Hant',title:'Original settings',subtitle:'Original subtitle',fileName:'original.pdf',mimeType:'application/pdf',sizeBytes:12,checksumSha256:'c'.repeat(64),autoPublish:true,notifySubscribers:false}}
    writePendingUpload(packet)
    let current={...issue,issueNumber:1747}
    cmsApi.getBulletinAssetStatus.mockImplementation(async(_issueId,assetId)=>({id:assetId,uploadStatus:'completed',scanStatus:'clean',processingStatus:'not_required',retryable:false}))
    cmsApi.getBulletin.mockImplementation(async()=>structuredClone(current))
    cmsApi.onlineBulletins.getOnlineBulletinState.mockImplementation(async()=>({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:current.version,version:3,documentId:'online',local:null,publishedRevision:null,automation:{autoPublish:false,update:null}}))
    cmsApi.completeBulletinUpload.mockImplementation(async()=>{
      if(outcome==='unknown')throw new Error('reply lost again')
      current={...current,version:3,versions:outcome==='deleted'?[]:[{...current.versions[0]!,pdfAssetId:outcome==='attached'?'asset-original':'asset-newer'}]}
      throw new CmsApiError(412,'version_conflict','changed')
    })
    renderDetail()
    await screen.findByRole('heading',{name:'Issue 1747'})
    const publish=screen.queryByRole('button',{name:'Publish General bulletin 繁體中文'})
    await waitFor(()=>expect(cmsApi.completeBulletinUpload).toHaveBeenCalledWith('issue-1','asset-original',2,packet.input,expect.any(AbortSignal)))
    expect(cmsApi.createBulletinUpload).not.toHaveBeenCalled();expect(cmsApi.uploadFile).not.toHaveBeenCalled()
    if(outcome==='unknown'){
      expect(publish).toBeDisabled();expect(sessionStorage.length).toBe(1)
    }else{
      if(outcome==='deleted')await waitFor(()=>expect(screen.getByRole('button',{name:'Upload PDF for General bulletin 繁體中文'})).toBeEnabled())
      else await waitFor(()=>expect(publish).toBeEnabled())
      expect(sessionStorage.length).toBe(0)
    }
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(1)
  })

  it('fails closed for damaged original settings without disabling unrelated uploads or advanced review',async()=>{
    writePendingUpload({accountId:'admin',issueId:'issue-1',assetId:'asset-original',version:2,input:{series:'general',locale:'zh-Hant',title:'Original',subtitle:'',fileName:'original.pdf',mimeType:'application/pdf',sizeBytes:12,checksumSha256:'c'.repeat(64),autoPublish:true,notifySubscribers:false}})
    sessionStorage.setItem(sessionStorage.key(0)!,'{damaged')
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    const router=renderDetail()
    expect(await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'})).toBeDisabled()
    expect(screen.getByText(/original attachment settings could not be restored/)).toBeVisible()
    expect(screen.getByRole('button',{name:"Upload PDF for Children's bulletin English"})).toBeEnabled()
    await userEvent.click(screen.getAllByRole('button',{name:'Review online publication'})[0]!)
    expect(router.state.location.pathname).toBe('/content/bulletins/issue-1/online/general/zh-Hant')
    expect(cmsApi.completeBulletinUpload).not.toHaveBeenCalled()
  })

  it('requires explicit local reset and fresh issue plus online facts before unlocking damaged recovery settings',async()=>{
    writePendingUpload({accountId:'admin',issueId:'issue-1',assetId:'asset-original',version:2,input:{series:'general',locale:'zh-Hant',title:'Original',subtitle:'',fileName:'original.pdf',mimeType:'application/pdf',sizeBytes:12,checksumSha256:'c'.repeat(64),autoPublish:true,notifySubscribers:false}})
    sessionStorage.setItem(sessionStorage.key(0)!,'{damaged')
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    renderDetail()
    const publish=await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'})
    expect(publish).toBeDisabled()
    await userEvent.click(screen.getByRole('button',{name:'Clear unusable local recovery settings'}))
    const confirmation=screen.getByRole('alertdialog')
    expect(within(confirmation).getByText(/This does not cancel server work/)).toBeVisible()
    let resolveCurrent!:(value:unknown)=>void
    cmsApi.onlineBulletins.getOnlineBulletinState.mockImplementationOnce(()=>new Promise(resolve=>{resolveCurrent=resolve})).mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:1,documentId:'',local:null,publishedRevision:null,automation:{autoPublish:false,update:null}})
    await userEvent.click(within(confirmation).getByRole('button',{name:'Clear unusable local recovery settings'}))
    await waitFor(()=>expect(resolveCurrent).toBeTypeOf('function'))
    expect(publish).toBeDisabled()
    expect(sessionStorage.length).toBe(1) // Reset-in-progress survives a reload before the fresh-read boundary.
    await act(async()=>resolveCurrent({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:1,documentId:'',local:null,publishedRevision:null,automation:{autoPublish:false,update:null}}))
    await waitFor(()=>expect(publish).toBeEnabled())
    expect(cmsApi.completeBulletinUpload).not.toHaveBeenCalled()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it('retains the reset fence after leaving and returning before fresh status finishes',async()=>{
    writePendingUpload({accountId:'admin',issueId:'issue-1',assetId:'asset-original',version:2,input:{series:'general',locale:'zh-Hant',title:'Original',subtitle:'',fileName:'original.pdf',mimeType:'application/pdf',sizeBytes:12,checksumSha256:'c'.repeat(64),autoPublish:true,notifySubscribers:false}})
    sessionStorage.setItem(sessionStorage.key(0)!,'{damaged')
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    const router=renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Clear unusable local recovery settings'}))
    let resolveOld!:(value:unknown)=>void
    const fresh={issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:1,documentId:'',local:null,publishedRevision:null,automation:{autoPublish:false,update:null}}
    cmsApi.onlineBulletins.getOnlineBulletinState.mockImplementationOnce(()=>new Promise(resolve=>{resolveOld=resolve})).mockResolvedValue(fresh)
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Clear unusable local recovery settings'}))
    await waitFor(()=>expect(resolveOld).toBeTypeOf('function'))
    await act(()=>router.navigate('/other'))
    await act(()=>router.navigate('/content/bulletins/issue-1'))
    const publish=await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'})
    await act(async()=>resolveOld(fresh))
    expect(publish).toBeDisabled()
    expect(screen.getByText(/original attachment settings could not be restored/)).toBeVisible()
    expect(sessionStorage.length).toBe(1)
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it('does not send automatic attachment when original settings cannot be durably stored',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Upload PDF for General bulletin 繁體中文'}))
    await userEvent.upload(screen.getByLabelText('PDF file'),new File(['replacement'],'replacement.pdf',{type:'application/pdf'}))
    const storage=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('storage unavailable')})
    try{
      await userEvent.click(screen.getByRole('button',{name:'Upload and publish automatically'}))
      expect(await within(screen.getByRole('dialog')).findByText(/No attachment request was sent/)).toBeVisible()
      expect(cmsApi.completeBulletinUpload).not.toHaveBeenCalled()
    }finally{storage.mockRestore()}
  })

  it.each(['parsing','validating','ready','failed'])('blocks PDF publication and keyboard activation while automatic authority owns the source (%s)',async(status)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online',local:savedOnlineLocal(2),publishedRevision:null,layout:{status},automation:{autoPublish:true,update:{status:'ready'}},metadataSyncPending:false})
    renderDetail()
    const publish=await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'})
    expect(publish).toBeDisabled()
    await userEvent.click(publish)
    publish.focus();await userEvent.keyboard('{Enter} ')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
    expect(screen.queryByText(/authority|source_publication_changed/)).not.toBeInTheDocument()
  })

  it('waits for fresh authority on reload and closes an old publish dialog when automatic ownership arrives',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    let resolveStatus!:(value:unknown)=>void
    cmsApi.onlineBulletins.getOnlineBulletinState.mockImplementationOnce(()=>new Promise(resolve=>{resolveStatus=resolve}))
    renderDetail()
    const publish=await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'})
    expect(publish).toBeDisabled()
    const fresh={extraction:{status:'parsing'},issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online',local:null,publishedRevision:null,automation:{autoPublish:false,update:null}}
    await act(async()=>resolveStatus(fresh))
    await waitFor(()=>expect(publish).toBeEnabled())
    await userEvent.click(publish)
    expect(screen.getByRole('dialog')).toBeVisible()
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({...fresh,automation:{autoPublish:true,update:{status:'planning'}}})
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),{timeout:4000})
    expect(publish).toBeDisabled()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it.each(['scope','version'])('locks a prior false authority after rejecting a later %s snapshot',async(kind)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    const fresh={issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online',local:null,publishedRevision:null,extraction:{status:'parsing'},automation:{autoPublish:false,update:null}}
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValueOnce(fresh).mockResolvedValue(kind==='scope'?{...fresh,issueId:'other'}:{...fresh,version:2})
    renderDetail()
    const publish=await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'})
    await waitFor(()=>expect(publish).toBeEnabled())
    await waitFor(()=>expect(publish).toBeDisabled(),{timeout:4000})
    expect(publish).toBeDisabled()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it('retains the last confirmed channel status when refresh fails and offers a status-only retry',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValueOnce({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online',local:null,publishedRevision:null,extraction:{status:'parsing'},automation:{autoPublish:true,update:null}}).mockRejectedValue(new Error('offline'))
    renderDetail()
    await screen.findByText('Online update: Processing')
    expect(await screen.findByText('Could not refresh online status. The last confirmed status is shown; background work may continue.',{},{timeout:4000})).toBeVisible()
    expect(screen.getByText('Online update: Processing')).toBeVisible()
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:4,documentId:'online',local:savedOnlineLocal(2),publishedRevision:2,metadataSyncPending:false})
    await userEvent.click(screen.getByRole('button',{name:'Refresh status'}))
    await screen.findByText('Online reading: Published')
    expect(screen.queryByText(/Could not refresh online status/)).not.toBeInTheDocument()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it.each(['issue','account'])('never shows another %s snapshot after the new scope status request fails',async(change)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValueOnce({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online-a',local:savedOnlineLocal(2),publishedRevision:2,metadataSyncPending:false}).mockRejectedValue(new Error('unavailable'))
    const router=renderDetail()
    await screen.findByText('Online reading: Published')
    if(change==='issue'){
      cmsApi.getBulletin.mockResolvedValue({...issue,id:'issue-2',issueNumber:1748})
      await act(()=>router.navigate('/content/bulletins/issue-2'))
    }else{
      vi.mocked(useAuth).mockReturnValue({cmsApi,profile:{id:'different-account',permissions:['cms:bulletins:read','cms:bulletins:write','cms:bulletins:publish']}} as never)
      await act(()=>router.navigate('/content/bulletins/issue-1'))
    }
    expect(await screen.findByText('Could not load online status. Refresh to check background work.')).toBeVisible()
    expect(screen.queryByText('Online reading: Published')).not.toBeInTheDocument()
    expect(screen.queryByText(/last confirmed status is shown/)).not.toBeInTheDocument()
  })

  it.each(['early','pdf_only'])('offers a separate deliberate %s action with exact settings instead of ordinary radios',async(mode)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',pdfStatus:'draft',local:null,publishedRevision:null,capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:false},automation:{autoPublish:true,update:{status:'planning'}}})
    cmsApi.publishBulletin.mockResolvedValue({id:'workflow',status:'waiting_asset_scan'})
    renderDetail()
    expect(await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'})).toBeDisabled()
    await userEvent.click(await screen.findByRole('button',{name:mode==='early'?'Publish PDF early; keep automatic online plan':'Change publication plan'}))
    const dialog=screen.getByRole('dialog')
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument()
    expect(within(dialog).getByRole('heading')).toHaveTextContent(mode==='early'?'Publish PDF before online checks finish?':'Publish PDF only and stop pending online automation?')
    await userEvent.click(within(dialog).getByRole('button',{name:mode==='early'?'Publish PDF early':'Publish PDF only'}))
    await waitFor(()=>expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1',2,expect.objectContaining({series:'general',locale:'zh-Hant'}),mode==='pdf_only'?{notifySubscribers:false,onlinePublication:'pdf_only',onlineVersion:7}:{notifySubscribers:false,onlinePublication:'continue_automatic'}))
  })

  it('changes an active plan after PDF publication without republishing or requesting another notice',async()=>{
    const published={...issue,issueNumber:1747,status:'published',versions:[{...issue.versions[0],status:'published'}]}
    let current=published,automatic=true
    cmsApi.getBulletin.mockImplementation(async()=>structuredClone(current))
    cmsApi.onlineBulletins.getOnlineBulletinState.mockImplementation(async()=>({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:current.version,version:automatic?7:8,documentId:'online',pdfStatus:'published',local:null,publishedRevision:1,capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:false},automation:{autoPublish:automatic,update:{status:automatic?'planning':'ready'}}}))
    cmsApi.publishBulletin.mockImplementation(async()=>{current={...current,version:3};automatic=false;return {id:'existing-completed',status:'completed',aggregateVersion:1}})
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Change publication plan'}))
    const dialog=screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading')).toHaveTextContent('Keep the published PDF and stop pending online automation?')
    expect(within(dialog).getByText(/The PDF is not republished and no additional notification/)).toBeVisible()
    await userEvent.click(within(dialog).getByRole('button',{name:'Stop pending online automation'}))
    await waitFor(()=>expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1',2,expect.objectContaining({series:'general',locale:'zh-Hant'}),{notifySubscribers:false,onlinePublication:'pdf_only',onlineVersion:7}))
    expect(await screen.findByText('Pending online automatic publication was stopped. The published PDF remains available.')).toBeVisible()
    expect(cmsApi.getBulletin).toHaveBeenCalledWith('issue-1')
    await waitFor(()=>expect(screen.queryByRole('button',{name:'Change publication plan'})).not.toBeInTheDocument())
    expect(screen.getByRole('button',{name:'Unpublish General bulletin 繁體中文'})).toBeVisible()
    expect(cmsApi.publishBulletin).toHaveBeenCalledTimes(1)
  })

  it.each(['early','pdf_only'])('refuses a stale %s confirmation after online CAS advances',async(mode)=>{
    vi.useFakeTimers()
    try{
      cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
      const current={issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',pdfStatus:'draft',local:null,publishedRevision:null,extraction:{status:'parsing'},capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:false},automation:{autoPublish:true,update:{status:'planning'}}}
      cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValueOnce(current).mockResolvedValue({...current,version:8})
      renderDetail();await act(async()=>{})
      fireEvent.click(screen.getByRole('button',{name:mode==='early'?'Publish PDF early; keep automatic online plan':'Change publication plan'}))
      await act(()=>vi.advanceTimersByTimeAsync(2000))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:mode==='early'?'Publish PDF early':'Publish PDF only'}))
      expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
      expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Publication details changed')
    }finally{vi.useRealTimers()}
  })

  it('refreshes a rejected early request without falling back or silently retrying publication',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',pdfStatus:'draft',local:null,publishedRevision:null,capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:false},automation:{autoPublish:true,update:{status:'planning'}}})
    cmsApi.publishBulletin.mockRejectedValue(new CmsApiError(409,'automatic_pdf_workflow_unavailable','review current plan'))
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Publish PDF early; keep automatic online plan'}))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Publish PDF early'}))
    await within(screen.getByRole('dialog')).findByRole('alert')
    await waitFor(()=>expect(cmsApi.onlineBulletins.getOnlineBulletinState.mock.calls.length).toBeGreaterThanOrEqual(2))
    expect(cmsApi.publishBulletin).toHaveBeenCalledTimes(1)
    expect(cmsApi.publishBulletin.mock.calls[0]![3]).toEqual({notifySubscribers:false,onlinePublication:'continue_automatic'})
    expect(cmsApi.completeBulletinUpload).not.toHaveBeenCalled()
  })

  it.each([undefined,false])('fails closed for separate plan actions with capability %s',async(enabled)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',pdfStatus:'draft',local:null,publishedRevision:null,automation:{autoPublish:true,update:null},capabilities:enabled===undefined?undefined:{explicitOnlinePublication:enabled,qualifiedDraftRecovery:false}})
    renderDetail()
    expect(await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'})).toBeDisabled()
    expect(screen.queryByRole('button',{name:'Publish PDF early; keep automatic online plan'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Change publication plan'})).not.toBeInTheDocument()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it('rejects a first online response for another issue before enabling actions',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'other-issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'other',local:null,publishedRevision:null,capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:true}})
    renderDetail()
    await screen.findByText('Could not load online status. Refresh to check background work.')
    expect(screen.queryByText('Online reading: Not prepared')).not.toBeInTheDocument()
    expect(await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'})).toBeDisabled()
    expect(screen.queryByRole('button',{name:'Change publication plan'})).not.toBeInTheDocument()
  })
  it.each(['issue','account'])('rejects an old PDF dialog after %s changes with equal versions',async(change)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:0,documentId:'',local:null,publishedRevision:null,automation:{autoPublish:false,update:null},capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:false}})
    const router=renderDetail();await screen.findByText('Online reading: Not prepared')
    await userEvent.click(screen.getByRole('button',{name:'Publish General bulletin 繁體中文'}))
    if(change==='issue'){
      cmsApi.getBulletin.mockResolvedValue({...issue,id:'issue-2',issueNumber:1748})
      cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-2',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:0,documentId:'',local:null,publishedRevision:null,automation:{autoPublish:false,update:null},capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:false}})
      await act(()=>router.navigate('/content/bulletins/issue-2'))
    }else{
      vi.mocked(useAuth).mockReturnValue({cmsApi,profile:{id:'other-account',permissions:['cms:bulletins:read','cms:bulletins:write','cms:bulletins:publish']}} as never)
      await act(()=>router.navigate('/content/bulletins/issue-1'))
    }
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it('restores the server outcome after leaving without asking to restart work',async()=>{
    const channels={pdf:false,traditional:false,simplified:false}
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747,publicationOutcome:{commandToken:'a'.repeat(64),status:'preparing',availability:channels,current:channels}})
    const router=renderDetail()
    await screen.findByText('Preparing your bulletin. You can leave this page.')
    await act(()=>router.navigate('/other'))
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747,publicationOutcome:{commandToken:'a'.repeat(64),status:'needs_attention',reason:'source_invalid',nextAction:'replace_source',availability:channels,current:channels}})
    await act(()=>router.navigate('/content/bulletins/issue-1'))
    expect(await screen.findByRole('button',{name:'Replace PDF'})).toBeVisible()
    expect(screen.queryByText(/pages verified|attemptId|recognition/)).not.toBeInTheDocument()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })
  it('does not apply an older progress response or let it refresh PDF state',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    const current={issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',local:null,publishedRevision:null,pdfStatus:'draft',extraction:{status:'parsing'},automation:{autoPublish:true,update:null},production:{sourceIdentity:'source',jobId:'job',attemptId:'1',progressVersion:4,phase:'recognition',status:'running',totalPages:4,currentPage:3,verifiedPages:2,subphase:'verified',startedAt:'2026-11-13T12:00:00Z',lastProgressAt:'2026-11-13T12:02:00Z',heartbeatAt:'2026-11-13T12:02:00Z',observedAt:'2026-11-13T12:02:00Z',verifiedReuseCount:0}}
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValueOnce(current).mockResolvedValue({...current,canonicalVersion:9,production:{...current.production,progressVersion:3,verifiedPages:1,observedAt:'2026-11-13T12:01:00Z'}})
    renderDetail();await screen.findByText('Online update: Processing')
    await waitFor(()=>expect(cmsApi.onlineBulletins.getOnlineBulletinState.mock.calls.length).toBeGreaterThanOrEqual(2),{timeout:4000})
    expect(screen.getByText('Online update: Processing')).toBeVisible()
    expect(screen.queryByText('1 of 4 pages verified')).not.toBeInTheDocument()
    expect(cmsApi.getBulletin).toHaveBeenCalledTimes(1)
  })

  it('keeps polling accepted active work after rejecting a wrong-scope response',async()=>{
    vi.useFakeTimers()
    try{
      cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
      const current={issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',local:null,publishedRevision:null,extraction:{status:'parsing'},automation:{autoPublish:true,update:null}}
      let sourceReads=0
      cmsApi.onlineBulletins.getOnlineBulletinState.mockImplementation(edition=>edition.contentLocale==='zh-Hans'?Promise.reject({status:404}):Promise.resolve(++sourceReads===2?{...current,issueId:'wrong'}:current))
      renderDetail();await act(async()=>{})
      expect(screen.getByText('Online update: Processing')).toBeVisible()
      await act(()=>vi.advanceTimersByTimeAsync(2000))
      await act(()=>vi.advanceTimersByTimeAsync(5000))
      expect(cmsApi.onlineBulletins.getOnlineBulletinState.mock.calls.map(call=>call[0].contentLocale)).toEqual(['zh-Hant','zh-Hant','zh-Hant'])
      expect(screen.getByText('Online update: Processing')).toBeVisible()
      expect(cmsApi.getBulletin).toHaveBeenCalledTimes(1)
    }finally{vi.useRealTimers()}
  })

  it.each(['canonical','online'])('requires renewed withdrawal confirmation after captured %s changes',async(change)=>{
    vi.useFakeTimers()
    try{
      const published={...issue,issueNumber:1747,status:'published',versions:[{...issue.versions[0],status:'published'}]}
      cmsApi.getBulletin.mockResolvedValueOnce(published).mockResolvedValue({...published,version:3})
      const initial={issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',local:null,publishedRevision:1,pdfStatus:'published',extraction:{status:'parsing'},automation:{autoPublish:true,update:null}}
      cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValueOnce(initial).mockResolvedValue({...initial,canonicalVersion:change==='canonical'?3:2,version:8})
      renderDetail();await act(async()=>{})
      fireEvent.click(screen.getByRole('button',{name:'Unpublish General bulletin 繁體中文'}))
      if(change==='online')fireEvent.click(within(screen.getByRole('dialog')).getByRole('checkbox',{name:'Withdraw Traditional and Simplified online editions'}))
      await act(()=>vi.advanceTimersByTimeAsync(2000))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Unpublish'}))
      await act(async()=>{})
      expect(cmsApi.unpublishBulletin).not.toHaveBeenCalled()
      expect(screen.getByText('Publication details changed. Close this dialog, refresh status and review the current versions.')).toBeVisible()
    }finally{vi.useRealTimers()}
  })

  it('renders a full-width list with a manage link', async () => {
    render(<RouterProvider router={createMemoryRouter([{ path: '/content/bulletins', element: <Providers><CmsPage /></Providers> }], { initialEntries: ['/content/bulletins?status=draft&page_size=50'] })} />)

    const link = await screen.findByRole('link', { name: /view bulletin 2026-07-13/i })
    expect(link).toHaveAttribute('href', '/content/bulletins/issue-1')
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('table-icon-action', 'table-icon-action--danger')
    expect(cmsApi.listBulletins).toHaveBeenCalledWith(expect.objectContaining({ status: 'draft', pageSize: 50 }))
    expect(screen.queryByText('No PDF attached')).not.toBeInTheDocument()
  })

  it('does not treat a draft document as proof of publication when deleting',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1739})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online-1',publishedRevision:1,local:savedOnlineLocal(2),metadataSyncPending:true})
    renderDetail()
    expect((await screen.findByRole('button',{name:'Online reading'})).className).toBe(screen.getByRole('button',{name:'Upload PDF for General bulletin 繁體中文'}).className)
    await waitFor(()=>expect(screen.getByRole('button',{name:'Remove'})).toBeEnabled())
    expect(screen.getByRole('textbox',{name:'Issue number'})).toBeEnabled()
    expect(screen.getByRole('button',{name:'Delete'})).toBeEnabled()
  })

  it.each([1738,1739,undefined])('only offers online reading from issue 1739: %s',async(number)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:number})
    renderDetail()
    const row=await editionRow('General bulletin','繁體中文')
    if(number===1739)expect(within(row).getByRole('button',{name:'Online reading'})).toBeInTheDocument()
    else expect(within(row).queryByRole('button',{name:'Online reading'})).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Upload PDF for General bulletin 繁體中文'})).toBeEnabled()
  })

  it('shows the investigate action immediately left of create only with investigate access', async () => {
    vi.mocked(useAuth).mockReturnValue({cmsApi, profile: {permissions: ['cms:bulletins:read', 'cms:bulletins:write', 'cms:bulletins:investigate']}} as never)
    render(<RouterProvider router={createMemoryRouter([{ path: '/content/bulletins', element: <Providers><CmsPage /></Providers> }], { initialEntries: ['/content/bulletins'] })} />)

    await screen.findByRole('link', {name: /view bulletin/i})
    const actions = screen.getByRole('button', {name: 'Investigate'}).parentElement!
    expect(within(actions).getAllByRole('button').map((button) => button.textContent)).toEqual(['Classification learning', 'Investigate', 'Create'])
    expect(screen.getByRole('button', {name: 'Investigate'}).querySelector('svg')).not.toBeNull()
  })

  it('removes investigation controls from the bulletin detail page', async () => {
    vi.mocked(useAuth).mockReturnValue({cmsApi, profile: {permissions: ['cms:bulletins:read', 'cms:bulletins:write', 'cms:bulletins:investigate']}} as never)
    renderDetail()

    await screen.findByRole('heading', {name: 'Issue 1732'})
    expect(screen.queryByRole('heading', {name: /Document issuance investigation/})).not.toBeInTheDocument()
    expect(cmsApi.listBulletinWatermarkInvestigations).not.toHaveBeenCalled()
  })

  it('does not offer whole-issue deletion for legacy bulletin data from the list', async () => {
    const legacyVersion = { ...issue.versions[0], id: 'version-ja', locale: 'ja', title: 'Legacy Japanese' }
    cmsApi.listBulletins.mockResolvedValue({ data: [{ ...issue, versions: [...issue.versions, legacyVersion] }], meta: { page: 1, pageSize: 20, total: 1 } })

    render(<RouterProvider router={createMemoryRouter([{ path: '/content/bulletins', element: <Providers><CmsPage /></Providers> }], { initialEntries: ['/content/bulletins'] })} />)

    expect(await screen.findByRole('link', { name: /view bulletin 2026-07-13/i })).toBeInTheDocument()
    expect(screen.getByText('Legacy edition data')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })

  it('loads one issue and exposes exactly five grouped weekly-paper editions in canonical order', async () => {
    renderDetail()

    expect(await screen.findByRole('heading', { name: 'Issue 1732' })).toBeInTheDocument()
    expect(cmsApi.getBulletin).toHaveBeenCalledWith('issue-1', expect.any(AbortSignal))
    expect(screen.getAllByRole('button', { name: /^Upload PDF for|^Replace .* PDF/ }).map((button) => button.getAttribute('aria-label'))).toEqual([
      'Upload PDF for General bulletin 繁體中文',
      'Upload PDF for General bulletin 简体中文',
      'Upload PDF for General bulletin English',
      "Upload PDF for Children's bulletin 繁體中文",
      "Upload PDF for Children's bulletin English",
    ])
    expect(screen.queryByText('日本語')).not.toBeInTheDocument()
    expect(screen.queryByText('한국어')).not.toBeInTheDocument()
    expect(screen.getByText('weekly.pdf')).toBeInTheDocument()
    expect(await screen.findByText('Security scan complete')).toHaveClass('hhc-status-badge--success')
    expect(cmsApi.getBulletinAssetStatus).toHaveBeenCalledWith('issue-1', 'asset-1', expect.any(AbortSignal))
    expect(screen.getAllByText('Not uploaded')).toHaveLength(4)

    const localeRow = await editionRow('General bulletin', '繁體中文')
    expect(localeRow).not.toBeNull()
    expect(within(localeRow as HTMLElement).getByText('Draft')).toBeInTheDocument()
    expect(within(localeRow as HTMLElement).getByText('weekly.pdf').closest('.cms-file-meta')).not.toBeNull()
    expect(localeRow?.querySelector('.cms-locale-main')).not.toBeNull()
  })

  it('warns about unexpected legacy editions without exposing or mutating them', async () => {
    const legacyVersion = { ...issue.versions[0], id: 'version-ja', locale: 'ja', title: 'Legacy Japanese', pdfAssetId: 'asset-ja', pdfFileName: 'legacy-ja.pdf' }
    const legacyIssue = { ...issue, versions: [...issue.versions, legacyVersion] } as unknown as BulletinIssue
    cmsApi.getBulletin.mockResolvedValue(legacyIssue)
    cmsApi.updateBulletin.mockResolvedValue({ ...legacyIssue, issueNumber: 1800, version: 3 })
    renderDetail()

    expect(await screen.findByRole('alert')).toHaveTextContent('This issue contains unsupported legacy PDF editions. They are read-only here; use the data inventory remediation process.')
    expect(screen.queryByText('日本語')).not.toBeInTheDocument()
    expect(screen.queryByDisplayValue('Legacy Japanese')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    await userEvent.clear(screen.getByRole('textbox', { name: 'Issue number' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '1800')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateBulletin).toHaveBeenCalledWith('issue-1', 2, 1800, '2026-07-13'))
    expect(cmsApi.updateBulletinVersion).not.toHaveBeenCalled()
    expect(cmsApi.deleteBulletinVersion).not.toHaveBeenCalled()
    expect(cmsApi.createBulletinUpload).not.toHaveBeenCalled()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it('has no weekly AI controls and deterministically prefills blank Simplified Chinese metadata', async () => {
    renderDetail()

    await screen.findByRole('heading', { name: 'Issue 1732' })
    expect(screen.queryByRole('button', { name: /Generate|Retry .* preview|Replace .* preview/ })).not.toBeInTheDocument()
    expect(cmsApi.previewBulletinTranslation).not.toHaveBeenCalled()
    const simplifiedRow = screen.getByText('简体中文').closest('.cms-locale-row') as HTMLElement
    await userEvent.click(within(simplifiedRow).getByRole('button', { name: 'Upload PDF for General bulletin 简体中文' }))
    const uploadDialog = screen.getByRole('dialog')
    expect(within(uploadDialog).getByLabelText('Title')).toHaveValue('2026-07-13 周报')
    expect(within(uploadDialog).getByLabelText('Subtitle')).toHaveValue('')
  })

  it('fills blank Simplified Chinese metadata while saving another bulletin edit', async () => {
    const simplified = { ...issue.versions[0], id: 'version-zh-Hans', locale: 'zh-Hans' as const, title: '', subtitle: '' }
    const bilingualIssue = { ...issue, versions: [...issue.versions, simplified] }
    cmsApi.getBulletin.mockResolvedValue(bilingualIssue)
    cmsApi.updateBulletin.mockResolvedValue({ ...bilingualIssue, issueNumber: 1800, version: 3 })
    cmsApi.updateBulletinVersion.mockResolvedValue({ ...bilingualIssue, issueNumber: 1800, version: 4 })
    renderDetail()

    await userEvent.clear(await screen.findByRole('textbox', { name: 'Issue number' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '1800')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateBulletinVersion).toHaveBeenCalledWith('issue-1', expect.objectContaining({series: 'general', locale: 'zh-Hans'}), 3, '2026-07-13 周报', ''))
    expect(cmsApi.previewBulletinTranslation).not.toHaveBeenCalled()
  })

  it('disables bulletin revision restore while local metadata is dirty', async () => {
    cmsApi.listBulletinRevisions.mockResolvedValue([{ version: 2, snapshot: issue, createdAt: issue.updatedAt, createdBy: issue.updatedBy }])
    renderDetail()

    await userEvent.clear(await screen.findByRole('textbox', { name: 'Issue number' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '1800')
    await userEvent.click(screen.getByRole('button', { name: 'Revisions' }))
    const restore = await screen.findByRole('button', { name: 'Restore' })
    expect(restore).toBeDisabled()
    fireEvent.click(restore)
    expect(cmsApi.restoreBulletinRevision).not.toHaveBeenCalled()
  })

  it('keeps legacy revision snapshots read-only when the current issue has only supported editions', async () => {
    const legacyVersion = { ...issue.versions[0], id: 'version-ko', locale: 'ko', title: 'Legacy Korean' }
    cmsApi.listBulletinRevisions.mockResolvedValue([{
      version: 1,
      snapshot: { ...issue, version: 1, versions: [...issue.versions, legacyVersion] },
      createdAt: issue.updatedAt,
      createdBy: issue.updatedBy,
    }])
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Revisions' }))
    const legacyWarning = await screen.findByText('Legacy edition data')
    const revisionRow = legacyWarning.closest('.revision-row') as HTMLElement
    const restore = within(revisionRow).getByRole('button', { name: 'Restore' })

    expect(restore).toBeDisabled()
    fireEvent.click(restore)
    expect(cmsApi.restoreBulletinRevision).not.toHaveBeenCalled()
  })

  it('retries a failed save while preserving dirty bulletin metadata', async () => {
    cmsApi.updateBulletin.mockRejectedValue(new Error('save failed'))
    renderDetail()

    await userEvent.clear(await screen.findByRole('textbox', { name: 'Issue number' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '1800')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(cmsApi.updateBulletin).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('alertdialog', { name: 'Discard unsaved changes?' })).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Issue number' })).toHaveValue('1800')
  })

  it('hides every bulletin translation control from read-only staff', async () => {
    cmsApi.getBulletin.mockResolvedValue({ ...issue, versions: [...issue.versions, { ...issue.versions[0], id: 'version-en', locale: 'en', title: 'English' }] })
    vi.mocked(useAuth).mockReturnValue({ cmsApi, profile: { permissions: ['cms:bulletins:read'] } } as never)
    renderDetail()

    await screen.findByRole('heading', { name: 'Issue 1732' })
    expect(screen.queryByRole('button', { name: 'Generate all missing translations' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Replace English preview' })).not.toBeInTheDocument()
    expect(cmsApi.previewBulletinTranslation).not.toHaveBeenCalled()
  })

  it.each(['published', 'publishing', 'unpublishing', 'unpublish_failed'] as const)('renders %s bulletin metadata as read-only values', async (status) => {
    cmsApi.getBulletin.mockResolvedValue({
      ...issue,
      status,
      versions: [{ ...issue.versions[0], status }],
    })
    renderDetail()

    const summary = await screen.findByText('1732')
    expect(summary.closest('.bulletin-basic-summary')).not.toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Issue number' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Issue date' })).not.toBeInTheDocument()
    expect(screen.getByText(/first finish unpublishing all PDF editions/)).toBeVisible()
    expect(screen.getByText(/Leave "Unpublish online" unchecked/)).toBeVisible()
  })

  it('offers retry only for a retryable failed scan', async () => {
    cmsApi.getBulletin.mockResolvedValue({
      ...issue,
      versions: [{ ...issue.versions[0], workflowStatus: 'failed', workflowError: 'asset scan status failed' }],
    })
    cmsApi.getBulletinAssetStatus.mockResolvedValue({ id: 'asset-1', uploadStatus: 'completed', scanStatus: 'failed', processingStatus: 'not_required', retryable: true })
    cmsApi.retryBulletinAssetScan.mockResolvedValue({ id: 'asset-1', uploadStatus: 'completed', scanStatus: 'pending', processingStatus: 'not_required', retryable: false })
    renderDetail()

    expect(await screen.findByText('Security scan failed')).toBeInTheDocument()
    expect(screen.queryByText('asset scan status failed')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(cmsApi.retryBulletinAssetScan).toHaveBeenCalledWith('issue-1', 'asset-1')
    await waitFor(() => expect(cmsApi.getBulletinAssetStatus).toHaveBeenCalledTimes(2))
  })

  it('replaces an existing PDF without leaving the upload dialog open', async () => {
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for General bulletin 繁體中文' }))
    const file = new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' })
    await userEvent.upload(screen.getByLabelText('PDF file'), file)
    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))

    await waitFor(() => expect(cmsApi.completeBulletinUpload).toHaveBeenCalled())
    expect(cmsApi.createBulletinUpload).toHaveBeenCalledWith('issue-1', expect.objectContaining({ locale: 'zh-Hant', fileName: 'replacement.pdf' }), expect.any(String), expect.any(AbortSignal))
    expect(cmsApi.uploadFile).toHaveBeenCalledWith(expect.any(Object), file, expect.any(AbortSignal))
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledWith('issue-1', 'asset-2', 2, expect.objectContaining({ fileName: 'replacement.pdf' }), expect.any(AbortSignal))
    expect(screen.queryByRole('heading', { name: 'Upload weekly bulletin' })).not.toBeInTheDocument()
    expect(await screen.findByText('replacement.pdf')).toBeInTheDocument()
  })

  it.each([409, 412])('retries only the attach step after an optimistic version conflict (%s)', async (status) => {
    cmsApi.completeBulletinUpload
      .mockRejectedValueOnce(new CmsApiError(status, status === 412 ? 'version_conflict' : 'conflict', 'The resource changed. Reload and try again.'))
      .mockResolvedValueOnce({ ...issue, version: 4, versions: [{ ...issue.versions[0], pdfAssetId: 'asset-2', pdfFileName: 'replacement.pdf', version: 2 }] })
    cmsApi.getBulletin.mockResolvedValueOnce(issue).mockResolvedValueOnce({ ...issue, version: 3 })
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for General bulletin 繁體中文' }))
    await userEvent.upload(screen.getByLabelText('PDF file'), new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' }))
    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))

    await waitFor(() => expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(2))
    expect(cmsApi.uploadFile).toHaveBeenCalledTimes(1)
    expect(cmsApi.completeBulletinUpload.mock.calls[1][2]).toBe(3)
  })

  it('attaches the Simplified PDF after another language changes without uploading the file again', async () => {
    const latest = { ...issue, version: 3, versions: [{ ...issue.versions[0], version: 2, title: 'Updated Traditional title' }] }
    cmsApi.getBulletin.mockResolvedValueOnce(issue).mockResolvedValueOnce(latest)
    cmsApi.completeBulletinUpload
      .mockRejectedValueOnce(new CmsApiError(412, 'version_conflict', 'The resource changed. Reload and try again.'))
      .mockResolvedValueOnce({ ...latest, version: 4, versions: [...latest.versions, { ...issue.versions[0], id: 'version-hans', locale: 'zh-Hans', pdfAssetId: 'asset-2', pdfFileName: 'simplified.pdf' }] })
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for General bulletin 简体中文' }))
    await userEvent.upload(screen.getByLabelText('PDF file'), new File(['simplified'], 'simplified.pdf', { type: 'application/pdf' }))
    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Upload weekly bulletin' })).not.toBeInTheDocument())
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(2)
    expect(cmsApi.completeBulletinUpload.mock.calls[1].slice(0, 3)).toEqual(['issue-1', 'asset-2', 3])
    expect(cmsApi.completeBulletinUpload.mock.calls[1][3]).toEqual(expect.objectContaining({ series: 'general', locale: 'zh-Hans' }))
    expect(cmsApi.createBulletinUpload).toHaveBeenCalledTimes(1)
    expect(cmsApi.uploadFile).toHaveBeenCalledTimes(1)
    expect(screen.getByText('simplified.pdf')).toBeInTheDocument()
  })

  it('preserves the uploaded file when a second version conflict interrupts the automatic retry', async () => {
    cmsApi.getBulletin.mockResolvedValueOnce(issue).mockResolvedValueOnce({ ...issue, version: 3 }).mockResolvedValueOnce({ ...issue, version: 4 })
    cmsApi.completeBulletinUpload
      .mockRejectedValueOnce(new CmsApiError(412, 'version_conflict', 'The resource changed. Reload and try again.'))
      .mockRejectedValueOnce(new CmsApiError(412, 'version_conflict', 'The resource changed. Reload and try again.'))
      .mockRejectedValueOnce(new CmsApiError(412, 'version_conflict', 'The resource changed. Reload and try again.'))
      .mockResolvedValueOnce({ ...issue, version: 5, versions: [{ ...issue.versions[0], pdfAssetId: 'asset-2', pdfFileName: 'replacement.pdf', version: 2 }] })
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for General bulletin 繁體中文' }))
    await userEvent.upload(screen.getByLabelText('PDF file'), new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' }))
    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('The upload could not be completed. Your selection is preserved so you can retry.')
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(2)

    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Upload weekly bulletin' })).not.toBeInTheDocument())
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(4)
    expect(cmsApi.completeBulletinUpload.mock.calls[3].slice(0, 3)).toEqual(['issue-1', 'asset-2', 4])
    expect(cmsApi.createBulletinUpload).toHaveBeenCalledTimes(1)
    expect(cmsApi.uploadFile).toHaveBeenCalledTimes(1)
  })

  it('does not treat an asset service failure as a version conflict', async () => {
    cmsApi.completeBulletinUpload.mockRejectedValueOnce(new CmsApiError(503, 'asset_service_unavailable', 'Asset uploads are unavailable.'))
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for General bulletin 繁體中文' }))
    await userEvent.upload(screen.getByLabelText('PDF file'), new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' }))
    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('The upload could not be completed. Your selection is preserved so you can retry.')
    expect(cmsApi.getBulletin).toHaveBeenCalledTimes(1)
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Replace latest PDF' })).not.toBeInTheDocument()
  })

  it('requires confirmation before replacing a concurrently changed edition and reuses the uploaded asset', async () => {
    cmsApi.completeBulletinUpload.mockRejectedValueOnce(new CmsApiError(412, 'version_conflict', 'The resource changed. Reload and try again.'))
    cmsApi.getBulletin.mockResolvedValueOnce(issue).mockResolvedValueOnce({ ...issue, version: 3, versions: [{ ...issue.versions[0], version: 2, pdfAssetId: 'other-asset', pdfFileName: 'other-admin.pdf' }] })
    renderDetail()
    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for General bulletin 繁體中文' }))
    await userEvent.upload(screen.getByLabelText('PDF file'), new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' }))
    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))

    expect(await screen.findByText('other-admin.pdf')).toBeInTheDocument()
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Replace latest PDF' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Upload weekly bulletin' })).not.toBeInTheDocument())
    expect(cmsApi.createBulletinUpload).toHaveBeenCalledTimes(1)
    expect(cmsApi.uploadFile).toHaveBeenCalledTimes(1)
    expect(cmsApi.completeBulletinUpload.mock.calls[1].slice(0, 3)).toEqual(['issue-1', 'asset-2', 3])
  })

  it('requires a fresh confirmation when the edition changes again after confirmation', async () => {
    cmsApi.completeBulletinUpload.mockRejectedValueOnce(new CmsApiError(412, 'version_conflict', 'The resource changed. Reload and try again.')).mockRejectedValueOnce(new CmsApiError(412, 'version_conflict', 'The resource changed. Reload and try again.'))
    cmsApi.getBulletin.mockResolvedValueOnce(issue)
      .mockResolvedValueOnce({ ...issue, version: 3, versions: [{ ...issue.versions[0], version: 2, pdfFileName: 'second.pdf' }] })
      .mockResolvedValueOnce({ ...issue, version: 4, versions: [{ ...issue.versions[0], version: 3, pdfFileName: 'third.pdf' }] })
    renderDetail()
    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for General bulletin 繁體中文' }))
    await userEvent.upload(screen.getByLabelText('PDF file'), new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' }))
    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))
    expect(await screen.findByText('second.pdf')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Replace latest PDF' }))
    expect(await screen.findByText('third.pdf')).toBeInTheDocument()
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(2)
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Upload weekly bulletin' })).not.toBeInTheDocument())
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(2)
    expect(cmsApi.uploadFile).toHaveBeenCalledTimes(1)
  })

  it.each(['account','unmount'])('never retries an upload conflict under a different %s scope',async(change)=>{
    let rejectAttach!:(error:Error)=>void
    cmsApi.completeBulletinUpload.mockImplementationOnce(()=>new Promise((_,reject)=>{rejectAttach=reject}))
    const router=renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Upload PDF for General bulletin 繁體中文'}))
    await userEvent.upload(screen.getByLabelText('PDF file'),new File(['replacement'],'replacement.pdf',{type:'application/pdf'}))
    await userEvent.click(screen.getByRole('button',{name:'Upload and attach'}))
    await waitFor(()=>expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(1))
    if(change==='account'){
      const auth=vi.mocked(useAuth).mock.results.at(-1)!.value
      vi.mocked(useAuth).mockReturnValue({...auth,profile:{...auth.profile,id:'other-actor'}})
      await act(()=>router.navigate('/content/bulletins/issue-1?account=other'))
    }else await act(()=>router.navigate('/other'))
    const reads=cmsApi.getBulletin.mock.calls.length
    await act(async()=>rejectAttach(new CmsApiError(412,'version_conflict','changed')))
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(1)
    expect(cmsApi.getBulletin).toHaveBeenCalledTimes(reads)
  })

  it('does not attach automatically when publication status changed during upload', async () => {
    cmsApi.completeBulletinUpload.mockRejectedValueOnce(new CmsApiError(412, 'version_conflict', 'The resource changed. Reload and try again.'))
    cmsApi.getBulletin.mockResolvedValueOnce(issue).mockResolvedValueOnce({ ...issue, version: 3, status: 'published' })
    renderDetail()
    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for General bulletin 繁體中文' }))
    await userEvent.upload(screen.getByLabelText('PDF file'), new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' }))
    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))
    expect(await screen.findByRole('button', { name: 'Replace latest PDF' })).toBeInTheDocument()
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(1)
  })

  it('deletes the loaded issue with explicit confirmation', async () => {
    cmsApi.deleteBulletin.mockResolvedValue(undefined)
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(cmsApi.deleteBulletin).toHaveBeenCalledWith('issue-1', 2))
  })

  it('keeps member mode controls out of the editor', async () => {
    cmsApi.getAdminBulletinAccess.mockResolvedValue({ membershipEnabled: true, requestedEnabled: false, effectiveEnabled: false, status: 'disabled', version: 2 })
    renderDetail()
    await screen.findByRole('button', { name: 'Publish General bulletin 繁體中文' })
    expect(screen.queryByText('Member mode is active. Only verified members can view, download, and receive notifications.')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Weekly bulletins' })).not.toBeInTheDocument()
  })

  it('requests subscriber notification only when selected', async () => {
    cmsApi.publishBulletin.mockResolvedValue(issue)
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Publish General bulletin 繁體中文' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('checkbox',{name:'Notify subscribers'}))
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))

    await waitFor(() => expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1', 2, expect.objectContaining({series: 'general', locale: 'zh-Hant'}), { notifySubscribers: true }))
    expect(await screen.findByText('Publication started.')).toBeInTheDocument()
  })

  it('does not read or apply a late publication result after leaving the page',async()=>{
    let resolvePublish!:(value:unknown)=>void
    cmsApi.publishBulletin.mockImplementation(()=>new Promise(resolve=>{resolvePublish=resolve}))
    const router=renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'}))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Publish'}))
    await waitFor(()=>expect(cmsApi.publishBulletin).toHaveBeenCalledTimes(1))
    const reads=cmsApi.getBulletin.mock.calls.length
    await act(()=>router.navigate('/other'))
    await act(async()=>resolvePublish(issue))
    expect(cmsApi.getBulletin).toHaveBeenCalledTimes(reads)
    expect(screen.getByRole('heading',{name:'Other page'})).toBeVisible()
  })

  it('guards the bulletin publish handler if metadata becomes dirty after the modal opens', async () => {
    renderDetail()

    const row = await editionRow('General bulletin', '繁體中文')
    await userEvent.click(within(row).getByRole('button', { name: 'Publish General bulletin 繁體中文' }))
    fireEvent.change(row.querySelector('input')!, { target: { value: 'Dirty after opening' } })
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }))

    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it('explains why published edition metadata is read-only and keeps unpublish available', async () => {
    cmsApi.getBulletin.mockResolvedValue({ ...issue, status: 'published', versions: [{ ...issue.versions[0], status: 'published' }] })
    renderDetail()

    const row = await editionRow('General bulletin', '繁體中文')
    expect(within(row).getAllByRole('textbox')[0]).toHaveAttribute('readonly')
    expect(within(row).getAllByRole('textbox')[1]).toHaveAttribute('readonly')
    await userEvent.type(within(row).getAllByRole('textbox')[0], ' dirty')
    expect(within(row).getByText(/Unpublish this edition before changing its title or subtitle/)).toBeVisible()
    expect(within(row).getByRole('button', { name: 'Unpublish General bulletin 繁體中文' })).toBeEnabled()
    expect(cmsApi.updateBulletinVersion).not.toHaveBeenCalled()
  })

  it('defaults the automatic product withdrawal to both online languages',async()=>{
    const channels={pdf:true,traditional:true,simplified:true}
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747,status:'published',publicationOutcome:{status:'published',availability:channels,current:channels},versions:[{...issue.versions[0],status:'published'}]})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',publishedRevision:1,local:savedOnlineLocal(1)})
    cmsApi.unpublishBulletin.mockResolvedValue(undefined)
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Unpublish General bulletin 繁體中文'}))
    const dialog=screen.getByRole('dialog')
    expect(await within(dialog).findByRole('checkbox',{name:'Withdraw Traditional and Simplified online editions'})).toBeChecked()
    await userEvent.click(within(dialog).getByRole('button',{name:'Unpublish'}))
    await waitFor(()=>expect(cmsApi.unpublishBulletin).toHaveBeenCalledWith('issue-1',2,{series:'general',locale:'zh-Hant'},{unpublishOnline:true,onlineVersion:7}))
  })

  it.each([false,true])('only unpublishes Online when explicitly selected: %s',async(paired)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,status:'published',versions:[{...issue.versions[0],status:'published'}]})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',publishedRevision:1,local:savedOnlineLocal(1)})
    cmsApi.unpublishBulletin.mockResolvedValue(undefined)
    renderDetail()
    const row=await editionRow('General bulletin','繁體中文')
    await userEvent.click(within(row).getByRole('button',{name:'Unpublish General bulletin 繁體中文'}))
    const dialog=screen.getByRole('dialog'),checkbox=await within(dialog).findByRole('checkbox',{name:'Withdraw Traditional and Simplified online editions'})
    expect(checkbox).not.toBeChecked()
    if(paired)await userEvent.click(checkbox)
    await userEvent.click(within(dialog).getByRole('button',{name:'Unpublish'}))
    await waitFor(()=>expect(cmsApi.unpublishBulletin).toHaveBeenCalledWith('issue-1',2,{series:'general',locale:'zh-Hant'},...(paired?[{unpublishOnline:true,onlineVersion:7}]:[])))
  })



})

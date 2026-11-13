import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import type { ReactNode } from 'react'
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../auth/auth-context'
import { CmsApiError, type BulletinIssue } from '../lib/cms-api'
import { LocaleProvider } from '../preferences/locale-context'
import { BulletinDetailPage } from './BulletinDetailPage'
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

describe('weekly bulletin routes', () => {
  beforeEach(() => {
    for (const method of Object.values(cmsApi)) if(typeof method==='function')method.mockReset()
    cmsApi.onlineBulletins.getOnlineBulletinState.mockReset().mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:0,documentId:'',publishedRevision:null,local:null})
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
      profile: { permissions: ['cms:bulletins:read', 'cms:bulletins:write', 'cms:bulletins:publish'] },
    } as never)
  })

  it.each([true,false])('captures automatic publication or explicit draft on an eligible upload (%s)', async automatic => {
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1746})
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Upload PDF for General bulletin 繁體中文'}))
    const choice=screen.getByRole('checkbox',{name:'Publish automatically after conversion'})
    expect(choice).toBeChecked()
    if(!automatic)await userEvent.click(choice)
    await userEvent.upload(screen.getByLabelText('PDF file'),new File(['replacement'],'replacement.pdf',{type:'application/pdf'}))
    await userEvent.click(screen.getByRole('button',{name:automatic?'Upload and publish automatically':'Upload and attach'}))
    await waitFor(()=>expect(cmsApi.completeBulletinUpload).toHaveBeenCalledWith('issue-1','asset-2',2,expect.objectContaining({autoPublish:automatic,notifySubscribers:false}),expect.any(AbortSignal)))
  })

  it('keeps write-only uploads as drafts without a publication choice',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1746})
    vi.mocked(useAuth).mockReturnValue({cmsApi,profile:{permissions:['cms:bulletins:read','cms:bulletins:write']}} as never)
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Upload PDF for General bulletin 繁體中文'}))
    expect(screen.queryByRole('checkbox',{name:'Publish automatically after conversion'})).not.toBeInTheDocument()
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
      return {issueId:'issue-1',series:'general',contentLocale:'zh-Hant',version:phase==='planning'?2:3,canonicalVersion:current.version,documentId:'online',pdfStatus:current.versions[0]!.status,publishedRevision:phase==='published'?1:null,local:{revision:1},automation:{autoPublish:true,update:{status:phase==='planning'?'planning':'ready'}},metadataSyncPending:false}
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
    ['ready', null, 'ready', 'Online reading: Layout ready; not published'],
    ['published', 2, 'ready', 'Online reading: Published'],
    ['failed', null, 'failed', 'Online reading: Checks need attention'],
  ])('shows independent PDF and online outcomes with automation disabled (%s)', async (_name,publishedRevision,layoutStatus,label) => {
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747,status:'published',versions:[{...issue.versions[0],status:'published'}]})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online',local:{revision:2},publishedRevision,layout:{status:layoutStatus},automation:{autoPublish:false,update:null},metadataSyncPending:false})
    const router=renderDetail()
    const row=await editionRow('General bulletin','繁體中文')
    expect(await within(row).findByText(label)).toBeVisible()
    expect(within(row).getByText('PDF')).toBeVisible()
    expect(within(row).getByText('Published',{exact:true})).toBeVisible()
    expect(screen.queryByText(/cancelled/i)).not.toBeInTheDocument()
    if(layoutStatus==='ready'&&publishedRevision===null){
      expect(within(row).getByText('Automatic online publication is not enabled. Review the saved draft to publish it.')).toBeVisible()
      await userEvent.click(within(row).getByRole('button',{name:'Review online publication'}))
      expect(router.state.location.pathname).toBe('/content/bulletins/issue-1/online/general/zh-Hant')
      expect(cmsApi.completeBulletinUpload).not.toHaveBeenCalled()
      expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
    }
  })

  it('explains that publishing the PDF preserves existing automatic online publication',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online',local:{revision:2},publishedRevision:null,layout:{status:'validating'},automation:{autoPublish:true,update:{status:'ready'}},metadataSyncPending:false})
    renderDetail()
    await screen.findByText('Online reading: Processing')
    await userEvent.click(await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'}))
    expect(within(screen.getByRole('dialog')).getByText('Publish the PDF now. The existing automatic online publication will continue after its content and layout checks pass.')).toBeVisible()
  })

  it('retains the last confirmed channel status when refresh fails and offers a status-only retry',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValueOnce({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online',local:null,publishedRevision:null,extraction:{status:'parsing'},automation:{autoPublish:true,update:null}}).mockRejectedValue(new Error('offline'))
    renderDetail()
    await screen.findByText('Online reading: Processing')
    expect(await screen.findByText('Could not refresh online status. The last confirmed status is shown; background work may continue.',{},{timeout:4000})).toBeVisible()
    expect(screen.getByText('Online reading: Processing')).toBeVisible()
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:4,documentId:'online',local:{revision:2},publishedRevision:2,metadataSyncPending:false})
    await userEvent.click(screen.getByRole('button',{name:'Refresh status'}))
    await screen.findByText('Online reading: Published')
    expect(screen.queryByText(/Could not refresh online status/)).not.toBeInTheDocument()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it.each(['issue','account'])('never shows another %s snapshot after the new scope status request fails',async(change)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValueOnce({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online-a',local:{revision:2},publishedRevision:2,metadataSyncPending:false}).mockRejectedValue(new Error('unavailable'))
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

  it.each(['continue_automatic','pdf_only'])('uses capability-gated explicit PDF intent %s with captured versions',async(choice)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',local:null,publishedRevision:null,capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:false},automation:{autoPublish:true,update:null}})
    cmsApi.publishBulletin.mockResolvedValue({id:'workflow',status:'waiting_asset_scan'})
    renderDetail()
    await screen.findByText('Online reading: Not prepared')
    await userEvent.click(await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'}))
    const dialog=screen.getByRole('dialog')
    expect(within(dialog).getByRole('radio',{name:'Continue existing automatic online publication'})).toBeChecked()
    await userEvent.click(within(dialog).getByRole('radio',{name:choice==='pdf_only'?'Publish PDF only; stop pending automatic online publication':'Continue existing automatic online publication'}))
    await userEvent.click(within(dialog).getByRole('button',{name:'Publish'}))
    await waitFor(()=>expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1',2,expect.objectContaining({series:'general',locale:'zh-Hant'}),choice==='pdf_only'?{notifySubscribers:true,onlinePublication:'pdf_only',onlineVersion:7}:{notifySubscribers:true,onlinePublication:'continue_automatic'}))
  })

  it.each([undefined,false])('keeps explicit publication choices unavailable with capability %s',async(enabled)=>{
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',local:null,publishedRevision:null,capabilities:enabled===undefined?undefined:{explicitOnlinePublication:enabled,qualifiedDraftRecovery:false}})
    renderDetail()
    await userEvent.click(await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'}))
    expect(within(screen.getByRole('dialog')).queryByRole('radio')).not.toBeInTheDocument()
  })

  it('rejects a first online response for another issue before enabling actions',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'other-issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'other',local:null,publishedRevision:null,capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:true}})
    renderDetail()
    await screen.findByText('Could not load online status. Refresh to check background work.')
    expect(screen.queryByText('Online reading: Not prepared')).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button',{name:'Publish General bulletin 繁體中文'}))
    expect(within(screen.getByRole('dialog')).queryByRole('radio')).not.toBeInTheDocument()
  })
  it.each(['issue','account'])('rejects an old PDF dialog after %s changes with equal versions',async(change)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:0,documentId:'',local:null,publishedRevision:null,capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:false}})
    const router=renderDetail();await screen.findByText('Online reading: Not prepared')
    await userEvent.click(screen.getByRole('button',{name:'Publish General bulletin 繁體中文'}))
    if(change==='issue'){
      cmsApi.getBulletin.mockResolvedValue({...issue,id:'issue-2',issueNumber:1748})
      cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-2',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:0,documentId:'',local:null,publishedRevision:null,capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:false}})
      await act(()=>router.navigate('/content/bulletins/issue-2'))
    }else{
      vi.mocked(useAuth).mockReturnValue({cmsApi,profile:{id:'other-account',permissions:['cms:bulletins:read','cms:bulletins:write','cms:bulletins:publish']}} as never)
      await act(()=>router.navigate('/content/bulletins/issue-1'))
    }
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button',{name:'Publish'}))
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
    expect(await screen.findByText('Publication details changed. Close this dialog, refresh status and review the current versions.')).toBeVisible()
  })

  it('restores server progress after leaving and keeps extraction assembly separate from semantic checks',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    const initial={issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',local:null,publishedRevision:null,pdfStatus:'draft',extraction:{status:'parsing'},automation:{autoPublish:false,update:{status:'planning'}},production:{sourceIdentity:'source',jobId:'job',attemptId:'1',progressVersion:1,phase:'recognition',status:'running',totalPages:null,currentPage:null,verifiedPages:0,subphase:'recognition',startedAt:'2026-11-13T12:00:00Z',lastProgressAt:null,heartbeatAt:'2026-11-13T12:00:00Z',observedAt:'2026-11-13T12:00:00Z',verifiedReuseCount:0}}
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue(initial)
    const router=renderDetail()
    await screen.findByText('0 pages verified · Total pages unknown')
    const first=screen.getByRole('region',{name:'Bulletin production progress'})
    expect(first.querySelector('[data-phase="reconciliation"]')).toHaveTextContent('In progress')
    await act(()=>router.navigate('/other'))
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({...initial,version:8,extraction:{status:'review_ready',resultRevision:1},automation:{autoPublish:false,update:{status:'failed'}},production:{...initial.production,phase:'reconciliation',status:'completed',progressVersion:2,totalPages:4,verifiedPages:4,observedAt:'2026-11-13T12:01:00Z'}})
    await act(()=>router.navigate('/content/bulletins/issue-1'))
    await screen.findByText('4 of 4 pages verified')
    const restored=screen.getByRole('region',{name:'Bulletin production progress'})
    expect(restored.querySelector('[data-phase="reconciliation"]')).toHaveTextContent('Failed')
    expect(restored.querySelector('[data-phase="publication"]')).not.toHaveAttribute('data-complete','true')
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })
  it('does not apply an older progress response or let it refresh PDF state',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
    const current={issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',local:null,publishedRevision:null,pdfStatus:'draft',extraction:{status:'parsing'},automation:{autoPublish:true,update:null},production:{sourceIdentity:'source',jobId:'job',attemptId:'1',progressVersion:4,phase:'recognition',status:'running',totalPages:4,currentPage:3,verifiedPages:2,subphase:'verified',startedAt:'2026-11-13T12:00:00Z',lastProgressAt:'2026-11-13T12:02:00Z',heartbeatAt:'2026-11-13T12:02:00Z',observedAt:'2026-11-13T12:02:00Z',verifiedReuseCount:0}}
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValueOnce(current).mockResolvedValue({...current,canonicalVersion:9,production:{...current.production,progressVersion:3,verifiedPages:1,observedAt:'2026-11-13T12:01:00Z'}})
    renderDetail();await screen.findByText('2 of 4 pages verified')
    await waitFor(()=>expect(cmsApi.onlineBulletins.getOnlineBulletinState.mock.calls.length).toBeGreaterThanOrEqual(2),{timeout:4000})
    expect(screen.getByText('2 of 4 pages verified')).toBeVisible()
    expect(screen.queryByText('1 of 4 pages verified')).not.toBeInTheDocument()
    expect(cmsApi.getBulletin).toHaveBeenCalledTimes(1)
  })

  it('keeps polling accepted active work after rejecting a wrong-scope response',async()=>{
    vi.useFakeTimers()
    try{
      cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1747})
      const current={issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',local:null,publishedRevision:null,extraction:{status:'parsing'},automation:{autoPublish:true,update:null}}
      cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValueOnce(current).mockResolvedValueOnce({...current,issueId:'wrong'}).mockResolvedValue(current)
      renderDetail();await act(async()=>{})
      expect(screen.getByText('Online reading: Processing')).toBeVisible()
      await act(()=>vi.advanceTimersByTimeAsync(2000))
      await act(()=>vi.advanceTimersByTimeAsync(5000))
      expect(cmsApi.onlineBulletins.getOnlineBulletinState).toHaveBeenCalledTimes(3)
      expect(screen.getByText('Online reading: Processing')).toBeVisible()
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
      if(change==='online')fireEvent.click(within(screen.getByRole('dialog')).getByRole('checkbox',{name:'Unpublish online'}))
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

  it('links to the independent Online editor and preserves metadata editing with Online history',async()=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,issueNumber:1739})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:3,documentId:'online-1',publishedRevision:1,local:{revision:2},metadataSyncPending:true})
    renderDetail()
    expect((await screen.findByRole('button',{name:'Online reading'})).className).toBe(screen.getByRole('button',{name:'Upload PDF for General bulletin 繁體中文'}).className)
    await waitFor(()=>expect(screen.getByRole('button',{name:'Remove'})).toBeDisabled())
    expect(screen.getByRole('textbox',{name:'Issue number'})).toBeEnabled()
    expect(screen.getByRole('button',{name:'Delete'})).toBeDisabled()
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

  it('requires discard confirmation before generic error Retry reloads dirty bulletin metadata', async () => {
    cmsApi.updateBulletin.mockRejectedValue(new Error('save failed'))
    renderDetail()

    await userEvent.clear(await screen.findByRole('textbox', { name: 'Issue number' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '1800')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))

    expect(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(cmsApi.getBulletin).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(cmsApi.getBulletin).toHaveBeenCalledTimes(2))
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

  it('always publishes with dual-channel notification', async () => {
    cmsApi.publishBulletin.mockResolvedValue(issue)
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Publish General bulletin 繁體中文' }))
    expect(screen.queryByRole('switch', { name: 'Notify subscribers' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))

    await waitFor(() => expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1', 2, expect.objectContaining({series: 'general', locale: 'zh-Hant'}), { notifySubscribers: true }))
    expect(await screen.findByText('Publication started.')).toBeInTheDocument()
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

  it.each([false,true])('only unpublishes Online when explicitly selected: %s',async(paired)=>{
    cmsApi.getBulletin.mockResolvedValue({...issue,status:'published',versions:[{...issue.versions[0],status:'published'}]})
    cmsApi.onlineBulletins.getOnlineBulletinState.mockResolvedValue({issueId:'issue-1',series:'general',contentLocale:'zh-Hant',canonicalVersion:2,version:7,documentId:'online',publishedRevision:1,local:{revision:1}})
    cmsApi.unpublishBulletin.mockResolvedValue(undefined)
    renderDetail()
    const row=await editionRow('General bulletin','繁體中文')
    await userEvent.click(within(row).getByRole('button',{name:'Unpublish General bulletin 繁體中文'}))
    const dialog=screen.getByRole('dialog'),checkbox=await within(dialog).findByRole('checkbox',{name:'Unpublish online'})
    expect(checkbox).not.toBeChecked()
    if(paired)await userEvent.click(checkbox)
    await userEvent.click(within(dialog).getByRole('button',{name:'Unpublish'}))
    await waitFor(()=>expect(cmsApi.unpublishBulletin).toHaveBeenCalledWith('issue-1',2,{series:'general',locale:'zh-Hant'},...(paired?[{unpublishOnline:true,onlineVersion:7}]:[])))
  })



})

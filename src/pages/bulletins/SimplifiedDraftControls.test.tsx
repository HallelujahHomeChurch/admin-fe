import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {MemoryRouter} from 'react-router-dom'
import {LocaleProvider} from '../../preferences/locale-context'
import {useAuth} from '../../auth/auth-context'
import {SimplifiedDraftControls} from './SimplifiedDraftControls'
import type {OnlineBulletinDocument,OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {newBlock} from './online-content'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const getState=vi.fn(),queue=vi.fn()
const document:OnlineBulletinDocument={issueId:'i',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:1,components:[],pages:[],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:'a'.repeat(64),assets:[],pages:[]}}
const source={issueId:'i',contentLocale:'zh-Hant',version:3,publishedRevision:2,confirmed:true,local:{revision:2,document},layout:{status:'ready'}} as OnlineBulletinState
beforeEach(()=>{vi.resetAllMocks();getState.mockRejectedValue({status:404});vi.mocked(useAuth).mockReturnValue({cmsApi:{onlineBulletins:{getOnlineBulletinState:getState}}} as never)})
afterEach(()=>vi.useRealTimers())
it('offers manual recovery only after automatic generation times out without a queued target',async()=>{
  vi.useFakeTimers()
  await act(async()=>{show()})
  expect(screen.queryByRole('button',{name:'Sync from Traditional'})).not.toBeInTheDocument()
  await act(async()=>vi.advanceTimersByTimeAsync(15*60_000))
  expect(screen.getByRole('button',{name:'Sync from Traditional'})).toBeEnabled()
  expect(queue).not.toHaveBeenCalled()
})
it('allows refreshing a long-running target without enqueueing duplicate conversion',async()=>{
  vi.useFakeTimers()
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',conversion:{status:'converting'}})
  await act(async()=>{show()})
  await act(async()=>vi.advanceTimersByTimeAsync(15*60_000))
  const retry=screen.getByRole('button',{name:'Retry'})
  await act(async()=>{fireEvent.click(retry)})
  expect(queue).not.toHaveBeenCalled()
  expect(screen.queryByRole('button',{name:'Sync from Traditional'})).not.toBeInTheDocument()
})
it('waits for publication even when the unconfirmed source has no issues and a ready proof',async()=>{
  const current:OnlineBulletinState={...source,publishedRevision:null,confirmed:false,local:{...source.local!,reviewIssues:[],document:{...document,layoutManifest:{...document.layoutManifest,layoutValidationHash:'a'.repeat(64)}}}}
  render(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={current} disabled={false} onQueue={queue}/></LocaleProvider></MemoryRouter>)
  await screen.findByText('Waiting for Traditional publication')
  expect(queue).not.toHaveBeenCalled()
})
it('locates failed Simplified layout in the matching Traditional source without allowing acceptance',async()=>{
  const title=newBlock();title.sentences[0]!.spans[0]!.text='Source heading'
  const current:OnlineBulletinState={...source,local:{...source.local!,document:{...source.local!.document,components:[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title,blocks:[]}}]}}}
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',documentId:'hans',conversion:{status:'failed',reviewIssues:[{code:'layout_validation_failed',componentId:'body',blockId:title.id,sourcePage:2,blocking:true}]},derivation:{stale:false,sourceRevision:2}})
  const select=vi.fn()
  render(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={current} disabled={false} onQueue={queue} onSelect={select}/></LocaleProvider></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button',{name:'Locate content'}))
  expect(select).toHaveBeenCalledWith('body',undefined,title.id)
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
})
it.each([{stale:true,sourceRevision:2},{stale:false,sourceRevision:1}])('does not locate conversion findings against changed source %o',async derivation=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',conversion:{status:'failed',reviewIssues:[{code:'layout_validation_failed',sourcePage:2,blocking:true}]},derivation})
  show()
  await waitFor(()=>expect(getState).toHaveBeenCalled())
  expect(screen.queryByText('layout_validation_failed')).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Locate content'})).not.toBeInTheDocument()
})
function show(disabled=false){return render(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={source} disabled={disabled} onQueue={queue}/></LocaleProvider></MemoryRouter>)}
it('shows automatic generation without asking the administrator to queue an absent edition',async()=>{
  show()
  await screen.findByText('Converting and publishing automatically')
  expect(screen.queryByRole('button',{name:'Convert to Simplified'})).not.toBeInTheDocument()
  expect(queue).not.toHaveBeenCalled()
})
it('does not mistake a failed target lookup for an absent edition',async()=>{
  getState.mockRejectedValue({status:503});show()
  await screen.findByRole('alert')
  expect(screen.queryByRole('button',{name:'Convert to Simplified'})).not.toBeInTheDocument()
})
it('waits while the source remains unpublished',async()=>{
  render(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={{...source,publishedRevision:null,confirmed:false}} disabled={false} onQueue={queue}/></LocaleProvider></MemoryRouter>)
  expect(await screen.findByText('Waiting for Traditional publication')).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Convert to Simplified'})).not.toBeInTheDocument()
})
it('offers retry after conversion failure while retaining the existing target link',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',documentId:'hans',conversion:{status:'failed'},derivation:{stale:false}})
  show()
  await screen.findByRole('button',{name:'Retry conversion'})
  expect(screen.getByRole('link',{name:'Preview Simplified'})).toHaveAttribute('href','/content/bulletins/i/online/general/zh-Hans')
})
it('allows synchronizing legacy Incoming content instead of stranding it',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',documentId:'hans',incomingRevision:3,conversion:{status:'review_ready'},derivation:{stale:false}})
  show()
  await waitFor(()=>expect(screen.getByRole('button',{name:'Sync from Traditional'})).toBeEnabled())
})
it('offers layout-only retry for a current converted draft and disables it while queued',async()=>{
  const target={...source,contentLocale:'zh-Hans',documentId:'hans',conversion:{status:'review_ready'},layout:{status:'failed'},derivation:{stale:false}}
  getState.mockResolvedValue(target)
  show()
  const button=await screen.findByRole('button',{name:'Retry layout'})
  expect(button).toBeEnabled()
  getState.mockResolvedValue({...target,layout:{status:'queued'}})
  fireEvent.click(button)
  await waitFor(()=>expect(queue).toHaveBeenCalledWith(target))
  await screen.findByText('Converting…')
  expect(screen.queryByRole('button',{name:'Sync from Traditional'})).not.toBeInTheDocument()
})

it('keeps published-source automation available when a newer draft is unreviewed',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',conversion:{status:'failed'},derivation:{stale:false}})
  render(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={{...source,confirmed:false,incomingRevision:4,local:{...source.local!,revision:3}}} disabled={false} onQueue={queue}/></LocaleProvider></MemoryRouter>)
  expect(await screen.findByRole('button',{name:'Retry conversion'})).toBeEnabled()
})
it('shows published after automatic publication',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',derivation:{stale:false,sourceRevision:source.publishedRevision}})
  show()
  await screen.findByText('Published')
})

it('keeps the prior edition visible without claiming the current language release is complete',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',conversion:{status:'failed'},derivation:{stale:true,sourceRevision:1}})
  show()
  expect(await screen.findByText(/previous Simplified edition remains available/)).toBeVisible()
  expect(screen.getByText('Not yet published from the current Traditional edition')).toBeVisible()
  expect(screen.getByRole('button',{name:'Retry conversion'})).toBeEnabled()
  expect(queue).not.toHaveBeenCalled()
})

it('reports a failed retry without an unhandled promise or losing the retry control',async()=>{
  queue.mockRejectedValue(new TypeError('network unavailable'))
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',conversion:{status:'failed'},derivation:{stale:false}})
  show()
  fireEvent.click(await screen.findByRole('button',{name:'Retry conversion'}))
  expect(await screen.findByText(/retry result is not confirmed/)).toBeVisible()
  expect(screen.getByRole('button',{name:'Retry conversion'})).toBeEnabled()
})

it('offers immediate recovery when the prior Simplified edition belongs to an older source',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',conversion:{status:'failed'},derivation:{stale:true,sourceRevision:1}})
  show()
  expect(await screen.findByRole('button',{name:'Retry conversion'})).toBeEnabled()
})

it('keeps polling a measured derived draft until automatic publication completes',async()=>{
  vi.useFakeTimers()
  const target={...source,contentLocale:'zh-Hans',publishedRevision:null,conversion:{status:'review_ready'},layout:{status:'ready'},derivation:{stale:false,sourceRevision:2}}
  getState.mockResolvedValueOnce(target).mockResolvedValue({...target,publishedRevision:2})
  await act(async()=>{show()})
  await act(async()=>vi.advanceTimersByTimeAsync(2100))
  expect(getState).toHaveBeenCalledTimes(2)
  expect(screen.queryByText('Ready to review')).not.toBeInTheDocument()
  expect(queue).not.toHaveBeenCalled()
})

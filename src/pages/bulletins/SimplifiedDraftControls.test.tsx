import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {MemoryRouter} from 'react-router-dom'
import {LocaleProvider} from '../../preferences/locale-context'
import {useAuth} from '../../auth/auth-context'
import {SimplifiedDraftControls} from './SimplifiedDraftControls'
import type {OnlineBulletinDerivedPublication,OnlineBulletinDocument,OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {newBlock} from './online-content'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const getState=vi.fn(),queue=vi.fn()
const document:OnlineBulletinDocument={issueId:'i',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:1,components:[],pages:[],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:'a'.repeat(64),assets:[],pages:[]}}
const source={issueId:'i',series:'general',canonicalVersion:1,documentId:'99999999-9999-4999-8999-999999999999',contentLocale:'zh-Hant',version:3,publishedRevision:2,confirmed:true,local:{revision:2,document},layout:{status:'ready'}} as OnlineBulletinState
function automaticRelease(overrides:Partial<OnlineBulletinDerivedPublication>={}):OnlineBulletinDerivedPublication{return {operationId:'88888888-8888-4888-8888-888888888888',source:{documentId:source.documentId,revision:2,contentHash:'a'.repeat(64),metadataHash:'a'.repeat(64)},sourceCurrent:true,status:'failed',phase:'conversion',conversionJobId:null,resultRevision:2,attempts:1,failureCount:1,createdAt:null,updatedAt:null,nextAttemptAt:null,errorCode:'simplified_conversion_failed',lastFailure:null,history:[],hasMore:false,historyCoverage:'complete',recovery:null,...overrides}}
beforeEach(()=>{vi.resetAllMocks();sessionStorage.clear();getState.mockRejectedValue({status:404});vi.mocked(useAuth).mockReturnValue({cmsApi:{onlineBulletins:{getOnlineBulletinState:getState}}} as never)})
afterEach(()=>vi.useRealTimers())
it('keeps an unknown absent edition read-only even after bounded observation times out',async()=>{
  vi.useFakeTimers()
  await act(async()=>{show()})
  expect(screen.queryByRole('button',{name:'Sync from Traditional'})).not.toBeInTheDocument()
  await act(async()=>vi.advanceTimersByTimeAsync(15*60_000))
  expect(screen.getByRole('button',{name:'Refresh status'})).toBeEnabled()
  expect(screen.queryByRole('button',{name:'Sync from Traditional'})).not.toBeInTheDocument()
  expect(queue).not.toHaveBeenCalled()
})
it('allows refreshing a long-running target without enqueueing duplicate conversion',async()=>{
  vi.useFakeTimers()
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',conversion:{status:'converting'}})
  await act(async()=>{show()})
  await act(async()=>vi.advanceTimersByTimeAsync(15*60_000))
  const retry=screen.getByRole('button',{name:'Refresh status'})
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
  await screen.findByText('Current publication outcome is unknown')
  expect(screen.queryByRole('button',{name:'Convert to Simplified'})).not.toBeInTheDocument()
  expect(queue).not.toHaveBeenCalled()
})
it('does not mistake a failed target lookup for an absent edition',async()=>{
  getState.mockRejectedValue({status:503});show()
  await screen.findByText('Unable to check the Simplified version.')
  expect(screen.queryByRole('button',{name:'Convert to Simplified'})).not.toBeInTheDocument()
})
it('waits while the source remains unpublished',async()=>{
  render(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={{...source,publishedRevision:null,confirmed:false}} disabled={false} onQueue={queue}/></LocaleProvider></MemoryRouter>)
  expect(await screen.findByText('Waiting for Traditional publication')).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Convert to Simplified'})).not.toBeInTheDocument()
})
it('offers retry after conversion failure while retaining the existing target link',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',documentId:'hans',conversion:{status:'failed'},derivation:{stale:false},derivedPublication:automaticRelease()})
  show()
  await screen.findByRole('button',{name:'Retry conversion and continue existing publication plan'})
  expect(screen.getByRole('link',{name:'Preview Simplified'})).toHaveAttribute('href','/content/bulletins/i/online/general/zh-Hans')
})
it('retains legacy Incoming manual review without implicitly resuming publication',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',documentId:'hans',incomingRevision:3,conversion:{status:'review_ready'},derivation:{stale:false}})
  show()
  expect(await screen.findByRole('button',{name:'Refresh status'})).toBeEnabled()
  expect(screen.getByRole('link',{name:'Preview Simplified'})).toBeVisible()
  expect(queue).not.toHaveBeenCalled()
})
it('offers layout-only retry for a current converted draft and disables it while queued',async()=>{
  const target={...source,contentLocale:'zh-Hans',documentId:'hans',conversion:{status:'review_ready'},layout:{status:'failed'},derivation:{stale:false},derivedPublication:automaticRelease({phase:'layout',errorCode:'simplified_layout_failed'})}
  getState.mockResolvedValue(target)
  show()
  const button=await screen.findByRole('button',{name:'Retry layout and continue existing publication plan'})
  expect(button).toBeEnabled()
  getState.mockResolvedValue({...target,layout:{status:'queued'}})
  fireEvent.click(button)
  await waitFor(()=>expect(queue).toHaveBeenCalledWith(target))
  await screen.findByText('Converting…')
  expect(screen.queryByRole('button',{name:'Sync from Traditional'})).not.toBeInTheDocument()
})

it('keeps published-source automation available when a newer draft is unreviewed',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',conversion:{status:'failed'},derivation:{stale:false},derivedPublication:automaticRelease()})
  render(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={{...source,confirmed:false,incomingRevision:4,local:{...source.local!,revision:3}}} disabled={false} onQueue={queue}/></LocaleProvider></MemoryRouter>)
  expect(await screen.findByRole('button',{name:'Retry conversion and continue existing publication plan'})).toBeEnabled()
})
it('shows published after automatic publication',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',derivation:{stale:false,sourceRevision:source.publishedRevision}})
  show()
  await screen.findByText('Published')
})

it('keeps the prior edition visible without claiming the current language release is complete',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',conversion:{status:'failed'},derivation:{stale:true,sourceRevision:1},derivedPublication:automaticRelease({sourceCurrent:false,source:{...automaticRelease().source,revision:1}})})
  show()
  expect(await screen.findByText(/previous Simplified edition remains available/)).toBeVisible()
  expect(screen.getByText('Not yet published from the current Traditional edition')).toBeVisible()
  expect(screen.getByRole('button',{name:'Generate from current Traditional publication'})).toBeEnabled()
  expect(queue).not.toHaveBeenCalled()
})

it('reports a failed retry without an unhandled promise or losing the retry control',async()=>{
  queue.mockRejectedValue(new TypeError('network unavailable'))
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',conversion:{status:'failed'},derivation:{stale:false},derivedPublication:automaticRelease()})
  show()
  fireEvent.click(await screen.findByRole('button',{name:'Retry conversion and continue existing publication plan'}))
  expect(await screen.findByText(/retry result is not confirmed/)).toBeVisible()
  expect(screen.getByRole('button',{name:'Retry conversion and continue existing publication plan'})).toBeEnabled()
})

it('offers immediate recovery when the prior Simplified edition belongs to an older source',async()=>{
  getState.mockResolvedValue({...source,contentLocale:'zh-Hans',conversion:{status:'failed'},derivation:{stale:true,sourceRevision:1},derivedPublication:automaticRelease({sourceCurrent:false,source:{...automaticRelease().source,revision:1}})})
  show()
  expect(await screen.findByRole('button',{name:'Generate from current Traditional publication'})).toBeEnabled()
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
it('requires a separate new-source confirmation and closes it on canonical-only changes',async()=>{
 const target={...source,contentLocale:'zh-Hans',documentId:'hans',conversion:{status:'failed'},derivation:{stale:true,sourceRevision:1},derivedPublication:automaticRelease({sourceCurrent:false,source:{...automaticRelease().source,revision:1}})}
 getState.mockResolvedValue(target)
 const view=show()
 fireEvent.click(await screen.findByRole('button',{name:'Generate from current Traditional publication'}))
 expect(await screen.findByRole('dialog')).toBeVisible();expect(queue).not.toHaveBeenCalled()
 view.rerender(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={{...source,canonicalVersion:2}} disabled={false} onQueue={queue}/></LocaleProvider></MemoryRouter>)
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();expect(queue).not.toHaveBeenCalled()
})
it.each(['failed','cancelled','superseded'] as const)('shows exact current automatic terminal %s without claiming publication is finishing',async status=>{
 getState.mockResolvedValue({...source,contentLocale:'zh-Hans',documentId:'target',publishedRevision:null,conversion:{status:'review_ready'},layout:{status:'ready'},derivation:{stale:false,sourceRevision:2},derivedPublication:{operationId:'operation',sourceCurrent:true,source:{documentId:source.documentId,revision:2},status,phase:'publication',attempts:1,failureCount:0,errorCode:'publication_withdrawn',lastFailure:null,history:[],hasMore:false,historyCoverage:'unknown'}})
 show();await screen.findByText(`Current publication operation: ${status[0]!.toUpperCase()+status.slice(1)}`)
 expect(screen.queryByText('Finishing publication')).not.toBeInTheDocument()
 expect(screen.getByText(/publication_withdrawn/)).toBeVisible()
 expect(queue).not.toHaveBeenCalled()
})
it.each([false,null] as const)('treats sourceCurrent %s automatic status as historical or unknown',async sourceCurrent=>{
 getState.mockResolvedValue({...source,contentLocale:'zh-Hans',documentId:'target',publishedRevision:null,conversion:{status:'review_ready'},layout:{status:'ready'},derivation:{stale:false,sourceRevision:2},derivedPublication:{operationId:'operation',sourceCurrent,source:{documentId:source.documentId,revision:2},status:'cancelled',phase:'publication',attempts:1,failureCount:0,errorCode:'publication_withdrawn',lastFailure:null,history:[],hasMore:false,historyCoverage:'unknown'}})
 show();await screen.findByText(sourceCurrent===false?'Previous-source publication operation':'Current publication outcome is unknown')
 expect(screen.queryByText('Finishing publication')).not.toBeInTheDocument()
})
it('does not infer automatic publication from legacy conversion and layout readiness',async()=>{
 getState.mockResolvedValue({...source,contentLocale:'zh-Hans',documentId:'target',publishedRevision:null,conversion:{status:'review_ready'},layout:{status:'ready'},derivation:{stale:false,sourceRevision:2}})
 show();await screen.findByText('Saved draft ready; publication outcome is unknown')
 expect(screen.queryByText('Finishing publication')).not.toBeInTheDocument()
})
it('blocks competing conversion retry while the exact current publication operation is active',async()=>{
 getState.mockResolvedValue({...source,contentLocale:'zh-Hans',documentId:'target',publishedRevision:null,conversion:{status:'failed'},layout:{status:'ready'},derivation:{stale:false,sourceRevision:2},derivedPublication:{operationId:'operation',sourceCurrent:true,source:{documentId:source.documentId,revision:2},status:'processing',phase:'publication',attempts:1,failureCount:0,errorCode:'',lastFailure:null,history:[],hasMore:false,historyCoverage:'complete'}})
 show();await screen.findByText('Finishing publication')
 expect(screen.getByRole('button',{name:'Retry conversion and continue existing publication plan'})).toBeDisabled()
 expect(queue).not.toHaveBeenCalled()
})
it.each([true,false])('offers a separately confirmed Advanced active takeover only with qualified evidence (%s)',async qualified=>{
 const {source:published,target:saved}=await import('./simplified-publication-fixtures')
 const active={...saved,layout:qualified?saved.layout:{...saved.layout!,status:'failed' as const},derivedPublication:{...saved.derivedPublication!,status:'processing' as const,errorCode:''}}
 const recover=vi.fn().mockRejectedValue(new TypeError('unknown'))
 getState.mockImplementation(async selector=>selector.contentLocale==='zh-Hant'?published:active)
 vi.mocked(useAuth).mockReturnValue({profile:{id:'actor',permissions:['cms:bulletins:read','cms:bulletins:write','cms:bulletins:publish']},cmsApi:{onlineBulletins:{getOnlineBulletinState:getState,recoverSimplifiedOnlineBulletinPublication:recover}}} as never)
 render(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={published} disabled={false} onQueue={queue}/></LocaleProvider></MemoryRouter>)
 const details=(await screen.findByText('Advanced handling')).closest('details')!
 details.open=true;fireEvent(details,new Event('toggle'))
 if(!qualified){expect(screen.queryByRole('button',{name:'Check current publication evidence'})).not.toBeInTheDocument();expect(recover).not.toHaveBeenCalled();return}
 const check=await screen.findByRole('button',{name:'Check current publication evidence'})
 expect(check).toBeEnabled();fireEvent.click(check)
 const dialog=await screen.findByRole('dialog')
 expect(within(dialog).getByText(/supersedes ongoing automatic publication authority/)).toBeVisible()
 fireEvent.click(within(dialog).getByRole('button',{name:'Publish this saved Simplified draft'}))
 await waitFor(()=>expect(recover).toHaveBeenCalledTimes(1))
 expect(getState).toHaveBeenCalledTimes(3);expect(queue).not.toHaveBeenCalled()
})
it.each(['conversion','layout'])('labels an exact current automatic %s retry as continuing the existing plan without claiming publication from 2xx',async stage=>{
 const {source:published,target:saved}=await import('./simplified-publication-fixtures')
 const failed={...saved,conversion:{status:stage==='conversion'?'failed':'review_ready'},layout:stage==='layout'?{...saved.layout!,status:'failed'}:saved.layout,derivedPublication:{...saved.derivedPublication!,status:'failed',errorCode:stage==='conversion'?'simplified_conversion_failed':'simplified_layout_failed',phase:stage}}
 getState.mockResolvedValue(failed)
 queue.mockResolvedValue({accepted:true})
 render(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={published} disabled={false} onQueue={queue}/></LocaleProvider></MemoryRouter>)
 fireEvent.click(await screen.findByRole('button',{name:stage==='conversion'?'Retry conversion and continue existing publication plan':'Retry layout and continue existing publication plan'}))
 await waitFor(()=>expect(queue).toHaveBeenCalledTimes(1))
 expect(within(screen.getByTestId('journey-simplified')).getByText('Unavailable')).toBeVisible()
})
it.each(['completed','cancelled','superseded','unknown','human'])('does not offer an old-plan retry after %s',async kind=>{
 const {source:published,target:saved}=await import('./simplified-publication-fixtures')
 getState.mockResolvedValue({...saved,conversion:{status:'failed'},derivedPublication:{...saved.derivedPublication!,status:kind==='human'?'failed':kind,errorCode:'simplified_conversion_failed',recovery:kind==='human'?{authorizationId:'a',receiptId:'r',revision:4,createdAt:'2026-11-14T10:00:00Z'}:null}})
 render(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={published} disabled={false} onQueue={queue}/></LocaleProvider></MemoryRouter>)
 await waitFor(()=>expect(getState).toHaveBeenCalled())
 expect(screen.queryByRole('button',{name:'Retry conversion'})).not.toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Retry conversion and continue existing publication plan'})).not.toBeInTheDocument()
 expect(queue).not.toHaveBeenCalled()
})
it('offers only refresh and manual review when legacy publication intent is unknown',async()=>{
 getState.mockResolvedValue({...source,contentLocale:'zh-Hans',documentId:'hans',publishedRevision:null,conversion:{status:'failed'},derivation:{stale:false,sourceRevision:2}})
 show()
 expect(await screen.findByRole('button',{name:'Refresh status'})).toBeEnabled()
 expect(screen.getByRole('link',{name:'Preview Simplified'})).toBeVisible()
 expect(screen.queryByRole('button',{name:'Retry conversion'})).not.toBeInTheDocument()
 expect(queue).not.toHaveBeenCalled()
})

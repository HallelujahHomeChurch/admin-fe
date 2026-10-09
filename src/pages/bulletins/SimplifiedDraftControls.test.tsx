import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {MemoryRouter} from 'react-router-dom'
import {LocaleProvider} from '../../preferences/locale-context'
import {useAuth} from '../../auth/auth-context'
import {SimplifiedDraftControls} from './SimplifiedDraftControls'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {newBlock} from './online-content'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const getState=vi.fn(),queue=vi.fn()
const source={issueId:'i',contentLocale:'zh-Hant',version:3,confirmed:true,local:{revision:2},layout:{status:'ready'}} as OnlineBulletinState
beforeEach(()=>{vi.resetAllMocks();getState.mockRejectedValue({status:404});vi.mocked(useAuth).mockReturnValue({cmsApi:{onlineBulletins:{getOnlineBulletinState:getState}}} as never)})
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
it('requires a saved reviewed source and queues an absent target only once',async()=>{
  const view=show(true)
  const button=await screen.findByRole('button',{name:'Convert to Simplified'})
  expect(button).toBeDisabled()
  view.rerender(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={source} disabled={false} onQueue={queue}/></LocaleProvider></MemoryRouter>)
  await waitFor(()=>expect(button).toBeEnabled())
  queue.mockReturnValue(new Promise(()=>{}))
  fireEvent.click(button);fireEvent.click(button)
  expect(queue).toHaveBeenCalledTimes(1)
  expect(queue).toHaveBeenCalledWith(null)
})
it('does not mistake a failed target lookup for an absent edition',async()=>{
  getState.mockRejectedValue({status:503});show()
  await screen.findByRole('alert')
  expect(screen.queryByRole('button',{name:'Convert to Simplified'})).not.toBeInTheDocument()
})
it('rejects conversion while the source review is incomplete',async()=>{
  render(<MemoryRouter><LocaleProvider><SimplifiedDraftControls state={{...source,confirmed:false}} disabled={false} onQueue={queue}/></LocaleProvider></MemoryRouter>)
  expect(await screen.findByRole('button',{name:'Convert to Simplified'})).toBeDisabled()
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
  await waitFor(()=>expect(screen.getByRole('button',{name:'Sync from Traditional'})).toBeDisabled())
})

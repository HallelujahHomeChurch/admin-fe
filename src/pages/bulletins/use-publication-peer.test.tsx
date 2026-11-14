import {act,renderHook,waitFor} from '@testing-library/react'
import {expect,it,vi} from 'vitest'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {usePublicationPeer} from './use-publication-peer'
const source={issueId:'a',series:'general',contentLocale:'zh-Hant',version:5,canonicalVersion:2,publishedRevision:3} as OnlineBulletinState
const peer={...source,contentLocale:'zh-Hans',publishedRevision:1} as OnlineBulletinState
it('rejects wrong issue, series and locale',async()=>{
 const get=vi.fn().mockResolvedValue({...peer,issueId:'b'})
 const view=renderHook(()=>usePublicationPeer('actor',source,get))
 await waitFor(()=>expect(get).toHaveBeenCalled())
 expect(view.result.current.target).toBeNull()
})
it('clears peer on actor or issue change and rejects late prior-scope response',async()=>{
 let resolve!:(state:OnlineBulletinState)=>void
 const get=vi.fn().mockResolvedValueOnce(peer).mockImplementationOnce(()=>new Promise<OnlineBulletinState>(done=>{resolve=done})).mockResolvedValue({...peer,issueId:'b'})
 const view=renderHook(({actor,state})=>usePublicationPeer(actor,state,get),{initialProps:{actor:'one',state:source}})
 await waitFor(()=>expect(view.result.current.target).toEqual(peer))
 view.rerender({actor:'two',state:source})
 await waitFor(()=>expect(get).toHaveBeenCalledTimes(2))
 expect(view.result.current.target).toBeNull()
 view.rerender({actor:'two',state:{...source,issueId:'b'}})
 await act(async()=>{resolve(peer)})
 await waitFor(()=>expect(view.result.current.target?.issueId).toBe('b'))
})
it('retains last confirmed availability and history when a same-scope refresh fails',async()=>{
 const get=vi.fn().mockResolvedValueOnce(peer).mockRejectedValue(new Error('offline'))
 const view=renderHook(()=>usePublicationPeer('actor',source,get))
 await waitFor(()=>expect(view.result.current.target).toEqual(peer))
 act(()=>view.result.current.refresh())
 await waitFor(()=>expect(view.result.current.error).toBe(true))
 expect(view.result.current.target).toEqual(peer)
})
it('keeps checking a completed older operation for the newly published source',async()=>{
 vi.useFakeTimers()
 try{
  const old={...peer,derivedPublication:{status:'completed',sourceCurrent:false,source:{documentId:'source',revision:2}}} as OnlineBulletinState
  const get=vi.fn().mockResolvedValue(old)
  renderHook(()=>usePublicationPeer('actor',source,get))
  await act(async()=>{})
  await act(()=>vi.advanceTimersByTimeAsync(2000))
  expect(get).toHaveBeenCalledTimes(2)
 }finally{vi.useRealTimers()}
})
it('retains newer operation history when an older equal-version release snapshot arrives',async()=>{
 vi.useFakeTimers()
 try{
  const newer={...peer,derivedPublication:{operationId:'op',status:'processing',updatedAt:'2026-11-14T12:00:00Z',source:{documentId:'source',revision:3},history:[{code:'simplified_publication_failed'}]}} as OnlineBulletinState
  const older={...newer,derivedPublication:{...newer.derivedPublication!,updatedAt:'2026-11-14T11:59:00Z',history:[]}}
  const get=vi.fn().mockResolvedValueOnce(newer).mockResolvedValue(older)
  const view=renderHook(()=>usePublicationPeer('actor',source,get))
  await act(async()=>{})
  await act(()=>vi.advanceTimersByTimeAsync(2000))
  expect(view.result.current.target?.derivedPublication?.history).toHaveLength(1)
 }finally{vi.useRealTimers()}
})

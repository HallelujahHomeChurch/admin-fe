import {afterEach,expect,it,vi} from 'vitest'
import {idleLimit,OfficeSession} from './office-session'
import {monitorSummary,watchPermissions} from './office-summary'
import {retryTime} from './useOfficeCooldown'
import type {WindowProps} from './RegistrationWindows'

afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks()})

it('locks at 30:00 despite focus, synthetic interactions, reads or another active tab',()=>{
  vi.useFakeTimers()
  const clock=new OfficeSession()
  const other=new OfficeSession()
  const change=vi.fn()
  clock.start()
  clock.navigation={key:'test',position:{tab:'住宿'}}
  const stop=clock.observe(change)
  try{
    vi.advanceTimersByTime(15*60000)
    expect(clock.visible()).toBe(true)
    vi.advanceTimersByTime(14*60000)
    expect(change).toHaveBeenLastCalledWith('warning')
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('click',{bubbles:true}))
    clock.recordRead()
    other.restart()
    vi.advanceTimersByTime(59999)
    expect(clock.visible()).toBe(true)
    vi.advanceTimersByTime(1)
    expect(change).toHaveBeenLastCalledWith('locked')
    expect(clock.navigation).toBeUndefined()
    expect(clock.visible()).toBe(false)
    expect(other.visible()).toBe(true)
    clock.restart()
    expect(clock.visible()).toBe(true)
  }finally{stop()}
})

it('blocks the first interaction after sleep even before suspended timers resume',()=>{
  vi.useFakeTimers()
  const clock=new OfficeSession()
  const change=vi.fn()
  const stop=clock.observe(change)
  try{
    clock.start()
    vi.setSystemTime(Date.now()+idleLimit)
    expect(document.dispatchEvent(new Event('pointerdown',{bubbles:true,cancelable:true}))).toBe(false)
    expect(change).toHaveBeenLastCalledWith('locked')
    expect(clock.visible()).toBe(false)
  }finally{stop()}
})

it('suspends through hidden and pageshow without extending the deadline',()=>{
  vi.useFakeTimers()
  const clock=new OfficeSession()
  const stop=clock.observe(vi.fn())
  try{
    clock.start()
    const hidden=vi.spyOn(document,'hidden','get').mockReturnValue(true)
    expect(clock.visible()).toBe(false)
    vi.setSystemTime(Date.now()+idleLimit-1000)
    hidden.mockReturnValue(false)
    window.dispatchEvent(new Event('pageshow'))
    expect(clock.visible()).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(clock.visible()).toBe(false)
  }finally{stop()}
})

it('limits automatic roster reads during 30 rapid tab switches, reserving manual budget',()=>{
  vi.useFakeTimers()
  const tabs=Array.from({length:3},()=>new OfficeSession())
  let reads=0
  for(let i=0;i<30;i++)for(const tab of tabs)if(!tab.nextAutomaticRead()){
    tab.recordRead()
    reads++
  }
  expect(reads).toBe(18)
  vi.advanceTimersByTime(60000)
  expect(tabs.every(tab=>!tab.nextAutomaticRead())).toBe(true)
})

it('allows a full hour of regular renewals and restores across three staff and three tabs each',()=>{
  vi.useFakeTimers()
  const tabs=Array.from({length:9},()=>new OfficeSession())
  let automatic=0
  for(let seconds=0;seconds<3600;seconds+=15){
    for(const tab of tabs){
      if(seconds%105===0 || seconds%120===0){
        expect(tab.nextAutomaticRead()).toBe(0)
        tab.recordRead()
        automatic++
      }
      if(seconds%120===0){
        tab.restart()
        tab.recordRead()
      }
      expect(tab.visible()).toBe(true)
    }
    vi.advanceTimersByTime(15000)
  }
  expect(automatic/3+3*30).toBeLessThan(600)
})

it('accepts Retry-After dates and seconds and falls back for missing or malformed values',()=>{
  const now=Date.UTC(2026,11,22)
  expect(retryTime('30',now)).toBe(now+30000)
  expect(retryTime(new Date(now+61000).toUTCString(),now)).toBe(now+61000)
  for(const value of [undefined,null,0,'','bad',-1])expect(retryTime(value,now)).toBe(now+15000)
})

it('coalesces concurrent monitors but drops the result before a subsequent check',async()=>{
  const query=vi.fn().mockResolvedValue({rows:[]})
  const api={query} as unknown as WindowProps['api']
  const a=new AbortController(), b=new AbortController()
  const reads=[monitorSummary(api,a.signal),monitorSummary(api,b.signal)]
  a.abort()
  expect(query.mock.calls[0][1].aborted).toBe(false)
  await Promise.all(reads)
  expect(query).toHaveBeenCalledTimes(1)
  await monitorSummary(api,b.signal)
  expect(query).toHaveBeenCalledTimes(2)
})

it('shares one 30s schedule across staggered desks and unregisters the final subscription',async()=>{
  vi.useFakeTimers()
  const query=vi.fn().mockResolvedValue({rows:[]})
  const api={query} as unknown as WindowProps['api']
  const tick=()=>void monitorSummary(api,new AbortController().signal)
  const first=watchPermissions(api,()=>tick())
  await vi.advanceTimersByTimeAsync(14000)
  const second=watchPermissions(api,()=>tick())
  await vi.advanceTimersByTimeAsync(15999)
  expect(query).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(query).toHaveBeenCalledOnce()
  first()
  await vi.advanceTimersByTimeAsync(30000)
  expect(query).toHaveBeenCalledTimes(2)
  second()
  await vi.advanceTimersByTimeAsync(30000)
  expect(query).toHaveBeenCalledTimes(2)
})

it('requires a new read for disclosure and lets a subsequent monitor join it',async()=>{
  const query=vi.fn().mockResolvedValue({rows:[]})
  const api={query} as unknown as WindowProps['api']
  const read=(fresh=false)=>monitorSummary(api,new AbortController().signal,fresh)
  await Promise.all([read(),read(true),read()])
  expect(query).toHaveBeenCalledTimes(2)
})

it('retries temporary reads together and stops immediately on denial',async()=>{
  vi.useFakeTimers()
  const query=vi.fn().mockRejectedValueOnce({status:503}).mockRejectedValue({status:403})
  const api={query} as unknown as WindowProps['api']
  const read=()=>monitorSummary(api,new AbortController().signal)
  const result=Promise.allSettled([read(),read()])
  await vi.advanceTimersByTimeAsync(10000)
  expect(query).toHaveBeenCalledTimes(2)
  expect((await result).map(r=>r.status)).toEqual(['rejected','rejected'])
})

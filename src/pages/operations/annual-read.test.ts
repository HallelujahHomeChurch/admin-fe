import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {runAnnualRead} from './annual-read'

beforeEach(()=>{vi.useFakeTimers()})
afterEach(()=>{vi.useRealTimers()})
it.each([{status:401},{status:403},{status:409},{status:502,code:'invalid_response'},new Error('bad shape'),new DOMException('','AbortError')])('does not replay a rejected or invalid read %o',async error=>{
  const read=vi.fn().mockRejectedValue(error)
  await expect(runAnnualRead(new AbortController().signal,read)).rejects.toBe(error)
  expect(read).toHaveBeenCalledOnce()
})
it('does not resume after revocation or cancellation',async()=>{
  const controller=new AbortController()
  const read=vi.fn().mockRejectedValue({status:503})
  const done=expect(runAnnualRead(controller.signal,read)).rejects.toMatchObject({name:'AbortError'})
  await vi.advanceTimersByTimeAsync(100)
  controller.abort()
  await vi.advanceTimersByTimeAsync(31000)
  await done
  expect(read).toHaveBeenCalledOnce()
})
it('does not extend the deadline with each retry',async()=>{
  const read=vi.fn(async()=>{await new Promise(resolve=>setTimeout(resolve,14000));throw {status:504}})
  const done=expect(runAnnualRead(new AbortController().signal,read)).rejects.toMatchObject({name:'TimeoutError'})
  await vi.advanceTimersByTimeAsync(34000)
  await done
  expect(read).toHaveBeenCalledTimes(2)
})
it('respects later shared cooldowns without starting another simultaneous request',async()=>{
  const read=vi.fn().mockRejectedValueOnce({status:429,retryAfter:8}).mockResolvedValueOnce('ok')
  let until=0
  const result=runAnnualRead(new AbortController().signal,read,{wait:()=>Math.max(0,until-Date.now())})
  await vi.advanceTimersByTimeAsync(2000)
  until=Date.now()+9000
  await vi.advanceTimersByTimeAsync(8900)
  expect(read).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(200)
  await expect(result).resolves.toBe('ok')
})

it('resumes once after a server cooldown longer than the original read window',async()=>{
  const read=vi.fn().mockRejectedValueOnce({status:429,retryAfter:'41'}).mockResolvedValueOnce('ok')
  const result=expect(runAnnualRead(new AbortController().signal,read)).resolves.toBe('ok')
  await vi.advanceTimersByTimeAsync(40999)
  expect(read).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(20)
  await result
})
it('resumes when connectivity returns and never retries after an access loss',async()=>{
  const online=vi.spyOn(navigator,'onLine','get').mockReturnValue(false)
  try{
    const read=vi.fn().mockRejectedValueOnce({status:503})
    let valid=true
    const result=expect(runAnnualRead(new AbortController().signal,read,{valid:()=>valid})).rejects.toMatchObject({name:'AbortError'})
    await vi.advanceTimersByTimeAsync(10)
    expect(read).not.toHaveBeenCalled()
    online.mockReturnValue(true)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(10)
    expect(read).toHaveBeenCalledOnce()
    valid=false
    await vi.advanceTimersByTimeAsync(6000)
    await result
    expect(read).toHaveBeenCalledOnce()
  }finally{online.mockRestore()}
})

import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {BroadcastSharePreview} from './BroadcastSharePreview'
const url='https://www.alive.org.tw/video/Ab_012-xyzQ'
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()})
const show=(revision=1,dirty=false)=> <BroadcastSharePreview url={url} revision={String(revision)} dirty={dirty} locale="en"/>
it('checks anonymous title and decoded public image before marking scheduled auto previews ready',async()=>{
 const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{title:'Saved service title'}})))
 vi.stubGlobal('fetch',fetcher);render(show(1,true))
 const image=await screen.findByRole('img',{name:'Saved service title'})
 expect(screen.queryByText('Public preview is ready.')).toBeNull()
 expect(screen.getByText('Unsaved changes are not included in this preview.')).toBeVisible()
 expect(fetcher).toHaveBeenCalledWith('https://www.alive.org.tw/api/video-previews/Ab_012-xyzQ',expect.objectContaining({credentials:'omit',redirect:'error',cache:'no-store'}))
 expect(image).toHaveAttribute('crossorigin','anonymous')
 expect(image).toHaveAttribute('src','https://www.alive.org.tw/api/video-previews/Ab_012-xyzQ/cover')
 fireEvent.load(image);expect(screen.getByText('Public preview is ready.')).toBeVisible()
})
it('does not call an untrusted or malformed URL',()=>{
 const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher)
 render(<BroadcastSharePreview url="https://untrusted.invalid/video/Ab_012-xyzQ" revision="1" dirty={false} locale="en"/>)
 expect(fetcher).not.toHaveBeenCalled()
 expect(screen.queryByText('Public preview is ready.')).toBeNull()
})
it('keeps image failure distinct from successful title lookup and permits retry',async()=>{
 const fetcher=vi.fn().mockImplementation(()=>Promise.resolve(new Response(JSON.stringify({data:{title:'Saved title'}}))))
 vi.stubGlobal('fetch',fetcher);render(show())
 fireEvent.error(await screen.findByRole('img',{name:'Saved title'}))
 expect(screen.getByText('The public image is not ready.')).toBeVisible()
 expect(screen.queryByText('Public preview is ready.')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Check again'}));await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2))
})
it.each([404,503])('does not report HTTP %s as ready',async status=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{}',{status})));render(show())
 await screen.findByText(status===404?'This preview is not public yet. You can copy the link for later.':'Could not verify the public preview. Try again.')
 expect(screen.queryByRole('img')).toBeNull()
})
it('rejects malformed title payloads',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{title:''}}))));render(show())
 await screen.findByText('Could not verify the public preview. Try again.')
})
it('aborts an old recording lookup and rejects a late result',async()=>{
 let resolve!:(response:Response)=>void
 const fetcher=vi.fn().mockReturnValueOnce(new Promise(done=>{resolve=done})).mockResolvedValue(new Response(JSON.stringify({data:{title:'B'}})))
 vi.stubGlobal('fetch',fetcher);const {rerender}=render(show())
 const signal=fetcher.mock.calls[0][1].signal
 rerender(<BroadcastSharePreview url="https://www.alive.org.tw/video/Bb_012-xyzQ" revision="1" dirty={false} locale="en"/>)
 expect(signal.aborted).toBe(true)
 await screen.findByRole('img',{name:'B'})
 await act(async()=>resolve(new Response(JSON.stringify({data:{title:'A'}}))))
 expect(screen.queryByRole('img',{name:'A'})).toBeNull()
})
it('clears previously ready content when the saved revision becomes unavailable',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({data:{title:'Saved title'}}))).mockResolvedValue(new Response('{}',{status:404}))
 vi.stubGlobal('fetch',fetcher);const {rerender}=render(show())
 fireEvent.load(await screen.findByRole('img',{name:'Saved title'}));rerender(show(2))
 expect(screen.queryByText('Public preview is ready.')).toBeNull()
 await screen.findByText('This preview is not public yet. You can copy the link for later.')
 expect(screen.queryByRole('img')).toBeNull()
})
it('bounds a stalled request without affecting share controls',async()=>{
 vi.useFakeTimers();vi.stubGlobal('fetch',vi.fn().mockReturnValue(new Promise(()=>{})));render(show())
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(screen.getByText('Could not verify the public preview. Try again.')).toBeVisible()
})

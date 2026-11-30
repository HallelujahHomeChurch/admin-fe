import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {MemoryRouter} from 'react-router-dom'
import type {StudioBroadcast} from '@hallelujahhomechurch/hhc-web-client'
import {StudioEventSource} from './StudioEventSource'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const source={id:'s1',name:'Main',configured:true,revision:3,inputBusy:false,targetRecordingId:null}
const studio={sourceId:'s1',mode:'scheduled',broadcast:{recordingId:'r1',revision:2,binding:null}} as StudioBroadcast
const api={listStudioSources:vi.fn(),prepareStudioSource:vi.fn(),revealStudioSourceKey:vi.fn()}
const changed=vi.fn().mockResolvedValue(undefined),dirty=vi.fn()
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');vi.clearAllMocks();api.listStudioSources.mockResolvedValue([source]);vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:write']}} as unknown as ReturnType<typeof useAuth>)})
function view(value=studio,disabled=false){return <MemoryRouter><LocaleProvider><StudioEventSource studio={value} disabled={disabled} onChanged={changed} onDirtyChange={dirty}>{({controls,sourceNotices})=><>{controls}{sourceNotices}</>}</StudioEventSource></LocaleProvider></MemoryRouter>}
it('keeps the uncertain preparation retry after a successful revision poll',async()=>{api.prepareStudioSource.mockRejectedValueOnce(new Error('lost')).mockResolvedValue(source);const ui=render(view());fireEvent.click(await screen.findByRole('button',{name:'Prepare stream'}));await screen.findByRole('alert');ui.rerender(view({...studio,broadcast:{...studio.broadcast,revision:3}}));await waitFor(()=>expect(api.listStudioSources).toHaveBeenCalledTimes(2));fireEvent.click(screen.getByRole('button',{name:'Reload'}));await waitFor(()=>expect(api.prepareStudioSource).toHaveBeenCalledTimes(2));expect(api.prepareStudioSource.mock.calls[0].slice(0,2)).toEqual(api.prepareStudioSource.mock.calls[1].slice(0,2))})
it('does not infer idle or media signal from a failed source read',async()=>{api.listStudioSources.mockRejectedValue(new Error('unavailable'));render(view());await screen.findByText('Receiving status unavailable');expect(screen.queryByText('No signal')).toBeNull();expect(screen.getByRole('button',{name:'Prepare stream'})).toBeDisabled()})
it('shows a prepared reservation without claiming received media',async()=>{api.listStudioSources.mockResolvedValue([{...source,targetRecordingId:'r1'}]);render(view());await screen.findByRole('button',{name:'Stream key: Main'});expect(screen.queryByText('Receiving')).toBeNull();expect(screen.queryByRole('button',{name:'Prepare stream'})).toBeNull()})

it('blocks preparation while a key disclosure is pending',async()=>{
 api.revealStudioSourceKey.mockImplementation(()=>new Promise(()=>{}));render(view());await screen.findByRole('button',{name:'Stream key: Main'});fireEvent.click(screen.getByRole('button',{name:'Copy'}));await waitFor(()=>expect(screen.getByRole('button',{name:'Prepare stream'})).toBeDisabled());fireEvent.click(screen.getByRole('button',{name:'Prepare stream'}));expect(api.prepareStudioSource).not.toHaveBeenCalled();
})

it('reports an occupied previous input and clears it after a fresh source read',async()=>{
 const onInputBusy=vi.fn();api.listStudioSources.mockResolvedValueOnce([{...source,inputBusy:true}]).mockResolvedValue([source]);
 const renderSource=(revision:number)=><MemoryRouter><LocaleProvider><StudioEventSource studio={{...studio,broadcast:{...studio.broadcast,revision}}} disabled={false} onChanged={changed} onDirtyChange={dirty} onInputBusy={onInputBusy}>{({controls,sourceNotices})=><>{controls}{sourceNotices}</>}</StudioEventSource></LocaleProvider></MemoryRouter>;
 const ui=render(renderSource(2));await waitFor(()=>expect(onInputBusy).toHaveBeenLastCalledWith(true));expect(screen.getByRole('button',{name:'Prepare stream'})).toBeDisabled();
 ui.rerender(renderSource(3));await waitFor(()=>expect(onInputBusy).toHaveBeenLastCalledWith(false));expect(screen.getByRole('button',{name:'Prepare stream'})).toBeEnabled();
})

it('does not reload the key controls for an unchanged binding returned by polling',async()=>{
 const bound={...studio,broadcast:{...studio.broadcast,binding:{captureId:'capture',epoch:1,actorId:'staff'}}}
 const ui=render(view(bound));await screen.findByRole('button',{name:'Stream key: Main'})
 ui.rerender(view({...bound,broadcast:{...bound.broadcast,binding:{...bound.broadcast.binding}}}))
 expect(api.listStudioSources).toHaveBeenCalledOnce()
})

it('keeps background refresh status out of the key controls layout',async()=>{
 const ui=render(view());const key=await screen.findByRole('button',{name:'Stream key: Main'})
 const buttons=screen.getAllByRole('button').slice()
 api.listStudioSources.mockImplementationOnce(()=>new Promise(()=>{}))
 ui.rerender(view({...studio,broadcast:{...studio.broadcast,revision:3}}))
 await waitFor(()=>expect(api.listStudioSources).toHaveBeenCalledTimes(2))
 expect(screen.getByRole('button',{name:'Stream key: Main'})).toBe(key)
 expect(screen.getAllByRole('button')).toEqual(buttons)
 expect(screen.getByRole('status')).toHaveClass('sr-only')
 expect(screen.getByRole('button',{name:'Prepare stream'})).toBeDisabled()
})
it('uses only the key selector label for visible initial loading',()=>{
 api.listStudioSources.mockImplementationOnce(()=>new Promise(()=>{}))
 render(view())
 expect(screen.getByRole('button',{name:'Stream key: Loading…'})).toBeInTheDocument()
 expect(screen.getByRole('status')).toHaveClass('sr-only')
})

it('allows a read-only OBS source retry without enabling preparation',async()=>{
 api.listStudioSources.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([source])
 render(view(studio,true))
 await screen.findByText('Receiving status unavailable')
 const retry=screen.getByRole('button',{name:'Reload'})
 expect(retry).toBeEnabled()
 fireEvent.click(retry)
 await screen.findByRole('button',{name:'Stream key: Main'})
 expect(screen.getByRole('button',{name:'Prepare stream'})).toBeDisabled()
 expect(api.prepareStudioSource).not.toHaveBeenCalled()
})

import {render,screen,waitFor} from '@testing-library/react'
import {expect,it,vi} from 'vitest'
import type {BroadcastView} from '@hallelujahhomechurch/hhc-web-client'
import {BroadcastThumbnailField} from './BroadcastThumbnailField'
vi.mock('../../auth/auth-context',()=>({useAuth:()=>({cmsApi:{}})}))
vi.mock('../../preferences/locale-context',()=>({useLocale:()=>({locale:'en'})}))
vi.mock('./RecordingCoverUploadField',()=>({RecordingCoverUploadField:()=>null}))
vi.mock('./LiveCoverSettingsEditor',()=>({LiveCoverPreview:()=> <span>Ready preview</span>}))
it('picks up readiness for the original selection without making it dirty',async()=>{
 const initial={selection:{mode:'custom',uploadId:'image'},coverState:'pending'} as BroadcastView['cover']
 const onDraftChange=vi.fn(),api={} as Parameters<typeof BroadcastThumbnailField>[0]['api']
 const {rerender}=render(<BroadcastThumbnailField recordingId="r1" initial={initial} api={api} disabled={false} onDraftChange={onDraftChange}/> )
 await waitFor(()=>expect(onDraftChange).toHaveBeenLastCalledWith({selection:initial.selection,changed:false,blocked:false}))
 expect(screen.queryByText('Ready preview')).toBeNull()
 rerender(<BroadcastThumbnailField recordingId="r1" initial={{...initial,coverState:'ready'}} api={api} disabled={false} onDraftChange={onDraftChange}/> )
 expect(await screen.findByText('Ready preview')).toBeInTheDocument()
 expect(onDraftChange).toHaveBeenLastCalledWith({selection:initial.selection,changed:false,blocked:false})
})

import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {RecordingComments} from './RecordingComments'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const item={comment:{id:'c1',displayName:'Member',text:'Hello',createdAt:'2026-10-15T10:00:00Z',revision:2},reports:1,reasons:['Spam']}
const api={listRecordingModeration:vi.fn(),moderateRecordingComments:vi.fn()}
function show(write=true){vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:write?['cms:recordings:read','cms:recordings:write']:['cms:recordings:read']}} as unknown as ReturnType<typeof useAuth>);render(<LocaleProvider><RecordingComments recordingId="r1"/></LocaleProvider>)}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');vi.resetAllMocks();api.listRecordingModeration.mockResolvedValue({revision:1,commentsEnabled:true,items:[item]})})
it('refreshes the authoritative revision before retrying failed moderation',async()=>{
 api.moderateRecordingComments.mockRejectedValueOnce(Error('Conflict')).mockResolvedValue({})
 show();fireEvent.click(await screen.findByRole('button',{name:'Hide'}));await screen.findByRole('alert');expect(screen.getByRole('button',{name:'Hide'})).toBeDisabled()
 api.listRecordingModeration.mockResolvedValue({revision:1,commentsEnabled:true,items:[{...item,comment:{...item.comment,revision:3}}]})
 fireEvent.click(screen.getByRole('button',{name:'Reload'}));await waitFor(()=>expect(screen.getByRole('button',{name:'Hide'})).not.toBeDisabled());fireEvent.click(screen.getByRole('button',{name:'Hide'}))
 await waitFor(()=>expect(api.moderateRecordingComments).toHaveBeenLastCalledWith('r1',{operation:'hide',commentId:'c1',expectedRevision:3}))
})
it('keeps moderation controls unavailable to read-only staff',async()=>{show(false);await screen.findByText('Hello');expect(screen.queryByRole('button',{name:'Hide'})).toBeNull();expect(screen.queryByRole('button',{name:'Turn off comments'})).toBeNull()})

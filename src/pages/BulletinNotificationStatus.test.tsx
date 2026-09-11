import {render,screen,waitFor} from '@testing-library/react'
import {expect,it,vi} from 'vitest'
import {useAuth} from '../auth/auth-context'
import {LocaleProvider} from '../preferences/locale-context'
import {BulletinNotificationStatus} from './BulletinNotificationStatus'
vi.mock('../auth/auth-context',()=>({useAuth:vi.fn()}))
it('shows independent channels from the exact issue and does not infer a missing push as sent',async()=>{
 const list=vi.fn().mockResolvedValue({items:[{id:'email1',channel:'email',status:'completed',source:{kind:'bulletin',issueId:'issue1',notificationGeneration:2},deliverySummary:{sent:4,failed:1,suppressed:2}}],total:1})
 vi.mocked(useAuth).mockReturnValue({cmsApi:{listCampaigns:list},profile:{permissions:['cms:read']}} as never)
 document.cookie='hhc_admin_locale=en; path=/'
 render(<LocaleProvider><BulletinNotificationStatus issueId="issue1" version={2} pending={false}/></LocaleProvider>)
 await waitFor(()=>expect(list).toHaveBeenCalledWith(1,20,'',expect.any(AbortSignal),'issue1'))
 expect(await screen.findByText('completed')).toBeVisible()
 expect(screen.getByText('Not queued')).toBeVisible()
 expect(screen.getByText('4 / 1 / 2')).toBeVisible()
})

import {render,screen,waitFor,within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {beforeEach,expect,it,vi} from 'vitest'
import {LocaleProvider} from '../../preferences/locale-context'
import {useAuth} from '../../auth/auth-context'
import {PublicationJourneyPanel} from './PublicationJourneyPanel'
import {source,target} from './simplified-publication-fixtures'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
beforeEach(()=>sessionStorage.clear())
it.each([true,false])('offers a separately confirmed active takeover on the Simplified surface only with qualified evidence (%s)',async qualified=>{
 const user=userEvent.setup()
 const active={...target,layout:qualified?target.layout:{...target.layout!,status:'failed' as const},derivedPublication:{...target.derivedPublication!,status:'processing' as const,errorCode:'' as const}}
 const recover=vi.fn().mockRejectedValue(new TypeError('unknown')),get=vi.fn().mockImplementation(async selector=>selector.contentLocale==='zh-Hant'?source:active),refresh=vi.fn()
 vi.mocked(useAuth).mockReturnValue({profile:{id:'actor',permissions:['cms:bulletins:publish']},cmsApi:{onlineBulletins:{getOnlineBulletinState:get,recoverSimplifiedOnlineBulletinPublication:recover}}} as never)
 render(<LocaleProvider><PublicationJourneyPanel state={active} showRecovery onRefresh={refresh}/></LocaleProvider>)
 await waitFor(()=>expect(get).toHaveBeenCalledTimes(1))
 if(!qualified){expect(screen.queryByRole('button',{name:'Check current publication evidence'})).not.toBeInTheDocument();expect(recover).not.toHaveBeenCalled();return}
 await user.click(await screen.findByRole('button',{name:'Check current publication evidence'}))
 const dialog=await screen.findByRole('dialog')
 expect(within(dialog).getByText(/supersedes ongoing automatic publication authority/)).toBeVisible()
 await user.click(within(dialog).getByRole('button',{name:'Publish this saved Simplified draft'}))
 await waitFor(()=>expect(recover).toHaveBeenCalledTimes(1))
 expect(get).toHaveBeenCalledTimes(3);expect(refresh).not.toHaveBeenCalled()
})
it.each(['draft','unpublished'] as const)('keeps PDF availability independent from a permitted saved online recovery (%s)',async pdfStatus=>{
 const user=userEvent.setup()
 const onlineSource={...source,pdfStatus},recover=vi.fn().mockRejectedValue(new TypeError('unknown')),get=vi.fn().mockImplementation(async selector=>selector.contentLocale==='zh-Hant'?onlineSource:target)
 vi.mocked(useAuth).mockReturnValue({profile:{id:'actor',permissions:['cms:bulletins:publish']},cmsApi:{onlineBulletins:{getOnlineBulletinState:get,recoverSimplifiedOnlineBulletinPublication:recover}}} as never)
 render(<LocaleProvider><PublicationJourneyPanel state={target} showRecovery/></LocaleProvider>)
 await waitFor(()=>expect(within(screen.getByTestId('journey-pdf')).getByText('Unavailable')).toBeVisible())
 expect(within(screen.getByTestId('journey-traditional')).getByText('Available · v6')).toBeVisible()
 await user.click(screen.getByRole('button',{name:'Check current publication evidence'}))
 await user.click(await screen.findByRole('button',{name:'Publish this saved Simplified draft'}))
 await waitFor(()=>expect(recover).toHaveBeenCalledTimes(1))
 expect(get).toHaveBeenCalledTimes(3)
 expect(screen.queryByText('Evidence changed. Refresh and review the current versions before confirming.')).not.toBeInTheDocument()
})

import {render,screen,within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {beforeEach,expect,it,vi} from 'vitest'
import {LocaleProvider} from '../../preferences/locale-context'
import {QualifiedSimplifiedPublicationRecovery} from './QualifiedSimplifiedPublicationRecovery'
import {source,target} from './simplified-publication-fixtures'
const recover=vi.fn(),get=vi.fn(),refresh=vi.fn()
function show(state=target,traditional=source,canPublish=true,actor='actor'){return render(<LocaleProvider><QualifiedSimplifiedPublicationRecovery accountId={actor} state={state} source={traditional} canPublish={canPublish} showNewOperation api={{recoverSimplifiedOnlineBulletinPublication:recover,getOnlineBulletinState:get}} onRefresh={refresh}/></LocaleProvider>)}
async function confirm(){await userEvent.click(screen.getByRole('button',{name:'Check current publication evidence'}));await userEvent.click(await screen.findByRole('button',{name:'Publish this saved Simplified draft'}))}
beforeEach(()=>{sessionStorage.clear();recover.mockReset();get.mockReset();refresh.mockReset();get.mockImplementation(async selector=>structuredClone(selector.contentLocale==='zh-Hant'?source:target))})
it('requires a fresh bounded read and separate confirmation; stores the exact request before POST',async()=>{
 recover.mockImplementation(async(_edition,_version,_input,key)=>{expect(Object.values(sessionStorage).join('')).toContain(key);throw new TypeError('lost response')})
 show();expect(recover).not.toHaveBeenCalled();await confirm()
 expect(get).toHaveBeenCalledTimes(2)
 expect(recover.mock.calls[0]?.slice(0,3)).toEqual([{issueId:'issue',series:'general',contentLocale:'zh-Hans'},9,{canonicalVersion:12,targetDocumentId:target.documentId,source:{documentId:source.documentId,revision:6,contentHash:'a'.repeat(64),onlineVersion:8},publicationOperationId:target.derivedPublication!.operationId,revision:4,layoutValidationHash:'b'.repeat(64)}])
 await screen.findByText(/publication result is unknown/)
})
it('reconciles original bytes after source change, no Local and capability off without a fresh CAS read',async()=>{
 recover.mockRejectedValue(new TypeError('lost response'))
 const first=show();await confirm();const original=recover.mock.calls[0]!.slice(0,4);first.unmount();get.mockClear()
 show({...target,local:null,version:15,capabilities:undefined},{...source,publishedRevision:7})
 await userEvent.click(screen.getByRole('button',{name:'Confirm previous Simplified operation result'}))
 expect(recover.mock.calls[1]!.slice(0,4)).toEqual(original)
 expect(get).not.toHaveBeenCalled()
})
it.each([false,undefined])('never starts a new request with capability %s',cap=>{
 show({...target,capabilities:cap===undefined?undefined:{explicitOnlinePublication:true,qualifiedDraftRecovery:false,simplifiedPublicationRecovery:cap}})
 expect(screen.queryByRole('button',{name:'Check current publication evidence'})).not.toBeInTheDocument()
 expect(recover).not.toHaveBeenCalled()
})
it('does not POST if proof changes during the fresh read',async()=>{
 get.mockImplementation(async selector=>selector.contentLocale==='zh-Hant'?source:{...target,version:10})
 show();await userEvent.click(screen.getByRole('button',{name:'Check current publication evidence'}))
 await screen.findByText(/Evidence changed/)
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();expect(recover).not.toHaveBeenCalled();expect(sessionStorage.length).toBe(0)
})
it('rejects fresh-read layout identity drift even when version and final proof remain the same',async()=>{
 get.mockImplementation(async selector=>selector.contentLocale==='zh-Hant'?source:{...target,layout:{...target.layout!,id:'other-layout'}})
 show();await userEvent.click(screen.getByRole('button',{name:'Check current publication evidence'}))
 await screen.findByText(/Evidence changed/)
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();expect(recover).not.toHaveBeenCalled();expect(sessionStorage.length).toBe(0)
})
it.each(['layout job','layout revision','conversion job','operation job','operation revision'] as const)('closes confirmation when %s changes without a version change',async kind=>{
 const view=show();await userEvent.click(screen.getByRole('button',{name:'Check current publication evidence'}));await screen.findByRole('dialog')
 const changed=kind==='layout job'?{...target,layout:{...target.layout!,id:'other-layout'}}:kind==='layout revision'?{...target,layout:{...target.layout!,resultRevision:3}}:kind==='conversion job'?{...target,conversion:{...target.conversion!,id:'other-conversion'}}:kind==='operation job'?{...target,derivedPublication:{...target.derivedPublication!,conversionJobId:'other-conversion'}}:{...target,derivedPublication:{...target.derivedPublication!,resultRevision:3}}
 view.rerender(<LocaleProvider><QualifiedSimplifiedPublicationRecovery accountId="actor" state={changed} source={source} canPublish showNewOperation api={{recoverSimplifiedOnlineBulletinPublication:recover,getOnlineBulletinState:get}} onRefresh={refresh}/></LocaleProvider>)
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();expect(recover).not.toHaveBeenCalled()
})
it('closes stale confirmation and fences permission and actor changes',async()=>{
 const view=show();await userEvent.click(screen.getByRole('button',{name:'Check current publication evidence'}));await screen.findByRole('dialog')
 view.rerender(<LocaleProvider><QualifiedSimplifiedPublicationRecovery accountId="other" state={target} source={source} canPublish={false} showNewOperation api={{recoverSimplifiedOnlineBulletinPublication:recover,getOnlineBulletinState:get}} onRefresh={refresh}/></LocaleProvider>)
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();expect(recover).not.toHaveBeenCalled()
})
it('uses the keyboard confirmation action without publishing on Escape',async()=>{
 show();await userEvent.click(screen.getByRole('button',{name:'Check current publication evidence'}));await screen.findByRole('dialog');await userEvent.keyboard('{Escape}')
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();expect(recover).not.toHaveBeenCalled()
 expect(within(document.body).getByRole('button',{name:'Check current publication evidence'})).toBeEnabled()
})
it('shows the exact historical receipt and creates no duplicate operation on repeated confirmation',async()=>{
 recover.mockImplementation(async(_edition,version,input,key)=>({replayed:false,receipt:{id:'44444444-4444-4444-8444-444444444444',authorizationId:'55555555-5555-4555-8555-555555555555',operationKey:key,documentId:input.targetDocumentId,canonicalVersion:input.canonicalVersion,onlineVersion:version,revision:input.revision,layoutValidationHash:input.layoutValidationHash,publicationOperationId:input.publicationOperationId,source:input.source,outcome:'published',createdAt:'2026-11-14T10:00:00Z'},publication:{documentId:input.targetDocumentId,revision:input.revision,version:version+1}}))
 show();await confirm();await screen.findByText(/original publication receipt is confirmed/)
 expect(screen.queryByText('44444444-4444-4444-8444-444444444444')).not.toBeInTheDocument()
 expect(recover).toHaveBeenCalledTimes(1)
 expect(screen.queryByRole('button',{name:'Confirm previous Simplified operation result'})).not.toBeInTheDocument()
 expect(refresh).toHaveBeenCalledTimes(1)
 expect(Object.values(sessionStorage).join('')).not.toContain('33333333')
})
it.each(['CAS','typed blocker'])('allows a separate fresh confirmation and new key after a definitive zero-effect %s rejection',async kind=>{
 const {HhcWebApiError}=await import('@hallelujahhomechurch/hhc-web-client')
 recover.mockRejectedValueOnce(kind==='CAS'?new HhcWebApiError(412,'precondition_failed','stale'):new HhcWebApiError(409,'recovery_blocked','blocked',undefined,undefined,false,undefined,undefined,['layout_not_ready'])).mockRejectedValueOnce(new TypeError('unknown'))
 show();await confirm()
 await userEvent.click(await screen.findByRole('button',{name:'Check current publication evidence'}));await userEvent.click(await screen.findByRole('button',{name:'Publish this saved Simplified draft'}))
 expect(recover).toHaveBeenCalledTimes(2)
 expect(recover.mock.calls[1]![3]).not.toBe(recover.mock.calls[0]![3])
 expect(get).toHaveBeenCalledTimes(4)
})
it.each(['read','write','publish'])('requires publish scope for a new saved-proof action (%s)',scope=>{
 show(target,source,scope==='publish')
 expect(screen.queryByRole('button',{name:'Check current publication evidence'})!==null).toBe(scope==='publish')
 expect(recover).not.toHaveBeenCalled()
})
it.each(['read','write'])('requires current publish scope before original request reconciliation (%s)',async()=>{
 recover.mockRejectedValue(new TypeError('unknown'))
 const first=show();await confirm();first.unmount()
 show(target,source,false)
 expect(screen.queryByRole('button',{name:'Confirm previous Simplified operation result'})).not.toBeInTheDocument()
 expect(recover).toHaveBeenCalledTimes(1)
})
it.each(['draft','unpublished'] as const)('allows a separate human grant from exact Hant online Published while the PDF is %s',async pdfStatus=>{
 const onlineSource={...source,pdfStatus}
 get.mockImplementation(async selector=>structuredClone(selector.contentLocale==='zh-Hant'?onlineSource:target))
 recover.mockRejectedValue(new TypeError('unknown'))
 show(target,onlineSource)
 await confirm()
 expect(recover).toHaveBeenCalledTimes(1)
 expect(get).toHaveBeenCalledTimes(2)
 expect(recover.mock.calls[0]![2].source).toEqual({documentId:source.documentId,revision:6,contentHash:'a'.repeat(64),onlineVersion:8})
})

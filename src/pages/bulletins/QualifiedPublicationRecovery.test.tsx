import {act,render,screen,waitFor,within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {beforeEach,expect,it,vi} from 'vitest'
import {HhcWebApiError,type OnlineBulletinState,type OnlineBulletinRecoveryResult} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {QualifiedPublicationRecovery} from './QualifiedPublicationRecovery'
import {publicationRecoveryScope,publicationRecoveryViewScope,recoveryStorageKey} from './publication-recovery'
const hash='a'.repeat(64)
const state:OnlineBulletinState={issueId:'issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:4,canonicalMetadata:{title:'Weekly',subtitle:'',issueNumber:1747,date:'2026-11-15'},pdfStatus:'published',documentId:'document',version:7,draftStatus:'ready',baseRevision:2,incomingRevision:null,publishedRevision:null,publishedMetadata:null,metadataSyncPending:false,confirmed:false,extraction:null,layout:{id:'layout',status:'ready',attempts:1,errorCode:''},capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:true},local:{revision:2,reviewIssues:[],document:{issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:hash,sourcePageCount:4,components:[],pages:[],layoutManifest:{templateVersion:'v1',rendererVersion:'v11',rendererArtifactSha256:hash,layoutValidationHash:hash,assets:[],pages:[]}}}}
const recover=vi.fn(),getState=vi.fn(),refresh=vi.fn(),review=vi.fn()
function mount(next=state,accountId='account',disabled=false,canPublish=true,showNewOperation=true){
 return render(<LocaleProvider><QualifiedPublicationRecovery accountId={accountId} state={next} canPublish={canPublish} showNewOperation={showNewOperation} disabled={disabled} api={{recoverOnlineBulletinPublication:recover,getOnlineBulletinState:getState}} onRefresh={refresh} onReview={review}/></LocaleProvider>)
}
function result(key:string,replayed=false):OnlineBulletinRecoveryResult{return {receipt:{id:'10000000-0000-4000-8000-000000000001',operationKey:key,documentId:'document',revision:2,canonicalVersion:4,onlineVersion:7,layoutValidationHash:hash,outcome:'published',createdAt:'2026-11-13T12:00:00Z'},publication:{documentId:'document',revision:2,version:9},replayed}}
async function confirm(){await userEvent.click(screen.getByRole('button',{name:'Publish qualified saved draft'}));await userEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Publish this saved draft'}))}
beforeEach(()=>{sessionStorage.clear();recover.mockReset();getState.mockReset();getState.mockResolvedValue(structuredClone(state));refresh.mockReset();review.mockReset();document.cookie='hhc_admin_locale=en; Path=/'})
it.each([false,undefined])('never offers recovery when capability is %s',enabled=>{
 mount({...state,capabilities:enabled===undefined?undefined:{explicitOnlinePublication:true,qualifiedDraftRecovery:enabled}})
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(recover).not.toHaveBeenCalled()
})
it('persists only scoped request metadata before POST and replays an uncertain result unchanged after re-entry',async()=>{
 recover.mockImplementationOnce(async(_edition,_version,_input,key)=>{expect(Object.values(sessionStorage).join('')).toContain(key);expect(Object.values(sessionStorage).join('')).not.toContain('Weekly');throw new TypeError('network')})
 const first=mount();await confirm()
 await screen.findByText('The recovery result is unknown. Check it with the same request before starting another publication.')
 const original=recover.mock.calls[0]!
 expect(original.slice(0,3)).toEqual([{issueId:'issue',series:'general',contentLocale:'zh-Hant'},7,{canonicalVersion:4,revision:2,layoutValidationHash:hash}])
 expect(original[3]).toMatch(/^[a-f0-9-]{36}$/)
 expect(Object.values(sessionStorage).join('')).toContain(original[3])
 first.unmount();recover.mockImplementationOnce(async()=>result(original[3],true));mount()
 await userEvent.click(screen.getByRole('button',{name:'Confirm previous operation result'}))
 await screen.findByText('The original receipt was returned. It does not publish again or prove the online edition is currently available.')
 expect(recover.mock.calls[1]!.slice(0,4)).toEqual(original.slice(0,4))
 expect(refresh).toHaveBeenCalledTimes(1)
 expect(screen.queryByText('Online reading: Published')).not.toBeInTheDocument()
})
it.each(['withdrawal','source','canonical','revision','document','history','no_local'])('reconciles the original complete request after %s changes without authorizing the current draft',async(change)=>{
 recover.mockRejectedValueOnce(new TypeError('network'))
 const first=mount();await confirm();await screen.findByText(/result is unknown/);first.unmount()
 const original=recover.mock.calls[0]!
 const next=change==='withdrawal'?{...state,pdfStatus:'unpublished' as const,version:9}:change==='canonical'?{...state,canonicalVersion:5}:change==='document'?{...state,documentId:'new-document',version:1}:change==='source'?{...state,local:{...state.local!,document:{...state.local!.document,sourceAssetChecksum:'b'.repeat(64)}}}:change==='revision'?{...state,local:{...state.local!,revision:3}}:change==='no_local'?{...state,local:null,layout:null,documentId:'',version:0,pdfStatus:'unpublished' as const}:state
 recover.mockImplementationOnce(async()=>result(original[3],true))
 mount(next,'account',change==='history')
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(recover).toHaveBeenCalledTimes(1)
 expect(screen.getByText(/may complete that earlier confirmed operation/)).toBeVisible()
 await userEvent.click(screen.getByRole('button',{name:'Confirm previous operation result'}))
 await screen.findByText(/original receipt was returned/)
 expect(recover.mock.calls[1]!.slice(0,4)).toEqual(original.slice(0,4))
 expect(refresh).toHaveBeenCalledTimes(1)
 expect(screen.queryByText(/Online reading: Published/)).not.toBeInTheDocument()
})
it('rejects a receipt for a different document without presenting success',async()=>{
 recover.mockImplementationOnce(async(_edition,_version,_input,key)=>({...result(key),receipt:{...result(key).receipt,documentId:'different'}}))
 mount();await confirm();await screen.findByText(/response does not match/)
 expect(refresh).not.toHaveBeenCalled()
 expect(screen.queryByText(/publication receipt was recorded/)).not.toBeInTheDocument()
})
it('maps producer blockers to review without retrying or creating another request',async()=>{
 recover.mockRejectedValueOnce(new HhcWebApiError(409,'recovery_blocked','not ready',undefined,undefined,false,undefined,['semantic_proof_missing','layout_not_ready']))
 mount();await confirm()
 await screen.findByText('The saved draft lacks qualified semantic proof.')
 expect(screen.getByText('The exact saved draft does not have a ready layout.')).toBeVisible()
 expect(recover).toHaveBeenCalledTimes(1)
 await userEvent.click(screen.getByRole('button',{name:'Review the saved draft'}))
 expect(review).toHaveBeenCalledTimes(1)
 expect(recover).toHaveBeenCalledTimes(1)
})
it('keeps account and issue pending metadata isolated',async()=>{
 recover.mockRejectedValueOnce(new TypeError('network'))
 const first=mount();await confirm();await screen.findByText(/result is unknown/);first.unmount()
 mount({...state,issueId:'different-issue'},'different-account')
 expect(screen.queryByRole('button',{name:'Confirm previous operation result'})).not.toBeInTheDocument()
 expect(recover).toHaveBeenCalledTimes(1)
})

it.each(['account','issue','source','permission','capability'])('fences a late response after same-mounted %s changes',async(change)=>{
 let finish:(value:OnlineBulletinRecoveryResult)=>void=()=>{throw new Error('not started')}
 recover.mockImplementationOnce(()=>new Promise<OnlineBulletinRecoveryResult>(resolve=>{finish=resolve}))
 const view=mount();await confirm();const key=recover.mock.calls[0]![3]
 const next=change==='source'?{...state,local:{...state.local!,revision:3,document:{...state.local!.document,sourceAssetChecksum:'b'.repeat(64)}}}:change==='issue'?{...state,issueId:'other-issue'}:change==='capability'?{...state,capabilities:{...state.capabilities!,qualifiedDraftRecovery:false}}:state
 view.rerender(<LocaleProvider><QualifiedPublicationRecovery accountId={change==='account'?'other-account':'account'} state={next} canPublish={change!=='permission'} showNewOperation api={{recoverOnlineBulletinPublication:recover,getOnlineBulletinState:getState}} onRefresh={refresh}/></LocaleProvider>)
 await act(async()=>finish(result(key)))
 expect(refresh).not.toHaveBeenCalled()
 expect(screen.queryByText(/publication receipt was recorded/)).not.toBeInTheDocument()
 expect(Object.values(sessionStorage).join('')).toContain(key)
})
it('retains an immutable late result across a CAS-only refresh without applying it as current availability',async()=>{
 let finish!:(value:OnlineBulletinRecoveryResult)=>void
 recover.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
 const view=mount();await confirm();const key=recover.mock.calls[0]![3]
 const withdrawn={...state,version:9,publishedRevision:null}
 getState.mockResolvedValue(withdrawn)
 view.rerender(<LocaleProvider><QualifiedPublicationRecovery accountId="account" state={withdrawn} canPublish showNewOperation api={{recoverOnlineBulletinPublication:recover,getOnlineBulletinState:getState}} onRefresh={refresh}/></LocaleProvider>)
 await act(async()=>finish({...result(key),publication:{...result(key).publication,version:8}}))
 expect(refresh).toHaveBeenCalledTimes(1)
 expect(screen.getByText(/publication receipt was recorded/)).toBeVisible()
 expect(screen.getByText(/Current availability is shown by the refreshed channel status/)).toBeVisible()
 expect(sessionStorage.length).toBe(0)
 expect(recover).toHaveBeenCalledTimes(1)
})
it.each(['replayed','version_string','version_lower','receipt_id'])('keeps the original request pending for malformed success %s',async(kind)=>{
 recover.mockImplementationOnce(async(_edition,_version,_input,key)=>{
  const value=result(key)
  return kind==='replayed'?{...value,replayed:undefined}:kind==='version_string'?{...value,publication:{...value.publication,version:'9'}}:kind==='version_lower'?{...value,publication:{...value.publication,version:6}}:{...value,receipt:{...value.receipt,id:42}}
 })
 mount();await confirm();await screen.findByText(/response does not match/)
 expect(Object.values(sessionStorage).join('')).toContain(recover.mock.calls[0]![3])
 expect(refresh).not.toHaveBeenCalled()
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
})

it('keeps the original request unknown and closed when receipt lookup meets stale source proof',async()=>{
 recover.mockRejectedValueOnce(new TypeError('network'))
 const first=mount();await confirm();await screen.findByText(/result is unknown/);first.unmount()
 const original=recover.mock.calls[0]!
 recover.mockRejectedValueOnce(new HhcWebApiError(409,'recovery_blocked','not ready',undefined,undefined,false,undefined,['source_changed']))
 mount({...state,canonicalVersion:6,version:10,local:{...state.local!,revision:4}})
 await userEvent.click(screen.getByRole('button',{name:'Confirm previous operation result'}))
 await screen.findByText('The source changed. Refresh and review the current source.')
 expect(recover.mock.calls[1]!.slice(0,4)).toEqual(original.slice(0,4))
 expect(Object.values(sessionStorage).join('')).toContain(original[3])
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Confirm previous operation result'})).toBeEnabled()
 expect(refresh).not.toHaveBeenCalled()
})

it.each(['permission','capability'])('keeps the original operation inaccessible after current %s loss',async(kind)=>{
 recover.mockRejectedValueOnce(new TypeError('network'))
 const first=mount();await confirm();await screen.findByText(/result is unknown/);first.unmount()
 mount(kind==='capability'?{...state,capabilities:{...state.capabilities!,qualifiedDraftRecovery:false}}:state,'account',false,kind!=='permission')
 expect(screen.queryByRole('button',{name:'Confirm previous operation result'})).not.toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(recover).toHaveBeenCalledTimes(1)
 expect(screen.getByText('Recovery is unavailable for this account or producer. Refresh permissions and status.')).toBeVisible()
})

it('does not offer a new recovery when publisher permission is absent even if disabled is false',()=>{
 mount(state,'account',false,false)
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(recover).not.toHaveBeenCalled()
})

it('keeps an original operation pending after a stale CAS response without creating a new operation',async()=>{
 recover.mockRejectedValueOnce(new TypeError('network'))
 const first=mount();await confirm();await screen.findByText(/result is unknown/);first.unmount()
 const original=recover.mock.calls[0]!
 recover.mockRejectedValueOnce(new HhcWebApiError(412,'precondition_failed','stale original CAS'))
 mount({...state,canonicalVersion:6,version:10})
 expect(recover).toHaveBeenCalledTimes(1)
 await userEvent.click(screen.getByRole('button',{name:'Confirm previous operation result'}))
 await screen.findByText(/result is unknown/)
 expect(recover.mock.calls[1]!.slice(0,4)).toEqual(original.slice(0,4))
 expect(Object.values(sessionStorage).join('')).toContain(original[3])
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(refresh).not.toHaveBeenCalled()
})

it('keeps new recovery disabled in historical preview when there is no original request',async()=>{
 mount(state,'account',true)
 const action=screen.getByRole('button',{name:'Publish qualified saved draft'})
 expect(action).toBeDisabled()
 await userEvent.click(action)
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
 expect(recover).not.toHaveBeenCalled()
})

it('uses the default shared panel only to reconcile an original operation, never to promote a new takeover',async()=>{
 const initial=render(<LocaleProvider><QualifiedPublicationRecovery accountId="account" state={state} canPublish api={{recoverOnlineBulletinPublication:recover,getOnlineBulletinState:getState}} onRefresh={refresh}/></LocaleProvider>)
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 initial.unmount()
 recover.mockRejectedValueOnce(new TypeError('network'))
 const first=mount();await confirm();await screen.findByText(/result is unknown/);first.unmount()
 mount({...state,local:null},'account',true,true,false)
 expect(screen.getByRole('button',{name:'Confirm previous operation result'})).toBeEnabled()
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(recover).toHaveBeenCalledTimes(1)
})

it('confirms an old receipt then requires a fresh same-version snapshot and a separate new confirmation for online-only withdrawal',async()=>{
 recover.mockRejectedValueOnce(new TypeError('network'))
 const first=mount();await confirm();await screen.findByText(/result is unknown/);first.unmount()
 const original=recover.mock.calls[0]!
 const current={...state,version:10,pdfStatus:'published' as const,publishedRevision:null}
 let resolveFresh:(value:OnlineBulletinState)=>void=()=>{throw new Error('fresh read not started')}
 getState.mockImplementationOnce(()=>new Promise<OnlineBulletinState>(resolve=>{resolveFresh=resolve}))
 recover.mockImplementationOnce(async()=>result(original[3],true))
 mount(current)
 await userEvent.click(screen.getByRole('button',{name:'Confirm previous operation result'}))
 await screen.findByText(/original receipt was returned/)
 expect(getState).toHaveBeenCalledWith({issueId:'issue',series:'general',contentLocale:'zh-Hant'},expect.any(AbortSignal))
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(recover).toHaveBeenCalledTimes(2)
 await act(async()=>resolveFresh(structuredClone(current)))
 expect(await screen.findByRole('button',{name:'Publish qualified saved draft'})).toBeEnabled()
 expect(screen.queryByText('10000000-0000-4000-8000-000000000001')).not.toBeInTheDocument()
 expect(sessionStorage.length).toBe(0)
 expect(recover).toHaveBeenCalledTimes(2)
 recover.mockRejectedValueOnce(new TypeError('new response lost'))
 await confirm()
 expect(recover).toHaveBeenCalledTimes(3)
 expect(recover.mock.calls[1]!.slice(0,4)).toEqual(original.slice(0,4))
 expect(recover.mock.calls[2]!.slice(0,3)).toEqual([{issueId:'issue',series:'general',contentLocale:'zh-Hant'},10,{canonicalVersion:4,revision:2,layoutValidationHash:hash}])
 expect(recover.mock.calls[2]![3]).not.toBe(original[3])
})

it('keeps a known historical receipt separate from a failed current refresh and permits an explicit refresh retry',async()=>{
 recover.mockRejectedValueOnce(new TypeError('network'))
 const first=mount();await confirm();await screen.findByText(/result is unknown/);first.unmount()
 const original=recover.mock.calls[0]!,current={...state,version:10}
 recover.mockImplementationOnce(async()=>result(original[3],true))
 getState.mockRejectedValueOnce(new TypeError('current read failed'))
 getState.mockResolvedValueOnce(structuredClone(current))
 mount(current)
 await userEvent.click(screen.getByRole('button',{name:'Confirm previous operation result'}))
 await screen.findByText(/Current draft status could not be refreshed/)
 expect(screen.getByText(/original receipt was returned/)).toBeVisible()
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(recover).toHaveBeenCalledTimes(2)
 await userEvent.click(screen.getByRole('button',{name:'Refresh status'}))
 expect(await screen.findByRole('button',{name:'Publish qualified saved draft'})).toBeEnabled()
 expect(recover).toHaveBeenCalledTimes(2)
})

it.each(['wrong_issue','older_version','capability_off'])('keeps a separate new operation closed after a %s current snapshot',async(kind)=>{
 recover.mockRejectedValueOnce(new TypeError('network'))
 const first=mount();await confirm();await screen.findByText(/result is unknown/);first.unmount()
 const original=recover.mock.calls[0]!,current={...state,version:10}
 const fresh=kind==='wrong_issue'?{...current,issueId:'other'}:kind==='older_version'?{...current,version:9}:{...current,capabilities:{...current.capabilities!,qualifiedDraftRecovery:false}}
 recover.mockImplementationOnce(async()=>result(original[3],true));getState.mockResolvedValueOnce(fresh)
 mount(current)
 await userEvent.click(screen.getByRole('button',{name:'Confirm previous operation result'}))
 await screen.findByText(/original receipt was returned/)
 await waitFor(()=>expect(screen.getByRole('button',{name:'Refresh status'})).toBeEnabled())
 expect(getState).toHaveBeenCalledTimes(1)
 expect(recover).toHaveBeenCalledTimes(2)
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(sessionStorage.length).toBe(0)
})

it('does not treat an empty stored operation as permission to begin another recovery',()=>{
 sessionStorage.setItem(recoveryStorageKey('account','issue'),'')
 mount()
 expect(screen.getByText(/saved operation metadata cannot be verified/)).toBeVisible()
 expect(screen.queryByRole('button',{name:'Confirm previous operation result'})).not.toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(recover).not.toHaveBeenCalled()
})

it('preserves receipt view identity across an online CAS advance while full new-operation scope changes',()=>{
 const advanced={...state,version:state.version+1}
 expect(publicationRecoveryViewScope(advanced)).toBe(publicationRecoveryViewScope(state))
 expect(publicationRecoveryScope(advanced)).not.toBe(publicationRecoveryScope(state))
 expect(publicationRecoveryViewScope({...advanced,documentId:'other'})).not.toBe(publicationRecoveryViewScope(state))
})
it('closes a captured new-operation confirmation when only the online CAS advances',async()=>{
 const view=mount()
 await userEvent.click(screen.getByRole('button',{name:'Publish qualified saved draft'}))
 expect(screen.getByRole('dialog')).toBeVisible()
 view.rerender(<LocaleProvider><QualifiedPublicationRecovery accountId="account" state={{...state,version:8}} canPublish showNewOperation api={{recoverOnlineBulletinPublication:recover,getOnlineBulletinState:getState}} onRefresh={refresh}/></LocaleProvider>)
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
 expect(recover).not.toHaveBeenCalled()
})

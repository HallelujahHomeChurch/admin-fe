import {act,render,screen,within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {beforeEach,expect,it,vi} from 'vitest'
import {HhcWebApiError,type OnlineBulletinState,type OnlineBulletinRecoveryResult} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {QualifiedPublicationRecovery} from './QualifiedPublicationRecovery'
const hash='a'.repeat(64)
const state:OnlineBulletinState={issueId:'issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:4,canonicalMetadata:{title:'Weekly',subtitle:'',issueNumber:1747,date:'2026-11-15'},pdfStatus:'published',documentId:'document',version:7,draftStatus:'ready',baseRevision:2,incomingRevision:null,publishedRevision:null,publishedMetadata:null,metadataSyncPending:false,confirmed:false,extraction:null,layout:{id:'layout',status:'ready',attempts:1,errorCode:''},capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:true},local:{revision:2,reviewIssues:[],document:{issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:hash,sourcePageCount:4,components:[],pages:[],layoutManifest:{templateVersion:'v1',rendererVersion:'v11',rendererArtifactSha256:hash,layoutValidationHash:hash,assets:[],pages:[]}}}}
const recover=vi.fn(),refresh=vi.fn(),review=vi.fn()
function mount(next=state,accountId='account'){
 return render(<LocaleProvider><QualifiedPublicationRecovery accountId={accountId} state={next} api={{recoverOnlineBulletinPublication:recover}} onRefresh={refresh} onReview={review}/></LocaleProvider>)
}
function result(key:string,replayed=false):OnlineBulletinRecoveryResult{return {receipt:{id:'10000000-0000-4000-8000-000000000001',operationKey:key,documentId:'document',revision:2,canonicalVersion:4,onlineVersion:7,layoutValidationHash:hash,outcome:'published',createdAt:'2026-11-13T12:00:00Z'},publication:{documentId:'document',revision:2,version:9},replayed}}
async function confirm(){await userEvent.click(screen.getByRole('button',{name:'Publish qualified saved draft'}));await userEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Publish this saved draft'}))}
beforeEach(()=>{sessionStorage.clear();recover.mockReset();refresh.mockReset();review.mockReset();document.cookie='hhc_admin_locale=en; Path=/'})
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
 await userEvent.click(screen.getByRole('button',{name:'Check previous recovery result'}))
 await screen.findByText('The original receipt was returned. It does not publish again or prove the online edition is currently available.')
 expect(recover.mock.calls[1]!.slice(0,4)).toEqual(original.slice(0,4))
 expect(refresh).toHaveBeenCalledTimes(1)
 expect(screen.queryByText('Online reading: Published')).not.toBeInTheDocument()
})
it('does not let a pending request authorize a changed source or revision',async()=>{
 recover.mockRejectedValueOnce(new TypeError('network'))
 const first=mount();await confirm();await screen.findByText(/result is unknown/);first.unmount()
 mount({...state,local:{...state.local!,revision:3,document:{...state.local!.document,sourceAssetChecksum:'b'.repeat(64)}}})
 expect(screen.getByText(/belongs to different source or draft versions/)).toBeVisible()
 expect(screen.queryByRole('button',{name:'Check previous recovery result'})).not.toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
 expect(recover).toHaveBeenCalledTimes(1)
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
 expect(screen.queryByRole('button',{name:'Check previous recovery result'})).not.toBeInTheDocument()
 expect(recover).toHaveBeenCalledTimes(1)
})

it.each(['account','issue','source'])('fences a late response after same-mounted %s changes',async(change)=>{
 let finish:(value:OnlineBulletinRecoveryResult)=>void=()=>{throw new Error('not started')}
 recover.mockImplementationOnce(()=>new Promise<OnlineBulletinRecoveryResult>(resolve=>{finish=resolve}))
 const view=mount();await confirm();const key=recover.mock.calls[0]![3]
 const next=change==='source'?{...state,local:{...state.local!,revision:3,document:{...state.local!.document,sourceAssetChecksum:'b'.repeat(64)}}}:change==='issue'?{...state,issueId:'other-issue'}:state
 view.rerender(<LocaleProvider><QualifiedPublicationRecovery accountId={change==='account'?'other-account':'account'} state={next} api={{recoverOnlineBulletinPublication:recover}} onRefresh={refresh}/></LocaleProvider>)
 await act(async()=>finish(result(key)))
 expect(refresh).not.toHaveBeenCalled()
 expect(screen.queryByText(/publication receipt was recorded/)).not.toBeInTheDocument()
 expect(Object.values(sessionStorage).join('')).toContain(key)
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

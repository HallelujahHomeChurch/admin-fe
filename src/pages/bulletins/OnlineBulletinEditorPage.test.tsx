import {render,screen,fireEvent,waitFor,within} from '@testing-library/react'
import {beforeEach,describe,it,expect,vi} from 'vitest'
import {createMemoryRouter,RouterProvider,Link} from 'react-router-dom'
import {BULLETIN_RENDERER_V1_DIGEST} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {OnlineBulletinEditorPage} from './OnlineBulletinEditorPage'
import {newBlock} from './online-content'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
vi.mock('./BulletinPagePreview',()=>({BulletinPagePreview:()=> <div>Shared preview</div>}))
const block=newBlock();block.sentences[0]!.spans[0]!.text='Original paragraph'
const state:OnlineBulletinState={issueId:'issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:5,canonicalMetadata:{title:'Weekly',subtitle:'',issueNumber:1740,date:'2026-10-01'},pdfStatus:'published',documentId:'document',version:3,draftStatus:'ready',baseRevision:1,incomingRevision:2,publishedRevision:null,publishedMetadata:null,metadataSyncPending:false,confirmed:false,extraction:null,layout:{id:'job',status:'ready',attempts:1,errorCode:''},local:{revision:1,reviewIssues:[],document:{issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:1,components:[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}}],pages:[{id:'p',width:600,height:800}],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:BULLETIN_RENDERER_V1_DIGEST,layoutValidationHash:'b'.repeat(64),assets:[],pages:[{pageId:'p',slots:[]}]}}}}
const api={getOnlineBulletinState:vi.fn(),saveOnlineBulletinDraft:vi.fn(),getOnlineBulletinComparison:vi.fn(),confirmOnlineBulletin:vi.fn(),publishOnlineBulletin:vi.fn(),getOnlineBulletinSourcePDF:vi.fn(),listOnlineBulletinRevisions:vi.fn(),getOnlineBulletinRevision:vi.fn(),restoreOnlineBulletinRevision:vi.fn()}
function renderPage(){const router=createMemoryRouter([{path:'/content/bulletins/:issueId/online/:series/:contentLocale',element:<LocaleProvider><Link to="/other">Other page</Link><OnlineBulletinEditorPage/></LocaleProvider>},{path:'/other',element:<h1>Other</h1>}],{initialEntries:['/content/bulletins/issue/online/general/zh-Hant']});render(<RouterProvider router={router}/>);return router}
beforeEach(()=>{vi.resetAllMocks();localStorage.clear();api.getOnlineBulletinState.mockResolvedValue(structuredClone(state));api.getOnlineBulletinComparison.mockResolvedValue({documentId:'document',version:3,canonicalVersion:5,baseRevision:1,localRevision:1,incomingRevision:2,units:[]});api.listOnlineBulletinRevisions.mockResolvedValue({items:[],nextBefore:null});vi.mocked(useAuth).mockReturnValue({profile:{id:'admin',permissions:['cms:bulletins:read','cms:bulletins:write','cms:bulletins:publish']},cmsApi:{onlineBulletins:api}} as never)})
describe('online bulletin editor',()=>{
  it('does not close revision history after a failed restore',async()=>{
    api.listOnlineBulletinRevisions.mockResolvedValue({items:[{revision:1,createdAt:'2026-10-01'}],nextBefore:null})
    api.restoreOnlineBulletinRevision.mockRejectedValue({status:503})
    renderPage();await screen.findByDisplayValue('Original paragraph')
    fireEvent.click(screen.getByRole('button',{name:'Revision history'}))
    const dialog=await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button',{name:'Restore as new draft'}))
    await waitFor(()=>expect(api.restoreOnlineBulletinRevision).toHaveBeenCalled())
    await screen.findByText('The operation failed. Your edits are retained; check the current status before retrying.')
    await waitFor(()=>expect(screen.getByRole('dialog')).toBeVisible())
  })
  it('requires explicit mapping when a removed sentence has new candidates',async()=>{
    const next=structuredClone(state);next.confirmed=true;next.publishedRevision=1
    const old=structuredClone(next.local!.document)
    const body=old.components[0]!
    if(body.type!=='bodySection')throw new Error('invalid test fixture')
    body.bodySection.blocks[0]!.sentences[0]!.id='old-anchor'
    api.getOnlineBulletinState.mockResolvedValue(next)
    api.getOnlineBulletinRevision.mockResolvedValue({document:old})
    api.publishOnlineBulletin.mockRejectedValue({status:503})
    renderPage();await screen.findByDisplayValue('Original paragraph')
    fireEvent.click(screen.getByRole('button',{name:'Publish online'}))
    const dialog=await screen.findByRole('alertdialog')
    const select=await within(dialog).findByRole('combobox')
    expect(within(dialog).getByRole('button',{name:'Publish online'})).toBeDisabled()
    fireEvent.change(select,{target:{value:'removed'}})
    fireEvent.click(within(dialog).getByRole('button',{name:'Publish online'}))
    await waitFor(()=>expect(api.publishOnlineBulletin).toHaveBeenCalledWith(expect.anything(),3,expect.objectContaining({mappings:[{fromSentenceId:'old-anchor',status:'removed',toSentenceIds:[]}]}),expect.any(AbortSignal)))
  })
  it('offers three modes, explicit save, and protects dirty navigation and conflict input',async()=>{
    api.saveOnlineBulletinDraft.mockRejectedValue({status:409})
    const router=renderPage()
    await screen.findByDisplayValue('Original paragraph')
    expect(screen.getByRole('tab',{name:'Content editing'})).toBeVisible()
    expect(screen.getByRole('tab',{name:'Issue review'})).toBeVisible()
    expect(screen.getByRole('tab',{name:'Compare new version'})).toBeVisible()
    fireEvent.change(screen.getByDisplayValue('Original paragraph'),{target:{value:'My correction'}})
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'Save draft'}))
    await screen.findByText('Another change was saved. Your edits are retained. Compare with the latest version before saving.')
    expect(screen.getByDisplayValue('My correction')).toBeVisible()
    fireEvent.click(screen.getByRole('link',{name:'Other page'}))
    await screen.findByRole('alertdialog')
    expect(router.state.location.pathname).toContain('/online/')
  })
  it('requires exact saved validation and confirmation before publication',async()=>{
    renderPage()
    await screen.findByDisplayValue('Original paragraph')
    expect(screen.getByRole('button',{name:'Publish online'})).toBeDisabled()
    fireEvent.click(screen.getByRole('tab',{name:'Issue review'}))
    fireEvent.click(screen.getByRole('button',{name:'Confirm reviewed version'}))
    await waitFor(()=>expect(api.confirmOnlineBulletin).toHaveBeenCalledWith(expect.objectContaining({issueId:'issue'}),3,{canonicalVersion:5,revision:1,pageCount:1,layoutValidationHash:'b'.repeat(64),acceptedIssues:[]},expect.any(AbortSignal)))
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })
  it('keeps publication confirmation open on failure',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),confirmed:true})
    api.publishOnlineBulletin.mockRejectedValue({status:503})
    renderPage()
    await screen.findByDisplayValue('Original paragraph')
    fireEvent.click(screen.getByRole('button',{name:'Publish online'}))
    const dialog=await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button',{name:'Publish online'}))
    await within(dialog).findByText('The operation failed. Your edits are retained; check the current status before retrying.')
    expect(screen.getByRole('alertdialog')).toBeVisible()
  })
})

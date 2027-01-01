import userEvent from '@testing-library/user-event'
import {target as savedRecoveryTarget} from './simplified-publication-fixtures'
import {act,render,screen,fireEvent,waitFor,within} from '@testing-library/react'
import type {PropsWithChildren} from 'react'
import {beforeEach,describe,it,expect,vi} from 'vitest'
import {createMemoryRouter,RouterProvider,Link} from 'react-router-dom'
import {ToastProvider,BULLETIN_RENDERER_V1_DIGEST} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {OnlineBulletinEditorPage} from './OnlineBulletinEditorPage'
import {newBlock} from './online-content'
import {textEditor,findTextEditor,replaceEditorText} from './rich-text-test-utils'
import {capturePublicationRecovery,storePublicationRecovery} from './publication-recovery'
import {writeOnlineRecovery} from '../../lib/online-bulletin-recovery'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
vi.mock('./BulletinPagePreview',()=>({BulletinPagePreview:({selectedSentence,selectedBlock,sourcePageRequest}:{selectedSentence?:string;selectedBlock?:string;sourcePageRequest?:{page:number}})=> <div data-selected-sentence={selectedSentence} data-selected-block={selectedBlock} data-source-page={sourcePageRequest?.page}>Shared preview</div>}))
Element.prototype.scrollIntoView=vi.fn()
const block=newBlock();block.sentences[0]!.spans[0]!.text='Original paragraph'
// This legacy manual fixture predates automatic publication; modern authority tests set issue 1740 explicitly.
const state:OnlineBulletinState={issueId:'issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:5,canonicalMetadata:{title:'Weekly',subtitle:'',issueNumber:1738,date:'2026-10-01'},pdfStatus:'published',documentId:'document',version:3,draftStatus:'ready',baseRevision:1,incomingRevision:2,publishedRevision:null,publishedMetadata:null,metadataSyncPending:false,confirmed:false,extraction:null,layout:{id:'job',status:'ready',attempts:1,errorCode:''},local:{revision:1,reviewIssues:[],document:{issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:1,components:[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}}],pages:[{id:'p',width:600,height:800}],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:BULLETIN_RENDERER_V1_DIGEST,layoutValidationHash:'b'.repeat(64),assets:[],pages:[{pageId:'p',slots:[]}]}}}}
const getBulletin=vi.fn()
const api={recoverSimplifiedOnlineBulletinPublication:vi.fn(),recoverOnlineBulletinPublication:vi.fn(),startOnlineBulletinConversion:vi.fn(),startOnlineBulletinExtraction:vi.fn(),getOnlineBulletinState:vi.fn(),saveOnlineBulletinDraft:vi.fn(),getOnlineBulletinComparison:vi.fn(),confirmOnlineBulletin:vi.fn(),publishOnlineBulletin:vi.fn(),getOnlineBulletinSourcePDF:vi.fn(),listOnlineBulletinRevisions:vi.fn(),getOnlineBulletinRevision:vi.fn(),restoreOnlineBulletinRevision:vi.fn()}
function EditorProviders({children}:PropsWithChildren){
  return <LocaleProvider><ToastProvider dismissLabel="Close">{children}</ToastProvider></LocaleProvider>
}
function renderPage(){const router=createMemoryRouter([{path:'/content/bulletins/:issueId/online/:series/:contentLocale',element:<EditorProviders><Link to="/other">Other page</Link><OnlineBulletinEditorPage/></EditorProviders>},{path:'/content/bulletins/:issueId',element:<h1>Bulletin details</h1>},{path:'/other',element:<h1>Other</h1>}],{initialEntries:['/content/bulletins/issue/online/general/zh-Hant']});render(<RouterProvider router={router}/>);return router}
async function openEditing(){fireEvent.click(await screen.findByRole('tab',{name:'Content'}));fireEvent.click(await screen.findByRole('button',{name:'Content editing'}));return findTextEditor('Original paragraph')}
// A refresh can replace the button while the dialog or toolbar is visible.
// Re-query on each attempt and keep the click outside the retried assertion.
async function clickReady(name:string,dialog?:'dialog'|'alertdialog'){
  const button=await waitFor(()=>{
    const scope=dialog?within(screen.getByRole(dialog)):screen
    const action=scope.getByRole('button',{name})
    expect(action).toBeEnabled()
    return action
  })
  await act(async () => { fireEvent.click(button) })
}
beforeEach(()=>{vi.resetAllMocks();getBulletin.mockResolvedValue({id:'issue',issueNumber:1747,version:5,publicationOutcome:{status:'draft',availability:{pdf:false,traditional:false,simplified:false},current:{pdf:false,traditional:false,simplified:false}}});localStorage.clear();sessionStorage.clear();api.getOnlineBulletinState.mockResolvedValue(structuredClone(state));api.getOnlineBulletinComparison.mockResolvedValue({documentId:'document',version:3,canonicalVersion:5,baseRevision:1,localRevision:1,incomingRevision:2,units:[]});api.listOnlineBulletinRevisions.mockResolvedValue({items:[],nextBefore:null});api.getOnlineBulletinRevision.mockResolvedValue({documentId:state.documentId,revision:1,document:structuredClone(state.local!.document),canonicalMetadata:state.canonicalMetadata,reviewIssues:[],createdBy:'test',createdAt:'2026-11-13T00:00:00Z'});vi.mocked(useAuth).mockReturnValue({profile:{id:'admin',permissions:['cms:bulletins:read','cms:bulletins:write','cms:bulletins:publish']},cmsApi:{onlineBulletins:api,getBulletin}} as never)})
describe('online bulletin editor',()=>{
  it.each([true,false])('requires explicit confirmation for a pending replacement PDF with automatic publication %s',async autoPublish=>{
    const source={...structuredClone(state),publishedRevision:1,canonicalMetadata:{...state.canonicalMetadata,issueNumber:1754},automation:{autoPublish,summary:'',changeKind:'',update:null}}
    api.getOnlineBulletinState.mockResolvedValue(source)
    renderPage()
    const more=(await screen.findByText('More actions')).closest('details')!
    more.open=true;fireEvent(more,new Event('toggle'))
    fireEvent.click(await within(more).findByRole('button',{name:autoPublish?'Switch to draft extraction':'Reprocess and update from PDF'}))
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:autoPublish?'Switch to draft extraction':'Confirm update'}))
    await waitFor(()=>expect(api.startOnlineBulletinExtraction).toHaveBeenCalledWith({issueId:'issue',series:'general',contentLocale:'zh-Hant'},3,{canonicalVersion:5,retry:false,autoPublish:!autoPublish,notifySubscribers:false},expect.any(AbortSignal)))
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
  })

  it('keeps published historical failures out of the content workspace and offers no duplicate publish',async()=>{
    const published={...structuredClone(state),incomingRevision:null,publishedRevision:1,confirmed:true,canonicalMetadata:{...state.canonicalMetadata,issueNumber:1747},automation:{autoPublish:false,summary:'',changeKind:'',update:null},extraction:{id:'historical-extraction',status:'failed',attempts:1,errorCode:'source_publication_changed'}}
    getBulletin.mockResolvedValue({id:'issue',version:5,publicationOutcome:{status:'published',availability:{pdf:true,traditional:true,simplified:true},current:{pdf:true,traditional:false,simplified:false}}})
    api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve({...published,contentLocale:edition.contentLocale}))
    renderPage()
    expect(await screen.findByRole('article')).toHaveTextContent('Original paragraph')
    expect(screen.getByText('Version 1',{selector:'dd'})).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Publish online'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Update Traditional online edition'})).not.toBeInTheDocument()
    expect(screen.getByRole('link',{name:'View member edition'})).toBeVisible()
    expect(screen.queryByText(/source_publication_changed|historical-extraction/)).not.toBeInTheDocument()
    expect(screen.queryByRole('tab',{name:'Issue review'})).not.toBeInTheDocument()
    expect(screen.getByText('More actions').closest('details')).not.toHaveAttribute('open')
    expect(screen.queryByText(/Member edition updated to version/i)).not.toBeInTheDocument()
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
  })

  it.each([
    {rendererVersion:'v12',write:true,incoming:null,available:true},
    {rendererVersion:'v13',write:true,incoming:null,available:false},
    {rendererVersion:'v12',write:false,incoming:null,available:false},
    {rendererVersion:'v12',write:true,incoming:2,available:false},
  ] as const)('offers a draft-only manual rebuild for a published older layout ($rendererVersion, write=$write, incoming=$incoming)',async({rendererVersion,write,incoming,available})=>{
    const published=structuredClone(state)
    published.incomingRevision=incoming
    vi.mocked(useAuth).mockReturnValue({profile:{id:'admin',permissions:write?['cms:bulletins:read','cms:bulletins:write']:['cms:bulletins:read']},cmsApi:{onlineBulletins:api,getBulletin}} as never)
    published.publishedRevision=published.local!.revision
    published.confirmed=true
    published.canonicalMetadata.issueNumber=1750
    published.local!.document.layoutManifest.rendererVersion=rendererVersion
    published.automation={autoPublish:true,changeKind:'',summary:'',update:null}
    api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve({...published,contentLocale:edition.contentLocale}))
    renderPage()
    await screen.findByRole('link',{name:'View member edition'})
    const more=screen.getByText('More actions').closest('details')!
    more.open=true;fireEvent(more,new Event('toggle'))
    const button=within(more).queryByRole('button',{name:'Extract current PDF'})
    if(!available){
      expect(button).not.toBeInTheDocument()
      return
    }
    expect(button).toBeEnabled()
    fireEvent.click(button!)
    await waitFor(()=>expect(api.startOnlineBulletinExtraction).toHaveBeenCalledWith({issueId:'issue',series:'general',contentLocale:'zh-Hant'},published.version,
      {canonicalVersion:published.canonicalVersion,retry:false,autoPublish:false,notifySubscribers:false},expect.any(AbortSignal)))
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
  })

  it('keeps a section edit private until the saved revision is explicitly published',async()=>{
    const current=structuredClone(state)
    current.incomingRevision=null
    current.publishedRevision=1
    current.confirmed=true
    api.getOnlineBulletinState.mockImplementation(async edition=>({...structuredClone(current),contentLocale:edition.contentLocale}))
    api.saveOnlineBulletinDraft.mockImplementation(async (_edition,_version,input)=>{
      current.version++
      current.local={...current.local!,revision:2,document:{...current.local!.document,components:input.components}}
      current.confirmed=false
      return {documentId:current.documentId,version:current.version,revision:2,layoutJobId:'layout'}
    })
    api.confirmOnlineBulletin.mockImplementation(async()=>{current.confirmed=true;current.version++})
    api.publishOnlineBulletin.mockImplementation(async()=>{current.publishedRevision=2;current.version++})
    renderPage()
    await replaceEditorText(await openEditing(),'Corrected paragraph')
    fireEvent.click(screen.getByRole('button',{name:'Finish section editing'}))
    expect(screen.getByRole('article')).toHaveTextContent('Corrected paragraph')
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
    const save=screen.getByRole('button',{name:'Save draft'})
    expect(save).toBeVisible()
    fireEvent.click(save)
    const update=await screen.findByRole('button',{name:'Update Traditional online edition'})
    await waitFor(()=>expect(update).toBeEnabled())
    expect(screen.queryByText(/Member edition updated to version/i)).not.toBeInTheDocument()
    expect(screen.getByText('Version 1',{selector:'dd'})).toBeVisible()
    expect(screen.getByText('Version 2 · Saved')).toBeVisible()
    let finishLoading!: () => void
    const loading=new Promise<void>(resolve=>{finishLoading=resolve})
    api.getOnlineBulletinRevision.mockImplementationOnce(async()=>{
      await loading
      return {documentId:current.documentId,revision:1,document:structuredClone(state.local!.document)}
    })
    fireEvent.click(update)
    const dialog=await screen.findByRole('alertdialog')
    expect(within(dialog).getByRole('button',{name:'Publish online'})).toBeDisabled()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
    await act(async()=>{finishLoading();await loading})
    await clickReady('Publish online','alertdialog')
    expect(await screen.findByText('Member edition updated to version 2')).toBeVisible()
    expect(api.publishOnlineBulletin).toHaveBeenCalledTimes(1)
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
  })

  it('keeps edits after a standalone save until a read includes the acknowledged revision',async()=>{
    const old={...structuredClone(state),incomingRevision:null,publishedRevision:1}
    let current=structuredClone(old),behind=true
    api.getOnlineBulletinState.mockImplementation(async()=>structuredClone(behind?old:current))
    api.saveOnlineBulletinDraft.mockImplementation(async(_edition,_version,input)=>{
      current={...current,version:4,local:{...current.local!,revision:2,document:{...current.local!.document,components:input.components}}}
      return {documentId:current.documentId,version:4,revision:2,layoutJobId:'layout'}
    })
    renderPage()
    await replaceEditorText(await openEditing(),'Saved correction')
    fireEvent.click(screen.getByRole('button',{name:'Save draft'}))
    const notice=await screen.findByRole('alert')
    expect(notice).toHaveTextContent('Draft version 2 was saved')
    expect(screen.getByText('Version 2 saved · Checking status')).toBeVisible()
    expect(textEditor('Saved correction')).toBeVisible()
    behind=false
    fireEvent.click(within(notice).getByRole('button'))
    await screen.findByText('Version 2 · Saved')
    expect(screen.getByText('Version 1',{selector:'dd'})).toBeVisible()
    expect(api.saveOnlineBulletinDraft).toHaveBeenCalledTimes(1)
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
  })

  it('prepares new layout evidence before republishing changed metadata',async()=>{
    const draft={...structuredClone(state),incomingRevision:null,publishedRevision:1,metadataSyncPending:true}
    api.getOnlineBulletinState.mockImplementation(async()=>structuredClone(draft))
    api.saveOnlineBulletinDraft.mockImplementation(async()=>{
      draft.version++
      draft.local!.revision=2
      return {documentId:draft.documentId,version:draft.version,revision:2,layoutJobId:'new-layout'}
    })
    renderPage()
    fireEvent.click(await screen.findByRole('button',{name:'Prepare draft with updated details'}))
    await waitFor(()=>expect(screen.getByRole('button',{name:'Update Traditional online edition'})).toBeEnabled())
    expect(api.saveOnlineBulletinDraft).toHaveBeenCalledWith(expect.anything(),3,expect.objectContaining({canonicalVersion:5}),expect.any(AbortSignal))
    expect(screen.getByText('Version 1',{selector:'dd'})).toBeVisible()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })

  it('returns from the compact original to the same unsaved passage',async()=>{
    renderPage()
    const catalog=await screen.findByRole('button',{name:'Bulletin contents'})
    fireEvent.click(catalog)
    expect(catalog).toHaveAttribute('aria-expanded','true')
    fireEvent.click(catalog)
    const editor=await openEditing()
    await replaceEditorText(editor,'Unsaved text to compare')
    editor.focus()
    const text=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT).nextNode()!
    const range=document.createRange()
    range.setStart(text,2)
    range.setEnd(text,6)
    const selection=window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    fireEvent.click(screen.getByRole('button',{name:'Compare original'}))
    expect(editor.closest('[hidden]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button',{name:'Return to section'}))
    expect(editor).toHaveFocus()
    expect(selection.toString()).toBe('save')
    expect(editor).toHaveTextContent('Unsaved text to compare')
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
  })

  it('keeps historical outline and readable text bound to the historical document',async()=>{
    const old=structuredClone(state.local!.document),body=old.components[0]!
    if(body.type!=='bodySection')throw new Error('fixture')
    body.bodySection.title.sentences[0]!.spans[0]!.text='Historical title'
    body.bodySection.blocks[0]!.sentences[0]!.spans[0]!.text='Historical paragraph'
    api.listOnlineBulletinRevisions.mockResolvedValue({items:[{revision:1,createdAt:'2026-10-01'}],nextBefore:null})
    api.getOnlineBulletinRevision.mockResolvedValue({documentId:'document',revision:1,document:old,canonicalMetadata:state.canonicalMetadata,reviewIssues:[]})
    renderPage();await screen.findByRole('article')
    const more=screen.getByText('More actions').closest('details')!;more.open=true;fireEvent(more,new Event('toggle'))
    fireEvent.click(screen.getByRole('button',{name:'Revision history'}))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button',{name:'Preview'}))
    await screen.findByRole('button',{name:'Saved layout'})
    fireEvent.click(screen.getByRole('tab',{name:'Content'}))
    expect(screen.getByRole('article')).toHaveTextContent('Historical title')
    expect(screen.getByRole('article')).toHaveTextContent('Historical paragraph')
    expect(screen.getByRole('article')).not.toHaveTextContent('Original paragraph')
    expect(screen.queryByRole('button',{name:'Content editing'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Saved layout'}))
    expect(screen.getByRole('article')).toHaveTextContent('Original paragraph')
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
  })

  it('keeps explicit new-source Simplified generation in More with the exact version fence',async()=>{
    const source={...structuredClone(state),incomingRevision:null,publishedRevision:1,confirmed:true}
    const target={...savedRecoveryTarget,canonicalVersion:5,derivation:{...savedRecoveryTarget.derivation!,stale:true},derivedPublication:{...savedRecoveryTarget.derivedPublication!,sourceCurrent:false}}
    api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve(edition.contentLocale==='zh-Hans'?target:source))
    renderPage();await screen.findByRole('article')
    expect(screen.queryByRole('button',{name:'Sync from Traditional'})).not.toBeInTheDocument()
    const user=userEvent.setup()
    const summary=screen.getByText('More actions')
    const more=summary.closest('details')!
    // Let the native toggle mount the controls and finish the peer read before pressing.
    await user.click(summary)
    expect(more.open).toBe(true)
    const sync=()=>within(more).getByRole('button',{name:'Sync from Traditional'})
    await waitFor(()=>expect(sync()).toBeEnabled())
    await user.click(sync())
    expect(api.startOnlineBulletinConversion).not.toHaveBeenCalled()
    await clickReady('Generate this version','dialog')
    await waitFor(()=>expect(api.startOnlineBulletinConversion).toHaveBeenCalledWith({issueId:'issue',series:'general',contentLocale:'zh-Hans'},9,{canonicalVersion:5,sourceOnlineVersion:3,sourceRevision:1,retry:false},expect.any(AbortSignal)))
    expect(screen.queryByText('source_publication_changed')).not.toBeInTheDocument()
  })

  it('keeps an automatic replacement with a retained ready draft free of manual publication instructions',async()=>{
    const source={...structuredClone(state),incomingRevision:null,confirmed:true,pdfStatus:'draft',canonicalMetadata:{...state.canonicalMetadata,issueNumber:1740},automation:{autoPublish:true,summary:'',changeKind:'',update:null},extraction:{id:'replacement',status:'queued',attempts:0,errorCode:'',resultRevision:null}}
    api.getOnlineBulletinState.mockResolvedValue(source)
    getBulletin.mockResolvedValue({id:'issue',version:5,publicationOutcome:{status:'preparing',availability:{pdf:false,traditional:false,simplified:false},current:{pdf:false,traditional:false,simplified:false}}})
    renderPage();await screen.findByRole('article')
    expect(screen.getByText('Queued')).toBeVisible()
    expect(screen.queryByText('Online conversion is complete. Publish the matching Traditional Chinese PDF before publishing this online version.')).not.toBeInTheDocument()
    expect(within(document.querySelector('.online-editor-header')!).queryByRole('button',{name:'Publish online'})).not.toBeInTheDocument()
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })

  it('retains an authoritative metadata error and action when online polling expires',async()=>{
    vi.useFakeTimers()
    try{
      const pending={...structuredClone(state),incomingRevision:null,automation:{autoPublish:true,summary:'',changeKind:'first',update:{id:'update',status:'planning',attempts:1,errorCode:'',resultRevision:null}}}
      api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve({...pending,contentLocale:edition.contentLocale}))
      getBulletin.mockResolvedValue({id:'issue',version:5,publicationOutcome:{status:'needs_attention',reason:'metadata_mismatch',nextAction:'update_metadata',availability:{pdf:false,traditional:false,simplified:false},current:{pdf:false,traditional:false,simplified:false}}})
      renderPage();await act(async()=>{})
      expect(screen.getByText('The bulletin details do not match the PDF. Please check them.')).toBeVisible()
      await act(()=>vi.advanceTimersByTimeAsync(15*60_000+1))
      expect(screen.getByText('The bulletin details do not match the PDF. Please check them.')).toBeVisible()
      expect(screen.getByRole('link',{name:'Resolve publication issue'})).toHaveAttribute('href','/content/bulletins/issue')
      expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
    }finally{vi.useRealTimers()}
  })

  it('rejects an initial state belonging to a different issue',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),issueId:'different-issue'})
    renderPage()
    await screen.findByRole('alert')
    expect(screen.queryByText(/1738/)).not.toBeInTheDocument()
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })

  it.each(['active','unknown'])('offers explicit Advanced saved-version takeover without a competing ordinary action (%s)',async(authority)=>{
    const source={...structuredClone(state),incomingRevision:null,confirmed:true,canonicalMetadata:{...state.canonicalMetadata,issueNumber:1740},automation:{autoPublish:true,summary:'',changeKind:'first',update:{id:'auto',status:'ready',attempts:1,errorCode:'',resultRevision:1}}}
    api.getOnlineBulletinState.mockResolvedValue(authority==='active'?source:{...source,automation:undefined})
    renderPage()
    const takeover=await screen.findByRole('button',{name:'Review and publish this version myself'})
    expect(screen.queryByRole('button',{name:'Publish online'})).not.toBeInTheDocument()
    fireEvent.click(takeover)
    const dialog=await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/Publishing it replaces pending automatic online publication/)).toBeVisible()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button',{name:'Publish online'}))
    await waitFor(()=>expect(api.publishOnlineBulletin).toHaveBeenCalledWith({issueId:'issue',series:'general',contentLocale:'zh-Hant'},3,{canonicalVersion:5,revision:1,mappings:[]},expect.any(AbortSignal)))
  })
  it('closes an explicit takeover confirmation when the exact online version changes',async()=>{
    let current={...structuredClone(state),incomingRevision:null,confirmed:true,canonicalMetadata:{...state.canonicalMetadata,issueNumber:1740},automation:{autoPublish:true,summary:'',changeKind:'first',update:{id:'auto',status:'planning',attempts:1,errorCode:'',resultRevision:1}}}
    api.getOnlineBulletinState.mockImplementation(async()=>structuredClone(current))
    renderPage()
    fireEvent.click(await screen.findByRole('button',{name:'Review and publish this version myself'}))
    expect(await screen.findByRole('alertdialog')).toBeVisible()
    current={...current,version:4}
    await waitFor(()=>expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),{timeout:4000})
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })
  it('rejects another issue snapshot before exposing advanced publication or restoring its recovery',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),issueId:'other',automation:{autoPublish:true,summary:'',changeKind:'first',update:null}})
    renderPage()
    await waitFor(()=>expect(api.getOnlineBulletinState).toHaveBeenCalled())
    expect(screen.queryByRole('button',{name:'Review and publish this version myself'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Publish online'})).not.toBeInTheDocument()
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
  })
  it('explains a hard metadata blocker and navigates to bulletin details',async()=>{
    const source={...structuredClone(state),incomingRevision:null,local:{...structuredClone(state.local!),reviewIssues:[{code:'canonical_source_mismatch',componentId:'body',sourcePage:1,blocking:true}]}}
    api.getOnlineBulletinState.mockResolvedValue(source)
    const router=renderPage()
    expect(await screen.findByText('Resolve the required corrections first. These cannot be accepted.')).toBeVisible()
    expect(screen.getByRole('button',{name:'Confirm reviewed version'})).toBeDisabled()
    expect(screen.getByRole('button',{name:'Publish online'})).toBeDisabled()
    fireEvent.click(screen.getByRole('button',{name:'Edit bulletin details'}))
    await waitFor(()=>expect(router.state.location.pathname).toBe('/content/bulletins/issue'))
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
  })
  it('distinguishes temporary checkboxes from persisted confirmation and enables publication afterward',async()=>{
    const source={...structuredClone(state),incomingRevision:null,local:{...structuredClone(state.local!),reviewIssues:[{code:'unknown_font_role',componentId:'body',sourcePage:1,blocking:true}]}}
    let confirmed=false
    api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve(edition.contentLocale==='zh-Hans'?{...source,contentLocale:'zh-Hans',local:null}:{...source,confirmed}))
    api.confirmOnlineBulletin.mockImplementation(async()=>{confirmed=true})
    renderPage()
    expect(await screen.findByText('Choices are saved in this browser for this exact version. Confirm the reviewed version to save the completed review to the server.')).toBeVisible()
    fireEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByText('All checks are selected. Confirm this reviewed version to save your decisions.')).toBeVisible()
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
    expect(screen.getByRole('button',{name:'Publish online'})).toBeDisabled()
    fireEvent.click(screen.getByRole('button',{name:'Confirm reviewed version'}))
    expect(await screen.findByText('This saved version has been reviewed.')).toBeVisible()
    expect(screen.getByRole('checkbox')).toBeChecked()
    expect(screen.getByRole('checkbox')).toBeDisabled()
    expect(screen.getByRole('button',{name:'Publish online'})).toBeEnabled()
  })
  it('opens pending checks first with their source page aligned',async()=>{
    const next=structuredClone(state);next.local!.document.sourcePageCount=8
    next.local!.reviewIssues=[{code:'unknown_body_kind',componentId:'body',sourcePage:7,blocking:true}]
    api.getOnlineBulletinState.mockResolvedValue(next)
    renderPage()
    expect(await screen.findByRole('tab',{name:'Issue review'})).toHaveAttribute('aria-selected','true')
    expect(screen.getByText('Shared preview')).toHaveAttribute('data-source-page','7')
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
  })
  it.each(['sentence','block-only'])('aligns an initial %s issue with its affected paragraph, not the earlier article title',async(scope)=>{
    const next=structuredClone(state);next.local!.document.sourcePageCount=8
    const body=next.local!.document.components[0]!
    if(body.type!=='bodySection')throw new Error('fixture')
    body.bodySection.title.sentences[0]={...body.bodySection.title.sentences[0]!,source:{page:1,box:{x:.1,y:.1,width:.8,height:.1}}}
    body.bodySection.blocks[0]!.sentences[0]={...body.bodySection.blocks[0]!.sentences[0]!,source:{page:7,box:{x:.1,y:.1,width:.8,height:.1}}}
    next.local!.reviewIssues=[{code:'unknown_font_role',blockId:block.id,...(scope==='sentence'?{componentId:'body',sentenceId:block.sentences[0]!.id}:{}),blocking:true}]
    api.getOnlineBulletinState.mockResolvedValue(next)
    renderPage()
    expect(await screen.findByRole('tab',{name:'Issue review'})).toHaveAttribute('aria-selected','true')
    expect(screen.getByText('Shared preview')).toHaveAttribute('data-source-page','7')
    expect(screen.getByText('Shared preview')).toHaveAttribute('data-selected-block',block.id)
  })
  it('opens editing for confirmed findings rather than treating them as pending',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),confirmed:true,local:{...structuredClone(state.local!),reviewIssues:[{code:'unknown_font_role',componentId:'body',blocking:true}]}})
    renderPage()
    await openEditing()
    expect(screen.getByRole('tab',{name:'Content'})).toHaveAttribute('aria-selected','true')
    expect(screen.queryByRole('button',{name:/Unresolved conversion checks/})).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:/Review history · 1/})).toBeInTheDocument()
  })
  it('does not invent source correspondence for an unlocated check',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),local:{...structuredClone(state.local!),reviewIssues:[{code:'unmapped_fixed_template',blocking:true}]}})
    renderPage()
    expect(await screen.findByRole('tab',{name:'Issue review'})).toHaveAttribute('aria-selected','true')
    expect(screen.getByText('Shared preview')).not.toHaveAttribute('data-source-page')
  })
  it('keeps the operator in editing after a background job refresh',async()=>{
    const next={...structuredClone(state),local:{...structuredClone(state.local!),reviewIssues:[{code:'unknown_body_kind',componentId:'body',sourcePage:7,blocking:true}]},layout:{id:'job',status:'validating' as const,attempts:1,errorCode:''}}
    next.local.document.sourcePageCount=8
    let finishRefresh:(value:OnlineBulletinState)=>void=()=>{throw new Error('poll not started')}
    let sourceReads=0
    api.getOnlineBulletinState.mockImplementation(edition=>{
      if(edition.contentLocale==='zh-Hans')return Promise.resolve({...structuredClone(state),contentLocale:'zh-Hans',local:null})
      if(++sourceReads===1)return Promise.resolve(next)
      return new Promise<OnlineBulletinState>(resolve=>{finishRefresh=resolve})
    })
    renderPage()
    expect(await screen.findByRole('tab',{name:'Issue review'})).toHaveAttribute('aria-selected','true')
    await waitFor(()=>expect(sourceReads).toBe(2))
    await openEditing()
    await act(async()=>finishRefresh({...next,layout:state.layout}))
    expect(screen.getByRole('tab',{name:'Content'})).toHaveAttribute('aria-selected','true')
    expect(textEditor('Original paragraph')).toBeVisible()
    fireEvent.click(screen.getByRole('tab',{name:'Preview'}))
    expect(screen.getByText('Shared preview')).toHaveAttribute('data-source-page','7')
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
  })
  it.each([
    ['unsupported_source','The PDF could not be parsed'],
    ['source_limit','The PDF exceeds the extraction limits'],
    ['extraction_timeout','Extraction timed out'],
    ['extractor_update_required','The extraction service needs maintenance'],
    ['template_assets_unavailable','The extraction service needs maintenance'],
    ['unexpected_failure','The extraction did not complete'],
  ])('explains a terminal %s failure instead of showing first-use guidance',async(errorCode,message)=>{
    api.getOnlineBulletinState.mockResolvedValue({...state,local:null,incomingRevision:null,layout:null,draftStatus:'extractionFailed',extraction:{id:'failed-job',status:'failed',attempts:3,errorCode}})
    renderPage()
    const alert=await screen.findByRole('alert')
    expect(alert).toHaveTextContent(message)
    expect(screen.queryByText('Extract the uploaded PDF to start editing.')).not.toBeInTheDocument()
    fireEvent.click(within(alert).getByText('Support details'))
    expect(within(alert).getByText('failed-job')).toBeVisible()
    expect(within(alert).getByRole('link',{name:'Check uploaded PDF'})).toHaveAttribute('href','/content/bulletins/issue')
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'Retry'}))
    await waitFor(()=>expect(api.startOnlineBulletinExtraction).toHaveBeenCalledWith({issueId:'issue',series:'general',contentLocale:'zh-Hant'},3,{canonicalVersion:5,retry:true,autoPublish:false,notifySubscribers:false},expect.any(AbortSignal)))
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })
  it('keeps the saved draft editable when a subsequent extraction fails',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),extraction:{id:'failed-job',status:'failed',attempts:3,errorCode:'unsupported_source'}})
    renderPage();await openEditing()
    expect(await screen.findByRole('alert')).toHaveTextContent('The PDF could not be parsed')
    expect(screen.getByText('Your existing draft is unchanged.')).toBeVisible()
    replaceEditorText(textEditor('Original paragraph'),'Retained edit')
    expect(textEditor('Retained edit')).toBeVisible()
    expect(screen.getByRole('button',{name:'Retry'})).toBeDisabled()
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
  })
  it('explains extraction failures to read-only staff without allowing retry',async()=>{
    vi.mocked(useAuth).mockReturnValue({profile:{id:'admin',permissions:['cms:bulletins:read']},cmsApi:{onlineBulletins:api}} as never)
    api.getOnlineBulletinState.mockResolvedValue({...state,local:null,incomingRevision:null,layout:null,draftStatus:'extractionFailed',extraction:{id:'failed-job',status:'failed',attempts:3,errorCode:'unsupported_source'}})
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('The PDF could not be parsed')
    expect(screen.queryByRole('button',{name:'Retry'})).not.toBeInTheDocument()
  })
  it('downloads the version-checked source PDF without starting extraction',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...state,local:null,incomingRevision:null,layout:null,draftStatus:'extractionFailed',extraction:{id:'failed-job',status:'failed',attempts:3,errorCode:'unsupported_source'}})
    api.getOnlineBulletinSourcePDF.mockResolvedValue({bytes:new TextEncoder().encode('%PDF-1.7').buffer,checksum:'a'.repeat(64),canonicalVersion:5})
    const create=vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:source')
    const revoke=vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})
    const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(function(this:HTMLAnchorElement){expect(this.download).toBe('1740-original.pdf');expect(this.href).toBe('blob:source')})
    try{
      renderPage();fireEvent.click(await screen.findByRole('button',{name:'Download original PDF'}))
      await waitFor(()=>expect(click).toHaveBeenCalledOnce())
      expect(api.getOnlineBulletinSourcePDF).toHaveBeenCalledWith({issueId:'issue',series:'general',contentLocale:'zh-Hant'},expect.any(AbortSignal))
      expect(create.mock.calls[0]![0]).toMatchObject({type:'application/pdf',size:8})
      fireEvent.click(screen.getByText('Other page'))
      await screen.findByRole('heading',{name:'Other'})
      expect(revoke).toHaveBeenCalledWith('blob:source')
      expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
    }finally{create.mockRestore();revoke.mockRestore();click.mockRestore()}
  })
  it('does not download a source from a changed canonical version',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...state,local:null,incomingRevision:null,layout:null,draftStatus:'extractionFailed',extraction:{id:'failed-job',status:'failed',attempts:3,errorCode:'unsupported_source'}})
    api.getOnlineBulletinSourcePDF.mockResolvedValue({bytes:new ArrayBuffer(8),checksum:'a'.repeat(64),canonicalVersion:6})
    const create=vi.spyOn(URL,'createObjectURL')
    try{
      renderPage();fireEvent.click(await screen.findByRole('button',{name:'Download original PDF'}))
      expect(await screen.findByText('Unable to download the current PDF. Refresh this page and try again.')).toBeVisible()
      expect(create).not.toHaveBeenCalled()
      expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
    }finally{create.mockRestore()}
  })
  it('labels the retained candidate as previous while a new extraction is running',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),extraction:{id:'new-extraction',status:'parsing',attempts:1,errorCode:''}})
    renderPage();await openEditing()
    expect(screen.getByText('Previous extraction · v2')).toBeVisible()
    expect(screen.queryByText('New extraction ready · v2')).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Review previous extraction'})).toBeVisible()
    expect(screen.queryByRole('button',{name:'Review new extraction'})).not.toBeInTheDocument()
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
  })
  it('locates failed layout findings without letting an administrator waive them',async()=>{
    const next=structuredClone(state)
    next.layout={id:'job',status:'failed',attempts:3,errorCode:'layout_validation_failed',reviewIssues:[{code:'layout_validation_failed',componentId:'body',blockId:block.id,sentenceId:block.sentences[0]!.id,sourcePage:1,blocking:true}]}
    api.getOnlineBulletinState.mockResolvedValue(next)
    renderPage();await openEditing()
    fireEvent.click(screen.queryByRole('tab',{name:'Issue review'})??screen.getByRole('button',{name:/^Review history/}))
    expect(screen.getByRole('button',{name:'Confirm reviewed version'})).toBeDisabled()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button',{name:'Locate content'}))
    await waitFor(()=>expect(textEditor('Original paragraph')).toHaveFocus())
    fireEvent.click(screen.getByRole('tab',{name:'Preview'}))
    expect(screen.getByText('Shared preview')).toHaveAttribute('data-selected-block',block.id)
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
  })
  it('does not offer approval or assume a retry when an older producer omits the job result',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...state,local:null,incomingRevision:null,layout:null,draftStatus:'reviewRequired',extraction:{id:'old-job',status:'review_ready',attempts:1,errorCode:'',reviewIssues:[{code:'unmapped_fixed_template',componentId:'cover',blocking:true}]}})
    renderPage()
    expect(await screen.findByText(/This server has not reported the conversion result/)).toBeVisible()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Extract current PDF'})).toBeDisabled()
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
  })

  it.each([false,true])('recovers a result-less job while preserving existing Local: %s',async hasLocal=>{
    api.getOnlineBulletinState.mockResolvedValue({...state,local:hasLocal?state.local:null,incomingRevision:hasLocal?state.incomingRevision:null,draftStatus:'reviewRequired',layout:null,extraction:{id:'extraction',status:'review_ready',attempts:1,errorCode:'',resultRevision:null,reviewIssues:[{code:'unsupported_body_structure',sourcePage:7,blocking:true},{code:'unmapped_fixed_template',componentId:'cover',blocking:true}]}})
    renderPage()
    const alert=await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Conversion blocked')
    if(!hasLocal)expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByText(/no longer matches the current content/)).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Download original PDF'})).toBeEnabled()
    fireEvent.click(within(alert).getByText('Support details'))
    expect(within(alert).getByText(/The article structure could not be converted/)).toBeVisible()
    expect(within(alert).getByText(/Original PDF 7/)).toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'Retry conversion'}))
    await waitFor(()=>expect(api.startOnlineBulletinExtraction).toHaveBeenCalledWith({issueId:'issue',series:'general',contentLocale:'zh-Hant'},3,{canonicalVersion:5,retry:true,autoPublish:false,notifySubscribers:false},expect.any(AbortSignal)))
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })

  it.each(['v1','v6','v7','v8'] as const)('distinguishes %s incoming findings and reviews the candidate without accepting or saving it',async rendererVersion=>{
    const next=structuredClone(state)
    next.local!.reviewIssues=[{code:'unknown_font_role',componentId:'body',blocking:true}]
    next.extraction={id:'extraction',status:'review_ready',attempts:1,errorCode:'',reviewIssues:[{code:'unknown_source_image',sourcePage:7,blocking:true}]}
    api.getOnlineBulletinState.mockResolvedValue(next)
    const candidate=structuredClone(state.local!.document)
    if(rendererVersion==='v6')Object.assign(candidate.layoutManifest,{rendererVersion,rendererArtifactSha256:'142cdc601bfb33e2715b46efea7823bac8ee89b1b9620f5186599e34a4363d27'})
    if(rendererVersion==='v7')Object.assign(candidate.layoutManifest,{rendererVersion,rendererArtifactSha256:'cc55a5bd97412c64f90205f1cf8d9c27530d9fb2fedf2cd5b2e23a2435152c85'})
    if(rendererVersion==='v8')Object.assign(candidate.layoutManifest,{rendererVersion,rendererArtifactSha256:'646c849b47e87cc3607abccd3e92ad60a432bc55d8b1835f97c5b34ca2793c66'})
    api.getOnlineBulletinRevision.mockResolvedValue({documentId:'document',revision:2,document:candidate,reviewIssues:next.extraction.reviewIssues,canonicalMetadata:state.canonicalMetadata})
    renderPage();await openEditing()
    expect(screen.getByText(/Current draft findings: 1/)).toHaveTextContent('New extraction findings: 1')
    fireEvent.click(screen.getByRole('button',{name:'Review new extraction'}))
    expect(await screen.findByText('Read-only revision · v2')).toBeVisible()
    expect(screen.getByRole('checkbox')).toBeDisabled()
    expect(screen.getByRole('button',{name:'Confirm reviewed version'})).toBeDisabled()
    expect(screen.queryByRole('button',{name:'Locate content'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Original PDF'}))
    expect(screen.getByText('Shared preview')).toHaveAttribute('data-source-page','7')
    fireEvent.click(screen.getByRole('button',{name:'Saved layout'}))
    expect(screen.queryByText(/Read-only revision/)).not.toBeInTheDocument()
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })
  it('reports candidate preview failures while retaining the saved draft',async()=>{
    api.getOnlineBulletinRevision.mockRejectedValue(new Error('network'))
    renderPage();await openEditing()
    fireEvent.click(screen.getByRole('button',{name:'Review new extraction'}))
    expect(await screen.findByRole('alert')).toHaveTextContent('operation failed')
    expect(screen.queryByText(/Read-only revision/)).not.toBeInTheDocument()
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
  })
  it('uses matching immutable base evidence for merged draft review without changing content',async()=>{
    const next=structuredClone(state)
    next.local!.revision=3;next.incomingRevision=null;next.local!.document.sourcePageCount=8
    next.local!.reviewIssues=[{code:'unknown_font_role',componentId:'body',blockId:block.id,blocking:true}]
    const original=structuredClone(next.local!.document)
    const body=original.components[0]!
    if(body.type!=='bodySection')throw new Error('fixture')
    body.bodySection.blocks[0]!.sentences[0]={...body.bodySection.blocks[0]!.sentences[0]!,source:{page:7,box:{x:.1,y:.1,width:.8,height:.1}}}
    api.getOnlineBulletinState.mockResolvedValue(next)
    api.getOnlineBulletinRevision.mockResolvedValue({documentId:'document',revision:1,document:original})
    renderPage()
    expect(await screen.findByText(/Source pages: 7/)).toBeVisible()
    await waitFor(()=>expect(screen.getByText('Shared preview')).toHaveAttribute('data-source-page','7'))
    expect(api.getOnlineBulletinRevision).toHaveBeenCalledWith({issueId:'issue',series:'general',contentLocale:'zh-Hant'},1,expect.any(AbortSignal))
    expect(JSON.stringify(next.local!.document)).not.toContain('"source"')
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
  })
  it('does not replace a manually chosen source page when initial base evidence arrives later',async()=>{
    const next=structuredClone(state);next.local!.revision=3;next.incomingRevision=null;next.local!.document.sourcePageCount=8
    next.local!.reviewIssues=[{code:'unknown_font_role',componentId:'body',blockId:block.id,blocking:true},{code:'unknown_source_image',sourcePage:8,blocking:true}]
    const original=structuredClone(next.local!.document),body=original.components[0]!
    if(body.type!=='bodySection')throw new Error('fixture')
    body.bodySection.blocks[0]!.sentences[0]={...body.bodySection.blocks[0]!.sentences[0]!,source:{page:7,box:{x:.1,y:.1,width:.8,height:.1}}}
    let resolveEvidence:(value:unknown)=>void=()=>{throw new Error('evidence not requested')}
    api.getOnlineBulletinState.mockResolvedValue(next)
    api.getOnlineBulletinRevision.mockImplementation(()=>new Promise(resolve=>{resolveEvidence=resolve}))
    renderPage()
    fireEvent.click(await screen.findByRole('button',{name:'Original PDF'}))
    await act(async()=>resolveEvidence({documentId:'document',revision:1,document:original}))
    expect(screen.getByText('Shared preview')).toHaveAttribute('data-source-page','8')
  })
  it('reports a source evidence read failure and retries through the existing state reload',async()=>{
    const next=structuredClone(state);next.local!.revision=3;next.incomingRevision=null
    api.getOnlineBulletinState.mockImplementation(async()=>structuredClone(next))
    api.getOnlineBulletinRevision.mockRejectedValueOnce(new Error('network')).mockResolvedValue({documentId:'document',revision:1,document:next.local!.document})
    renderPage();await openEditing()
    const alert=await screen.findByRole('alert')
    fireEvent.click(within(alert).getByRole('button',{name:'Retry'}))
    await waitFor(()=>expect(api.getOnlineBulletinRevision).toHaveBeenCalledTimes(2))
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
  })
  it('aborts a source evidence request when leaving the edition',async()=>{
    const next=structuredClone(state);next.local!.revision=3;next.incomingRevision=null
    api.getOnlineBulletinState.mockResolvedValue(next)
    api.getOnlineBulletinRevision.mockImplementation(()=>new Promise(()=>{}))
    renderPage();await openEditing()
    await waitFor(()=>expect(api.getOnlineBulletinRevision).toHaveBeenCalledOnce())
    const signal=api.getOnlineBulletinRevision.mock.calls[0]![2] as AbortSignal
    fireEvent.click(screen.getByText('Other page'))
    await screen.findByRole('heading',{name:'Other'})
    expect(signal.aborted).toBe(true)
  })
  it('does not locate a paragraph deleted from the unsaved draft',async()=>{
    const next=structuredClone(state)
    next.local!.reviewIssues=[{code:'unknown_font_role',componentId:'body',blockId:block.id,blocking:true}]
    api.getOnlineBulletinState.mockResolvedValue(next)
    renderPage();await openEditing()
    fireEvent.click(screen.getByRole('button',{name:'Remove Paragraph 1'}))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Remove'}))
    fireEvent.click(screen.queryByRole('tab',{name:'Issue review'})??screen.getByRole('button',{name:/^Review history/}))
    expect(screen.queryByRole('button',{name:'Locate content'})).not.toBeInTheDocument()
    expect(screen.getByText(/no longer matches the current content/)).toBeVisible()
    expect(screen.getByRole('button',{name:'Confirm reviewed version'})).toBeDisabled()
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
  })
  it('reviews current unsaved text while retaining the original source-page reference',async()=>{
    const next=structuredClone(state)
    next.local!.document.sourcePageCount=8
    const body=next.local!.document.components[0]!
    if(body.type!=='bodySection')throw new Error('fixture')
    body.bodySection.blocks[0]!.sentences[0]={...body.bodySection.blocks[0]!.sentences[0]!,source:{page:7,box:{x:.1,y:.1,width:.8,height:.1}}}
    next.local!.reviewIssues=[{code:'unknown_font_role',componentId:'body',blockId:block.id,blocking:true}]
    api.getOnlineBulletinState.mockResolvedValue(next)
    renderPage();await openEditing()
    replaceEditorText(textEditor('Original paragraph'),'Corrected paragraph')
    fireEvent.click(screen.queryByRole('tab',{name:'Issue review'})??screen.getByRole('button',{name:/^Review history/}))
    fireEvent.click(screen.getByText('Content',{selector:'summary'}))
    expect(screen.getByText('Corrected paragraph',{selector:'p'})).toBeVisible()
    expect(screen.queryByText('Original paragraph',{selector:'p'})).not.toBeInTheDocument()
    expect(screen.getByText(/Source pages: 7/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Locate content'}))
    await waitFor(()=>expect(textEditor('Corrected paragraph')).toHaveFocus())
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
  })
  it('opens the source page from a global issue without marking it reviewed',async()=>{
    const next=structuredClone(state)
    next.local!.document.sourcePageCount=8
    next.local!.reviewIssues=[{code:'unknown_source_image',sourcePage:7,blocking:true}]
    api.getOnlineBulletinState.mockResolvedValue(next)
    renderPage();await openEditing()
    fireEvent.click(screen.queryByRole('tab',{name:'Issue review'})??screen.getByRole('button',{name:/^Review history/}))
    fireEvent.click(await screen.findByRole('button',{name:'Original PDF'}))
    expect(screen.getByText('Shared preview')).toHaveAttribute('data-source-page','7')
    expect(screen.getByRole('checkbox')).not.toBeChecked()
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
  })
  it.each(['layout','conversion','stale-publication','first-conversion'])('retries Simplified %s against the published source and saved target without editing content',async failure=>{
    const target={...structuredClone(state),contentLocale:'zh-Hans',documentId:'hans',version:7,incomingRevision:null,conversion:{id:'conversion',status:failure!=='layout'?'failed':'review_ready',attempts:1,errorCode:''},layout:{id:'layout',status:'failed',attempts:3,errorCode:'renderer'},local:failure==='first-conversion'?null:structuredClone(state).local,derivation:{stale:failure==='stale-publication',sourceDocumentId:'document',sourceRevision:1,sourceContentHash:'a'.repeat(64),sourceMetadataVersion:5,converterVersion:'test',resultRevision:1,convertedMetadata:null},derivedPublication:{...savedRecoveryTarget.derivedPublication!,source:{...savedRecoveryTarget.derivedPublication!.source,documentId:'document',revision:1},sourceCurrent:failure!=='stale-publication',status:'failed',phase:failure==='layout'?'layout':'conversion',errorCode:failure==='layout'?'simplified_layout_failed':'simplified_conversion_failed',recovery:null}}
    api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve(edition.contentLocale==='zh-Hant'?{...structuredClone(state),confirmed:false,publishedRevision:1,local:{...structuredClone(state).local!,revision:2}}:target))
    render(<RouterProvider router={createMemoryRouter([{path:'/content/bulletins/:issueId/online/:series/:contentLocale',element:<EditorProviders><OnlineBulletinEditorPage/></EditorProviders>}],{initialEntries:['/content/bulletins/issue/online/general/zh-Hans']})}/>)
    if(failure==='stale-publication'){
      expect(await screen.findByRole('link',{name:'Edit Traditional'})).toHaveAttribute('href','/content/bulletins/issue/online/general/zh-Hant')
      expect(screen.queryByRole('button',{name:'Retry conversion'})).not.toBeInTheDocument()
      expect(api.startOnlineBulletinConversion).not.toHaveBeenCalled()
      return
    }
    fireEvent.click(await screen.findByRole('button',{name:failure!=='layout'?'Retry conversion and continue existing publication plan':'Retry layout and continue existing publication plan'}))
    await waitFor(()=>expect(api.startOnlineBulletinConversion).toHaveBeenCalledWith({issueId:'issue',series:'general',contentLocale:'zh-Hans'},7,{canonicalVersion:5,sourceOnlineVersion:3,sourceRevision:1,retry:true},expect.any(AbortSignal)))
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
  })
  it('opens a collapsed cover section when review navigates back to editing',async()=>{
    const next=structuredClone(state)
    next.local!.document.components=[{id:'cover',type:'cover',cover:{welcome:[block],worship:[],work:[],wordQuestions:[],weeklyVerses:[]}}]
    next.local!.reviewIssues=[{code:'unknown_font_role',componentId:'cover',blocking:true}]
    api.getOnlineBulletinState.mockResolvedValue(next)
    renderPage()
    const input=await openEditing()
    input.closest('details')!.open=false
    fireEvent.click(screen.queryByRole('tab',{name:'Issue review'})??screen.getByRole('button',{name:/^Review history/}))
    fireEvent.click(await screen.findByRole('button',{name:'Locate content'}))
    await waitFor(()=>expect(textEditor('Original paragraph')).toHaveFocus())
    expect(textEditor('Original paragraph').closest('details')).toHaveAttribute('open')
  })
  it('does not move focus back to the editor when leaving before the locate frame',async()=>{
    const next=structuredClone(state)
    next.local!.reviewIssues=[{code:'unknown_font_role',componentId:'body',blockId:block.id,blocking:true}]
    api.getOnlineBulletinState.mockResolvedValue(next)
    const router=renderPage()
    await openEditing()
    fireEvent.click(screen.queryByRole('tab',{name:'Issue review'})??screen.getByRole('button',{name:/^Review history/}))
    const locate=await screen.findByRole('button',{name:'Locate content'})
    const frames:FrameRequestCallback[]=[]
    const frame=vi.spyOn(window,'requestAnimationFrame').mockImplementation(cb=>frames.push(cb))
    try{
      fireEvent.click(locate)
      expect(frames.length).toBeGreaterThan(0)
      await act(async()=>{await router.navigate('/other')})
      const other=screen.getByRole('heading',{name:'Other'})
      other.tabIndex=-1
      other.focus()
      act(()=>{for(const callback of frames.slice())callback(performance.now())})
      expect(other).toHaveFocus()
    }finally{frame.mockRestore()}
  })
  it('passes the exact review location to the preview as well as the paragraph editor',async()=>{
    const next=structuredClone(state)
    next.local!.reviewIssues=[{code:'unknown_font_role',componentId:'body',blockId:block.id,sentenceId:block.sentences[0]!.id,blocking:true}]
    api.getOnlineBulletinState.mockResolvedValue(next)
    renderPage();await openEditing()
    fireEvent.click(screen.queryByRole('tab',{name:'Issue review'})??screen.getByRole('button',{name:/^Review history/}))
    fireEvent.click(await screen.findByRole('button',{name:'Locate content'}))
    await waitFor(()=>expect(textEditor('Original paragraph')).toHaveFocus())
    fireEvent.click(screen.getByRole('tab',{name:'Preview'}))
    expect(screen.getByText('Shared preview')).toHaveAttribute('data-selected-sentence',block.sentences[0]!.id)
    expect(screen.getByText('Shared preview')).toHaveAttribute('data-selected-block',block.id)
  })
  it('shows a single extraction entry then visible queue feedback without resubmitting',async()=>{
    const empty={...structuredClone(state),draftStatus:'notStarted',local:null,layout:null,incomingRevision:null}
    api.getOnlineBulletinState.mockResolvedValue(empty)
    renderPage()
    const extract=await screen.findByRole('button',{name:'Extract current PDF'})
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Save draft'})).not.toBeInTheDocument()
    api.getOnlineBulletinState.mockResolvedValue({...empty,draftStatus:'extracting',extraction:{id:'job',status:'queued',attempts:0,errorCode:''}})
    fireEvent.click(extract)
    await screen.findByText('Request received. Waiting for the processing service.')
    expect(api.startOnlineBulletinExtraction).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button',{name:'Extract current PDF'})).not.toBeInTheDocument()
  })
  it('manually publishes the reviewed online draft while the PDF is still a draft and automatic publication is off',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),incomingRevision:null,pdfStatus:'draft',confirmed:true,canonicalMetadata:{...state.canonicalMetadata,issueNumber:1748},automation:{autoPublish:false,update:null}})
    renderPage()
    fireEvent.click(await screen.findByRole('button',{name:'Publish online'}))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Publish online'}))
    await waitFor(()=>expect(api.publishOnlineBulletin).toHaveBeenCalledWith(expect.anything(),3,{canonicalVersion:5,revision:1,mappings:[]},expect.any(AbortSignal)))
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
  })
  it('supports independently publishable Simplified drafts without a PDF',async()=>{
    writeOnlineRecovery({accountId:'admin',issueId:'issue',series:'general',contentLocale:'zh-Hans',documentId:'hans',revision:1,canonicalVersion:5,components:state.local!.document.components,baseComponents:state.local!.document.components})
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),contentLocale:'zh-Hans',documentId:'hans',pdfStatus:'draft',confirmed:true})
    const router=createMemoryRouter([{path:'/content/bulletins/:issueId/online/:series/:contentLocale',element:<EditorProviders><OnlineBulletinEditorPage/></EditorProviders>}],{initialEntries:['/content/bulletins/issue/online/general/zh-Hans']})
    render(<RouterProvider router={router}/>)
    fireEvent.click(await screen.findByRole('tab',{name:'Preview'}))
    await screen.findByText('Shared preview')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Save draft'})).not.toBeInTheDocument()
    expect(screen.queryByRole('tab',{name:'Compare new version'})).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Publish online'})).toBeEnabled()
    expect(screen.queryByText('Online conversion is complete. Publish the matching Traditional Chinese PDF before publishing this online version.')).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Extract current PDF'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Recover draft'})).not.toBeInTheDocument()
    expect(Object.keys(localStorage).some(key=>key.includes('zh-Hans'))).toBe(true)
  })
  it('keeps Simplified preview available without write permission',async()=>{
    vi.mocked(useAuth).mockReturnValue({profile:{id:'admin',permissions:['cms:bulletins:read']},cmsApi:{onlineBulletins:api}} as never)
    api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve({...structuredClone(state),contentLocale:edition.contentLocale,confirmed:true}))
    renderPage()
    expect(await screen.findByRole('link',{name:'Simplified Chinese'})).toHaveAttribute('href','/content/bulletins/issue/online/general/zh-Hans')
    expect(screen.queryByRole('button',{name:'Sync from Traditional'})).not.toBeInTheDocument()
    expect(await screen.findByRole('tab',{name:'Preview'})).toBeEnabled()
    expect(api.startOnlineBulletinConversion).not.toHaveBeenCalled()
  })
  it('preserves comparison decisions across tabs and protects navigation',async()=>{
    api.getOnlineBulletinComparison.mockResolvedValue({documentId:'document',version:3,canonicalVersion:5,baseRevision:1,localRevision:1,incomingRevision:2,units:[{componentId:'body',blockId:'',base:null,local:state.local!.document.components[0],incoming:null,suggestion:'conflict'}]})
    const router=renderPage();await openEditing()
    fireEvent.click(screen.getByRole('tab',{name:'Compare new version'}))
    fireEvent.click(await screen.findByRole('radio',{name:'Keep Local'}))
    expect(screen.getByRole('heading',{name:'1 · Body section'})).toBeVisible()
    fireEvent.click(screen.getByRole('tab',{name:'Content'}))
    fireEvent.click(screen.getByRole('tab',{name:'Compare new version'}))
    expect(screen.getByRole('radio',{name:'Keep Local'})).toBeChecked()
    expect(Object.keys(localStorage).some(key=>key.endsWith(':comparison'))).toBe(true)
    fireEvent.click(screen.getByRole('link',{name:'Other page'}))
    await screen.findByRole('alertdialog')
    expect(router.state.location.pathname).toContain('/online/')
  })
  it('never reports saved before the initial request succeeds',()=>{
    api.getOnlineBulletinState.mockReturnValue(new Promise(()=>{}))
    renderPage()
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    expect(screen.getAllByRole('status').some(element=>element.textContent?.includes('Loading'))).toBe(true)
  })
  it.each(['wrong_scope','stale'])('retains dirty content and avoids storage/compare side effects for %s conflict reads',async(kind)=>{
    api.saveOnlineBulletinDraft.mockRejectedValue({status:409})
    renderPage();await openEditing();await replaceEditorText(textEditor('Original paragraph'),'My correction')
    await waitFor(()=>expect(Object.keys(localStorage).some(key=>key.startsWith('hhc:online-recovery:'))).toBe(true))
    fireEvent.click(screen.getByRole('button',{name:'Save draft'}));const alert=await screen.findByRole('alert')
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),issueId:kind==='wrong_scope'?'different-issue':'issue',version:kind==='stale'?2:4,canonicalMetadata:{...state.canonicalMetadata,title:'Rejected snapshot'}})
    const writes=vi.spyOn(Storage.prototype,'setItem');writes.mockClear()
    try{
      fireEvent.click(within(alert).getByRole('button',{name:'Compare new version'}))
      await screen.findByText('The operation failed. Your edits are retained; check the current status before retrying.')
      expect(screen.getByRole('heading',{name:'Edit online bulletin'})).toBeVisible()
      expect(textEditor('My correction')).toBeInTheDocument()
      expect(screen.getByRole('tab',{name:'Content'})).toHaveAttribute('aria-selected','true')
      expect(writes).not.toHaveBeenCalled()
    }finally{writes.mockRestore()}
  })
  it('allows an explicitly opened Advanced qualified takeover while the automatic plan is active',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),incomingRevision:null,canonicalMetadata:{...state.canonicalMetadata,issueNumber:1740},capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:true},automation:{autoPublish:true,summary:'',changeKind:'first',update:{id:'auto',status:'planning',attempts:1,errorCode:'',resultRevision:null}}})
    renderPage();await screen.findByRole('heading',{name:'Edit online bulletin'})
    const advanced=screen.getAllByText('More actions')[0]!.closest('details')!;advanced.open=true;fireEvent(advanced,new Event('toggle'))
    const recover=await screen.findByRole('button',{name:'Publish qualified saved draft'})
    expect(recover).toBeEnabled()
    fireEvent.click(recover)
    expect(within(screen.getByRole('dialog')).getByRole('button',{name:'Publish this saved draft'})).toBeEnabled()
    expect(api.recoverOnlineBulletinPublication).not.toHaveBeenCalled()
  })

  it('retains the new publication receipt after the parent refresh advances the online version',async()=>{
    let current={...structuredClone(state),incomingRevision:null,capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:true}}
    api.getOnlineBulletinState.mockImplementation(async()=>structuredClone(current))
    api.recoverOnlineBulletinPublication.mockImplementation(async(_selector,version,input,key)=>{
      current={...current,version:version+1,publishedRevision:input.revision}
      return {replayed:false,receipt:{id:'receipt-integrated',operationKey:key,documentId:current.documentId,canonicalVersion:input.canonicalVersion,onlineVersion:version,revision:input.revision,layoutValidationHash:input.layoutValidationHash,outcome:'published',createdAt:'2026-11-13T12:00:00Z'},publication:{documentId:current.documentId,revision:input.revision,version:current.version}}
    })
    renderPage();await screen.findByRole('heading',{name:'Edit online bulletin'})
    const advanced=screen.getAllByText('More actions')[0]!.closest('details')!;advanced.open=true;fireEvent(advanced,new Event('toggle'))
    await clickReady('Publish qualified saved draft')
    await clickReady('Publish this saved draft','dialog')
    await screen.findByRole('button',{name:'Unpublish online'})
    expect(screen.getByText('A publication receipt was recorded. Current availability is shown by the refreshed channel status.')).toBeVisible()
    expect(screen.queryByText('receipt-integrated')).not.toBeInTheDocument()
    expect(api.recoverOnlineBulletinPublication).toHaveBeenCalledTimes(1)
  })

  it('keeps original-request reconciliation visible after source replacement removes Local in the automatic view',async()=>{
    const original={...structuredClone(state),incomingRevision:null,capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:true}}
    const pending=capturePublicationRecovery('admin',original)!
    expect(storePublicationRecovery(pending)).toBe(true)
    api.getOnlineBulletinState.mockResolvedValue({...original,canonicalVersion:6,version:4,documentId:'new-source',local:null,canonicalMetadata:{...original.canonicalMetadata,issueNumber:1740},automation:{autoPublish:true,summary:'',changeKind:'first',update:{id:'new-auto',status:'planning',attempts:1,errorCode:'',resultRevision:null}}})
    api.recoverOnlineBulletinPublication.mockRejectedValue(new Error('result still unknown'))
    renderPage()
    const reconcile=await screen.findByRole('button',{name:'Confirm previous operation result'})
    expect(screen.queryByRole('button',{name:'Publish qualified saved draft'})).not.toBeInTheDocument()
    fireEvent.click(reconcile)
    await waitFor(()=>expect(api.recoverOnlineBulletinPublication).toHaveBeenCalledWith({issueId:'issue',series:'general',contentLocale:'zh-Hant'},pending.onlineVersion,{canonicalVersion:pending.canonicalVersion,revision:pending.revision,layoutValidationHash:pending.layoutValidationHash},pending.key,expect.any(AbortSignal)))
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
  })
  it('requires returning to the current draft before recovery from a historical preview',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),incomingRevision:null,local:{...structuredClone(state.local!),revision:2},capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:true}})
    api.listOnlineBulletinRevisions.mockResolvedValue({items:[{revision:1,createdAt:'2026-10-01'}],nextBefore:null})
    renderPage();await screen.findByRole('heading',{name:'Edit online bulletin'});screen.getAllByText('More actions')[0]!.closest('details')!.open=true;fireEvent(screen.getAllByText('More actions')[0]!.closest('details')!,new Event('toggle'))
    await screen.findByRole('button',{name:'Publish qualified saved draft'})
    fireEvent.click(screen.getByRole('button',{name:'Revision history'}))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button',{name:'Preview'}))
    await screen.findByRole('button',{name:'Saved layout'})
    expect(screen.getByRole('button',{name:'Publish qualified saved draft'})).toBeDisabled()
    expect(screen.getByText('Return to the current saved draft before recovering publication.')).toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'Publish qualified saved draft'}))
    expect(api.recoverOnlineBulletinPublication).not.toHaveBeenCalled()
  })
  it('keeps recovery closed while comparing local corrections with the server draft',async()=>{
    const current={...structuredClone(state),version:4,incomingRevision:null,local:{...structuredClone(state.local!),revision:2},capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:true}}
    api.getOnlineBulletinState.mockResolvedValue(current);api.saveOnlineBulletinDraft.mockRejectedValue({status:409})
    renderPage();await openEditing();const advanced=screen.getAllByText('More actions')[0]!.closest('details')!;advanced.open=true;fireEvent(advanced,new Event('toggle'));await replaceEditorText(textEditor('Original paragraph'),'My correction')
    fireEvent.click(screen.getByRole('button',{name:'Save draft'}));const alert=await screen.findByRole('alert')
    api.getOnlineBulletinState.mockResolvedValue({...current,version:5,local:{...current.local,revision:3}})
    fireEvent.click(within(alert).getByRole('button',{name:'Compare new version'}))
    await waitFor(()=>expect(screen.getByRole('tab',{name:'Compare new version'})).toHaveAttribute('aria-selected','true'))
    expect(screen.getByRole('button',{name:'Publish qualified saved draft'})).toBeDisabled()
    expect(screen.getByText('Return to the current saved draft before recovering publication.')).toBeVisible()
    expect(api.recoverOnlineBulletinPublication).not.toHaveBeenCalled()
  })
  it('locks editing while fetching the conflict base',async()=>{
    api.saveOnlineBulletinDraft.mockRejectedValue({status:409})
    renderPage();await openEditing()
    replaceEditorText(textEditor('Original paragraph'),'My correction')
    fireEvent.click(screen.getByRole('button',{name:'Save draft'}))
    const alert=await screen.findByRole('alert')
    api.getOnlineBulletinState.mockReturnValue(new Promise(()=>{}))
    fireEvent.click(within(alert).getByRole('button',{name:'Compare new version'}))
    expect(textEditor('My correction')).toHaveAttribute('contenteditable','false')
  })
  it('does not confirm the current draft while showing historical content',async()=>{
    api.listOnlineBulletinRevisions.mockResolvedValue({items:[{revision:1,createdAt:'2026-10-01'}],nextBefore:null})
    api.getOnlineBulletinRevision.mockResolvedValue({documentId:'document',document:state.local!.document,revision:1,canonicalMetadata:state.canonicalMetadata})
    renderPage();await openEditing()
    fireEvent.click(screen.getByRole('button',{name:'Revision history'}))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button',{name:'Preview'}))
    await screen.findByRole('button',{name:'Saved layout'})
    fireEvent.click(screen.queryByRole('tab',{name:'Issue review'})??screen.getByRole('button',{name:/^Review history/}))
    expect(screen.getByRole('button',{name:'Confirm reviewed version'})).toBeDisabled()
  })
  it('does not close revision history after a failed restore',async()=>{
    api.listOnlineBulletinRevisions.mockResolvedValue({items:[{revision:1,createdAt:'2026-10-01'}],nextBefore:null})
    api.restoreOnlineBulletinRevision.mockRejectedValue({status:503})
    renderPage();await openEditing()
    fireEvent.click(screen.getByRole('button',{name:'Revision history'}))
    const dialog=await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button',{name:'Restore as new draft'}))
    await waitFor(()=>expect(api.restoreOnlineBulletinRevision).toHaveBeenCalled())
    await within(dialog).findByText('The operation failed. Your edits are retained; check the current status before retrying.')
    await waitFor(()=>expect(screen.getByRole('dialog')).toBeVisible())
  })
  it('requires explicit mapping when a removed sentence has new candidates',async()=>{
    const next=structuredClone(state);next.confirmed=true;next.publishedRevision=1;next.local!.revision=2
    const old=structuredClone(next.local!.document)
    const body=old.components[0]!
    if(body.type!=='bodySection')throw new Error('invalid test fixture')
    body.bodySection.blocks[0]!.sentences[0]!.id='old-anchor'
    api.getOnlineBulletinState.mockResolvedValue(next)
    api.getOnlineBulletinRevision.mockResolvedValue({document:old})
    api.publishOnlineBulletin.mockRejectedValue({status:503})
    renderPage();await openEditing()
    fireEvent.click(screen.getByRole('button',{name:'Update Traditional online edition'}))
    const dialog=await screen.findByRole('alertdialog')
    const select=await within(dialog).findByRole('combobox')
    expect(within(dialog).getByRole('button',{name:'Publish online'})).toBeDisabled()
    fireEvent.change(select,{target:{value:'removed'}})
    const source=within(dialog).getByRole('searchbox',{name:'Find sentences'})
    const target=within(dialog).getByRole('searchbox',{name:'Target sentences — Find sentences'})
    fireEvent.change(source,{target:{value:'no source'}})
    fireEvent.change(target,{target:{value:'no target'}})
    fireEvent.click(within(dialog).getByRole('button',{name:'Clear search — Find sentences'}))
    expect(source).toHaveFocus()
    expect(target).toHaveValue('no target')
    expect(within(dialog).getByRole('combobox')).toHaveValue('removed')
    fireEvent.click(within(dialog).getByRole('button',{name:'Clear search — Target sentences'}))
    expect(target).toHaveFocus()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button',{name:'Publish online'}))
    await waitFor(()=>expect(api.publishOnlineBulletin).toHaveBeenCalledWith(expect.anything(),3,expect.objectContaining({mappings:[{fromSentenceId:'old-anchor',status:'removed',toSentenceIds:[]}]}),expect.any(AbortSignal)))
  })
  it('does not request mapping for retained anchors after text or whitespace corrections',async()=>{
    const next=structuredClone(state);next.confirmed=true;next.publishedRevision=1;next.local!.revision=2
    const old=structuredClone(next.local!.document)
    const body=old.components[0]!
    if(body.type!=='bodySection')throw new Error('invalid test fixture')
    body.bodySection.blocks[0]!.sentences[0]!.spans[0]!.text='Original paragraph '
    api.getOnlineBulletinState.mockResolvedValue(next)
    api.getOnlineBulletinRevision.mockResolvedValue({document:old})
    renderPage();await openEditing()
    fireEvent.click(screen.getByRole('button',{name:'Update Traditional online edition'}))
    const dialog=await screen.findByRole('alertdialog')
    await waitFor(()=>expect(within(dialog).getByRole('button',{name:'Publish online'})).toBeEnabled())
    expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('checkbox',{name:'Show all source sentences'}))
    expect(within(dialog).getAllByRole('combobox').length).toBeGreaterThan(0)
  })
  it('offers three modes, explicit save, and protects dirty navigation and conflict input',async()=>{
    api.saveOnlineBulletinDraft.mockRejectedValue({status:409})
    const router=renderPage()
    await openEditing()
    expect(screen.getByRole('tab',{name:'Content'})).toBeVisible()
    expect(screen.queryByRole('tab',{name:'Issue review'})).not.toBeInTheDocument()
    expect(screen.getByRole('tab',{name:'Compare new version'})).toBeVisible()
    replaceEditorText(textEditor('Original paragraph'),'My correction')
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'Save draft'}))
    await screen.findByText('Another change was saved. Your edits are retained. Compare with the latest version before saving.')
    expect(textEditor('My correction')).toBeVisible()
    fireEvent.click(screen.getByRole('link',{name:'Other page'}))
    await screen.findByRole('alertdialog')
    expect(router.state.location.pathname).toContain('/online/')
  })
  it('requires exact saved validation and explicit confirmation before publication',async()=>{
    renderPage()
    await openEditing()
    expect(screen.getByRole('button',{name:'Publish online'})).toBeEnabled()
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
    fireEvent.click(screen.queryByRole('tab',{name:'Issue review'})??screen.getByRole('button',{name:/^Review history/}))
    fireEvent.click(screen.getByRole('button',{name:'Confirm reviewed version'}))
    await waitFor(()=>expect(api.confirmOnlineBulletin).toHaveBeenCalledWith(expect.objectContaining({issueId:'issue'}),3,{canonicalVersion:5,revision:1,pageCount:1,layoutValidationHash:'b'.repeat(64),acceptedIssues:[]},expect.any(AbortSignal)))
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })
  it('keeps publication confirmation open on failure',async()=>{
    api.getOnlineBulletinState.mockResolvedValue({...structuredClone(state),confirmed:true})
    api.publishOnlineBulletin.mockRejectedValue({status:503})
    renderPage()
    await openEditing()
    fireEvent.click(screen.getByRole('button',{name:'Publish online'}))
    const dialog=await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button',{name:'Publish online'}))
    await within(dialog).findByText('The operation failed. Your edits are retained; check the current status before retrying.')
    expect(screen.getByRole('alertdialog')).toBeVisible()
  })
})

describe('automatic bulletin overview',()=>{
  it('does not open publication for a newer draft returned after confirming the requested revision',async()=>{
    const draft={...structuredClone(state),incomingRevision:null}
    api.getOnlineBulletinRevision.mockResolvedValue({documentId:draft.documentId,revision:1,document:draft.local!.document,canonicalMetadata:draft.canonicalMetadata,reviewIssues:[]})
    let changed=false
    api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve(edition.contentLocale==='zh-Hans'?{...draft,contentLocale:'zh-Hans',local:null}:changed?{...draft,confirmed:true,version:5,local:{...draft.local!,revision:2}}:draft))
    api.confirmOnlineBulletin.mockImplementation(async()=>{changed=true})
    renderPage()
    fireEvent.click(await screen.findByRole('button',{name:'Publish online'}))
    await screen.findByText('Another change was saved. Your edits are retained. Compare with the latest version before saving.')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })
  it('tracks publication when the first read is already a confirmed extraction result',async()=>{
    vi.useFakeTimers()
    try{
      const ready={...structuredClone(state),incomingRevision:null,confirmed:true,extraction:{id:'llm-job',status:'review_ready' as const,attempts:1,errorCode:'',resultRevision:1}}
      let published=false,reads=0
      api.getOnlineBulletinState.mockImplementation(edition=>{
        if(edition.contentLocale==='zh-Hans')return Promise.resolve({...ready,contentLocale:'zh-Hans',local:null})
        reads++;return Promise.resolve({...ready,publishedRevision:published?1:null})
      })
      await act(async()=>{renderPage()})
      expect(screen.getByText('Finishing publication')).toBeVisible()
      published=true
      await act(async()=>vi.advanceTimersByTimeAsync(10000))
      expect(screen.getByRole('link',{name:'View member edition'})).toBeVisible()
      expect(reads).toBeGreaterThan(1)
      expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
    }finally{vi.useRealTimers()}
  })

  it('keeps tracking a long extraction through the publication handoff without resubmitting',async()=>{
    vi.useFakeTimers()
    try{
      const working={...structuredClone(state),local:null,incomingRevision:null,layout:null,extraction:{id:'llm-job',status:'parsing' as const,attempts:1,errorCode:''}}
      const ready={...structuredClone(state),incomingRevision:null,confirmed:true}
      let phase=0,reads=0
      api.getOnlineBulletinState.mockImplementation(edition=>{
        if(edition.contentLocale==='zh-Hans')return Promise.resolve({...working,contentLocale:'zh-Hans'})
        reads++
        return Promise.resolve(phase===0?working:phase===1?ready:{...ready,publishedRevision:1})
      })
      await act(async()=>{renderPage()})
      await act(async()=>vi.advanceTimersByTimeAsync(130000))
      expect(reads).toBeGreaterThan(10)
      expect(screen.queryByText('Processing is taking longer than expected')).not.toBeInTheDocument()
      phase=1
      await act(async()=>vi.advanceTimersByTimeAsync(10000))
      expect(screen.getByText('Finishing publication')).toBeVisible()
      phase=2
      await act(async()=>vi.advanceTimersByTimeAsync(10000))
      expect(screen.getByRole('link',{name:'View member edition'})).toBeVisible()
      const finishedReads=reads
      await act(async()=>vi.advanceTimersByTimeAsync(20000))
      expect(reads).toBe(finishedReads)
      expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
      expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
    }finally{vi.useRealTimers()}
  })

  it('opens published content as an article/person overview without redundant publication controls',async()=>{
    const published=structuredClone(state);published.incomingRevision=null;published.publishedRevision=1;published.confirmed=true
    const body=published.local!.document.components[0]!
    if(body.type!=='bodySection')throw new Error('fixture')
    body.bodySection.title.sentences[0]!.spans[0]!.text='Weekly message'
    published.local!.document.sourcePageCount=6
    body.bodySection.title.sentences[0]={...body.bodySection.title.sentences[0]!,source:{page:6,box:{x:.1,y:.1,width:.8,height:.1}}}
    const name=newBlock();name.sentences[0]!.spans[0]!.text='Ada'
    body.bodySection.contributors=[{role:'speaker',name}]
    api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve(edition.contentLocale==='zh-Hans'?{...published,contentLocale:'zh-Hans',local:null,publishedRevision:null}:published))
    renderPage()
    expect(await screen.findByRole('tab',{name:'Content'})).toHaveAttribute('aria-selected','true')
    const article=screen.getByRole('article')
    expect(within(article).getByRole('heading',{name:'Weekly message'})).toBeVisible()
    expect(within(article).getByText('Ada')).toBeVisible()
    expect(within(article).getByText('Original paragraph')).toBeVisible()
    expect(screen.getByRole('link',{name:'View member edition'})).toBeVisible()
    expect(screen.queryByRole('button',{name:'Publish online'})).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Save draft'})).not.toBeVisible()
    const more=screen.getByText('More actions').closest('details')!
    expect(more).not.toHaveAttribute('open')
    expect(within(more).getByRole('button',{name:'Extract current PDF'})).not.toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'Compare original'}))
    expect(screen.getByText('Shared preview')).toHaveAttribute('data-source-page','6')
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })
  it('confirms a clean draft only after explicit publication intent and keeps the publication dialog',async()=>{
    const draft=structuredClone(state);draft.incomingRevision=null
    let confirmed=false
    api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve(edition.contentLocale==='zh-Hans'?{...draft,contentLocale:'zh-Hans',local:null}:{...draft,confirmed,version:confirmed?4:3}))
    api.confirmOnlineBulletin.mockImplementation(async()=>{confirmed=true})
    renderPage()
    const publish=await screen.findByRole('button',{name:'Publish online'})
    expect(publish).toBeEnabled()
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
    fireEvent.click(publish)
    expect(await screen.findByRole('alertdialog')).toBeVisible()
    expect(api.confirmOnlineBulletin).toHaveBeenCalledWith(expect.objectContaining({issueId:'issue'}),3,expect.objectContaining({canonicalVersion:5,revision:1,layoutValidationHash:'b'.repeat(64),acceptedIssues:[]}),expect.any(AbortSignal))
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })
})

describe('automatic bulletin operations',()=>{
  function automaticState():OnlineBulletinState{return {...structuredClone(state),incomingRevision:null,automation:{autoPublish:true,update:{id:'update',status:'failed',attempts:1,errorCode:'processing_failed',resultRevision:null},summary:'',changeKind:''}}}
  async function confirmUpdate(){
    const dialog=await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button',{name:'Confirm update'}))
  }
  it('offers a publisher draft-only saving as a secondary action in automatic mode',async()=>{
    api.getOnlineBulletinState.mockResolvedValue(automaticState())
    renderPage()
    await replaceEditorText(await openEditing(),'First proofreading pass')
    const more=screen.getByText('More actions').closest('details')!
    more.open=true
    fireEvent(more,new Event('toggle'))
    fireEvent.click(within(more).getByRole('button',{name:'Save draft'}))
    await waitFor(()=>expect(api.saveOnlineBulletinDraft).toHaveBeenCalledTimes(1))
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })
  it('lets the operator cancel an automatic correction without storing or queuing it',async()=>{
    api.getOnlineBulletinState.mockResolvedValue(automaticState())
    renderPage()
    await replaceEditorText(await openEditing(),'Keep editing')
    fireEvent.click(screen.getByRole('button',{name:'Save and update Traditional online edition'}))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Cancel'}))
    expect(textEditor('Keep editing')).toBeVisible()
    expect(api.saveOnlineBulletinDraft).not.toHaveBeenCalled()
    expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
  })
  it('queues one automatic update after the operator confirms',async()=>{
    const source=automaticState();api.getOnlineBulletinState.mockResolvedValue(source)
    renderPage()
    fireEvent.click(await screen.findByRole('button',{name:'Publish online'}))
    await confirmUpdate()
    await waitFor(()=>expect(api.startOnlineBulletinExtraction).toHaveBeenCalledWith(expect.objectContaining({contentLocale:'zh-Hant'}),3,{canonicalVersion:5,retry:false,autoPublish:true,notifySubscribers:false},expect.any(AbortSignal)))
    expect(api.confirmOnlineBulletin).not.toHaveBeenCalled();expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })
  it('saves corrections and queues publication using the returned current version',async()=>{
    let current=automaticState();api.getOnlineBulletinState.mockImplementation(()=>Promise.resolve(structuredClone(current)))
    api.saveOnlineBulletinDraft.mockImplementation(async(_edition,_version,input)=>{current={...current,version:4,local:{...current.local!,revision:2,document:{...current.local!.document,components:input.components}}};return {documentId:'document',version:4,revision:2,layoutJobId:'layout'}})
    renderPage();await replaceEditorText(await openEditing(),'Corrected paragraph')
    fireEvent.click(await screen.findByRole('button',{name:'Save and update Traditional online edition'}))
    await confirmUpdate()
    await waitFor(()=>expect(api.startOnlineBulletinExtraction).toHaveBeenCalledWith(expect.any(Object),4,expect.objectContaining({autoPublish:true,canonicalVersion:5}),expect.any(AbortSignal)))
    expect(api.saveOnlineBulletinDraft).toHaveBeenCalledTimes(1);expect(api.confirmOnlineBulletin).not.toHaveBeenCalled();expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
    await waitFor(()=>expect(api.getOnlineBulletinRevision).toHaveBeenCalled())
    expect(await screen.findByRole('heading',{name:'Edit online bulletin'})).toBeVisible()
    expect(screen.queryByText('Unexpected Application Error!')).not.toBeInTheDocument()
  })
  it('reconciles a committed draft after a queue failure, then retries publication without saving again',async()=>{
    let current=automaticState()
    api.getOnlineBulletinState.mockImplementation(()=>Promise.resolve(structuredClone(current)))
    api.saveOnlineBulletinDraft.mockImplementation(async(_edition,_version,input)=>{
      current={...current,version:4,local:{...current.local!,revision:2,document:{...current.local!.document,components:input.components}}}
      return {documentId:'document',version:4,revision:2,layoutJobId:'layout'}
    })
    api.startOnlineBulletinExtraction.mockRejectedValueOnce(new Error('queue unavailable')).mockResolvedValueOnce({})
    renderPage();await replaceEditorText(await openEditing(),'Saved correction')
    fireEvent.click(screen.getByRole('button',{name:'Save and update Traditional online edition'}))
    await confirmUpdate()
    expect(await screen.findByText('Version 2 · Saved')).toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'Publish online'}))
    await confirmUpdate()
    await waitFor(()=>expect(api.startOnlineBulletinExtraction).toHaveBeenCalledTimes(2))
    expect(api.startOnlineBulletinExtraction).toHaveBeenLastCalledWith(expect.any(Object),4,expect.any(Object),expect.any(AbortSignal))
    expect(api.saveOnlineBulletinDraft).toHaveBeenCalledTimes(1)
  })
  it('keeps a saved correction fenced through stale and unavailable readbacks',async()=>{
    const original=automaticState()
    let current=original,committed=false,recovered=false,reads=0
    api.getOnlineBulletinState.mockImplementation(edition=>{
      if(edition.contentLocale==='zh-Hans')return Promise.resolve({...original,contentLocale:'zh-Hans',local:null})
      if(committed&&!recovered&&++reads>1)return Promise.reject(new Error('offline'))
      return Promise.resolve(recovered?current:original)
    })
    api.saveOnlineBulletinDraft.mockImplementation(async(_edition,_version,input)=>{
      current={...original,version:5,publishedRevision:2,local:{...original.local!,revision:2,document:{...original.local!.document,components:input.components}}}
      return {documentId:'document',version:4,revision:2,layoutJobId:'layout'}
    })
    api.startOnlineBulletinExtraction.mockImplementation(async()=>{committed=true})
    renderPage();await replaceEditorText(await openEditing(),'Durable correction')
    fireEvent.click(screen.getByRole('button',{name:'Save and update Traditional online edition'}))
    await confirmUpdate()
    const alert=await screen.findByRole('alert')
    const refresh=within(alert).getByRole('button')
    await waitFor(()=>expect(refresh).toBeEnabled())
    expect(textEditor('Durable correction')).toBeVisible()
    recovered=true
    fireEvent.click(refresh)
    expect(await screen.findByText('Version 2 · Saved')).toBeVisible()
    expect(api.saveOnlineBulletinDraft).toHaveBeenCalledTimes(1)
    expect(api.startOnlineBulletinExtraction).toHaveBeenCalledTimes(1)
  })
  it('keeps the saved version fence when another edit follows the save',async()=>{
    let current=automaticState();api.getOnlineBulletinState.mockImplementation(()=>Promise.resolve(structuredClone(current)))
    api.saveOnlineBulletinDraft.mockImplementation(async()=>{current={...current,version:5,local:{...current.local!,revision:3}};return {documentId:'document',version:4,revision:2,layoutJobId:'layout'}})
    api.startOnlineBulletinExtraction.mockRejectedValue({status:412})
    renderPage();await replaceEditorText(await openEditing(),'Corrected paragraph')
    fireEvent.click(await screen.findByRole('button',{name:'Save and update Traditional online edition'}))
    await confirmUpdate()
    expect(await screen.findByText('Another change was saved. Your edits are retained. Compare with the latest version before saving.')).toBeVisible()
    expect(screen.getByRole('button',{name:'Publish online'})).toBeDisabled()
    expect(api.startOnlineBulletinExtraction).toHaveBeenCalledWith(expect.any(Object),4,expect.objectContaining({canonicalVersion:5,autoPublish:true}),expect.any(AbortSignal))
    expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
  })
  it('does not queue publication after an unknown save outcome',async()=>{
    api.getOnlineBulletinState.mockResolvedValue(automaticState());api.saveOnlineBulletinDraft.mockRejectedValue(new Error('unknown outcome'))
    renderPage();await replaceEditorText(await openEditing(),'Corrected paragraph')
    fireEvent.click(await screen.findByRole('button',{name:'Save and update Traditional online edition'}))
    await confirmUpdate()
    await screen.findByRole('alert');expect(api.saveOnlineBulletinDraft).toHaveBeenCalledTimes(1);expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
  })
  it('refreshes an unknown queue outcome without repeating the write',async()=>{
    api.getOnlineBulletinState.mockResolvedValue(automaticState());api.startOnlineBulletinExtraction.mockRejectedValue(new Error('unknown outcome'))
    renderPage();fireEvent.click(await screen.findByRole('button',{name:'Publish online'}))
    await confirmUpdate()
    await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'Retry'}))
    await waitFor(()=>expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(api.startOnlineBulletinExtraction).toHaveBeenCalledTimes(1)
  })
  it('keeps processing through the PDF publication gap without prompting review',async()=>{
    const source=automaticState();source.pdfStatus='publishing';source.automation!.update={id:'update',status:'ready',attempts:1,errorCode:'',resultRevision:1}
    api.getOnlineBulletinState.mockResolvedValue(source);renderPage()
    expect((await screen.findAllByText('Finishing publication')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button',{name:'Publish online'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Confirm reviewed version'})).not.toBeInTheDocument()
  })
  it('observes a later legacy layout without locking edits or repeating publication',async()=>{
    vi.useFakeTimers()
    try{
      const snapshot=automaticState()
      snapshot.local!.revision=4;snapshot.publishedRevision=2
      snapshot.automation!.update={id:'previous-update',status:'ready',resultRevision:3,attempts:1,errorCode:''}
      snapshot.layout={...snapshot.layout!,resultRevision:4}
      let published=false
      api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve(edition.contentLocale==='zh-Hans'?{...snapshot,contentLocale:'zh-Hans',local:null}:{...snapshot,publishedRevision:published?4:2}))
      await act(async()=>{renderPage()})
      expect(screen.getByRole('button',{name:'Update Traditional online edition'})).toBeEnabled()
      published=true
      await act(async()=>vi.advanceTimersByTimeAsync(5000))
      expect(screen.getByText('Version 4',{selector:'dd'})).toBeVisible()
      expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled()
    }finally{vi.useRealTimers()}
  })
  it('preserves a local edit while an unbound legacy layout read is in flight',async()=>{
    const snapshot=automaticState()
    snapshot.local!.revision=4;snapshot.publishedRevision=2
    snapshot.automation!.update={id:'older',status:'ready',resultRevision:3,attempts:1,errorCode:''}
    snapshot.layout={...snapshot.layout!,resultRevision:4}
    let initial=true,finishObservation:((value:OnlineBulletinState)=>void)|undefined
    api.getOnlineBulletinState.mockImplementation(edition=>{
      if(edition.contentLocale==='zh-Hans')return Promise.resolve({...snapshot,contentLocale:'zh-Hans',local:null})
      if(initial){initial=false;return Promise.resolve(snapshot)}
      return new Promise<OnlineBulletinState>(resolve=>{finishObservation=resolve})
    })
    renderPage()
    await waitFor(()=>expect(finishObservation).toBeDefined())
    await replaceEditorText(await openEditing(),'Keep these local edits')
    await act(async()=>finishObservation!({...snapshot,version:5,publishedRevision:4}))
    expect(textEditor('Keep these local edits')).toBeVisible()
    expect(screen.getByRole('button',{name:'Save and update Traditional online edition'})).toBeEnabled()
  })
  it('labels the semantic planning stage while the automatic update runs',async()=>{
    const source=automaticState();source.automation!.update={id:'update',status:'planning',attempts:1,errorCode:'',resultRevision:null}
    api.getOnlineBulletinState.mockResolvedValue(source);renderPage()
    expect((await screen.findAllByText('Checking the update')).length).toBeGreaterThan(0)
    expect(within(document.querySelector('.online-editor-header')!).queryByText('Unknown')).not.toBeInTheDocument()
  })
  it('does not offer automatic publication to a write-only editor',async()=>{
    api.getOnlineBulletinState.mockResolvedValue(automaticState())
    vi.mocked(useAuth).mockReturnValue({profile:{id:'admin',permissions:['cms:bulletins:read','cms:bulletins:write']},cmsApi:{onlineBulletins:api}} as never)
    renderPage();await screen.findByRole('heading',{name:'Edit online bulletin'})
    expect(screen.queryByRole('button',{name:'Publish online'})).not.toBeInTheDocument()
  })
})
it.each(['completed','cancelled'])('polls the known-current Simplified publication until %s without conversion or publication writes',async outcome=>{
 vi.useFakeTimers()
 try{
  const {source:published,target:saved}=await import('./simplified-publication-fixtures')
  const active={...saved,canonicalMetadata:state.canonicalMetadata,automation:undefined,derivedPublication:{...saved.derivedPublication!,status:'processing',errorCode:''}},terminal={...active,version:10,publishedRevision:outcome==='completed'?saved.local!.revision:null,derivedPublication:{...active.derivedPublication,status:outcome}}
  let stop=false,reads=0
  api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve(edition.contentLocale==='zh-Hant'?published:(reads++,stop?terminal:active)))
  render(<RouterProvider router={createMemoryRouter([{path:'/content/bulletins/:issueId/online/:series/:contentLocale',element:<EditorProviders><OnlineBulletinEditorPage/></EditorProviders>}],{initialEntries:['/content/bulletins/issue/online/general/zh-Hans']})}/>)
  await act(async()=>{})
  await act(()=>vi.advanceTimersByTimeAsync(2000))
  expect(reads).toBeGreaterThan(1)
  stop=true
  await act(()=>vi.advanceTimersByTimeAsync(5000))
  const finalReads=reads
  await act(()=>vi.advanceTimersByTimeAsync(20000))
  expect(reads).toBe(finalReads)
  expect(api.startOnlineBulletinConversion).not.toHaveBeenCalled();expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled();expect(api.publishOnlineBulletin).not.toHaveBeenCalled();expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
 }finally{vi.useRealTimers()}
})
it.each([true,false])('observes a source gap on the Simplified editor until its own new operation appears and publishes without claiming historical work is active (Local=%s)',async hasLocal=>{
 vi.useFakeTimers()
 try{
  const {source:published,target:saved}=await import('./simplified-publication-fixtures')
  const traditional={...published,publishedRevision:8,version:11}
  const old={...saved,local:hasLocal?saved.local:null,canonicalMetadata:state.canonicalMetadata,automation:undefined,publishedRevision:4,derivedPublication:{...saved.derivedPublication!,status:'completed',sourceCurrent:false,errorCode:''}}
  const active={...old,version:10,publishedRevision:4,local:{...saved.local!,revision:5},derivation:{...saved.derivation!,sourceRevision:8,resultRevision:5},derivedPublication:{...old.derivedPublication,operationId:'88888888-8888-4888-8888-888888888888',source:{...old.derivedPublication.source,revision:8},sourceCurrent:true,status:'processing'}}
  const done={...active,version:11,publishedRevision:5,derivedPublication:{...active.derivedPublication,status:'completed'}}
  let phase=0,reads=0
  api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve(edition.contentLocale==='zh-Hant'?traditional:(reads++,phase===0?old:phase===1?active:done)))
  render(<RouterProvider router={createMemoryRouter([{path:'/content/bulletins/:issueId/online/:series/:contentLocale',element:<EditorProviders><OnlineBulletinEditorPage/></EditorProviders>}],{initialEntries:['/content/bulletins/issue/online/general/zh-Hans']})}/>)
  await act(async()=>{})
  expect(document.querySelector('.online-processing')).not.toBeInTheDocument()
  expect(screen.queryByText('Finishing publication')).not.toBeInTheDocument()
  expect(screen.queryByText('Preparing content…')).not.toBeInTheDocument()
  await act(()=>vi.advanceTimersByTimeAsync(2000))
  expect(reads).toBeGreaterThan(1)
  phase=1;await act(()=>vi.advanceTimersByTimeAsync(5000))
  expect(document.querySelector('.online-processing')).toBeInTheDocument()
  phase=2;await act(()=>vi.advanceTimersByTimeAsync(10000))
  expect(document.querySelector('.online-processing')).not.toBeInTheDocument()
  const finalReads=reads;await act(()=>vi.advanceTimersByTimeAsync(20000));expect(reads).toBe(finalReads)
  expect(api.startOnlineBulletinConversion).not.toHaveBeenCalled();expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled();expect(api.publishOnlineBulletin).not.toHaveBeenCalled();expect(api.confirmOnlineBulletin).not.toHaveBeenCalled()
 }finally{vi.useRealTimers()}
})
it('keeps a Hans publication poll read failure separate from job failure and retains confirmed availability',async()=>{
 vi.useFakeTimers()
 try{
  const {source:published,target:saved}=await import('./simplified-publication-fixtures')
  const active={...saved,canonicalMetadata:state.canonicalMetadata,publishedRevision:3,automation:undefined,derivedPublication:{...saved.derivedPublication!,status:'processing',errorCode:''}}
  getBulletin.mockResolvedValue({id:'issue',issueNumber:1747,version:5,publicationOutcome:{status:'preparing',availability:{pdf:true,traditional:true,simplified:true},current:{pdf:true,traditional:true,simplified:false}}})
  let reads=0,offline=true
  api.getOnlineBulletinState.mockImplementation(edition=>edition.contentLocale==='zh-Hant'?Promise.resolve(published):++reads>1&&offline?Promise.reject(new TypeError('offline')):Promise.resolve(active))
  render(<RouterProvider router={createMemoryRouter([{path:'/content/bulletins/:issueId/online/:series/:contentLocale',element:<EditorProviders><OnlineBulletinEditorPage/></EditorProviders>}],{initialEntries:['/content/bulletins/issue/online/general/zh-Hans']})}/>)
  await act(async()=>{})
  expect(screen.getByText('Unable to refresh. Showing the last confirmed status.')).toBeVisible()
  expect(screen.queryByText('The operation failed. Your edits are retained; check the current status before retrying.')).not.toBeInTheDocument()
  expect(screen.getByRole('link',{name:'View member edition'})).toBeVisible()
  expect(screen.queryByRole('link',{name:'Simplified online'})).not.toBeInTheDocument()
  offline=false
  await act(()=>vi.advanceTimersByTimeAsync(2000))
  expect(screen.queryByText('Unable to refresh. Showing the last confirmed status.')).not.toBeInTheDocument()
  expect(api.startOnlineBulletinConversion).not.toHaveBeenCalled();expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
 }finally{vi.useRealTimers()}
})
it('refreshes own Hans availability after a successful receipt for a stopped operation without treating the receipt as current availability',async()=>{
 const {source:published,target:saved}=await import('./simplified-publication-fixtures')
 const source={...published,pdfStatus:'draft'},initial={...saved,canonicalMetadata:state.canonicalMetadata,draftStatus:'ready',confirmed:false},now='2026-11-14T10:00:00Z'
 let committed=false,reads=0
 getBulletin.mockImplementation(async()=>({id:'issue',issueNumber:1747,version:5,publicationOutcome:{status:committed?'published':'draft',availability:{pdf:false,traditional:true,simplified:committed},current:{pdf:false,traditional:true,simplified:committed}}}))
 api.getOnlineBulletinState.mockImplementation(edition=>Promise.resolve(edition.contentLocale==='zh-Hant'?source:(reads++,committed?{...initial,version:10,publishedRevision:4}:initial)))
 api.recoverSimplifiedOnlineBulletinPublication.mockImplementation(async(_edition,version,input,key)=>{committed=true;return {replayed:false,receipt:{id:'44444444-4444-4444-8444-444444444444',authorizationId:'55555555-5555-4555-8555-555555555555',operationKey:key,documentId:input.targetDocumentId,canonicalVersion:input.canonicalVersion,onlineVersion:version,revision:input.revision,layoutValidationHash:input.layoutValidationHash,publicationOperationId:input.publicationOperationId,source:input.source,outcome:'published',createdAt:now},publication:{documentId:input.targetDocumentId,revision:input.revision,version:version+1}}})
 render(<RouterProvider router={createMemoryRouter([{path:'/content/bulletins/:issueId/online/:series/:contentLocale',element:<EditorProviders><OnlineBulletinEditorPage/></EditorProviders>}],{initialEntries:['/content/bulletins/issue/online/general/zh-Hans']})}/>)
 await screen.findByRole('heading',{name:'Edit online bulletin'})
 const details=document.querySelector<HTMLDetailsElement>('.online-header-more')!;details.open=true;fireEvent(details,new Event('toggle'))
 fireEvent.click(await screen.findByRole('button',{name:'Check current publication evidence'}))
 fireEvent.click(await screen.findByRole('button',{name:'Publish this saved Simplified draft'}))
 await screen.findByText('The original publication receipt is confirmed. Current availability is shown separately.')
 expect(await screen.findByRole('link',{name:'View member edition'})).toBeVisible()
 expect(screen.queryByRole('link',{name:'Simplified online'})).not.toBeInTheDocument()
 expect(screen.queryByRole('link',{name:'PDF'})).not.toBeInTheDocument()
 expect(reads).toBeGreaterThanOrEqual(3)
 expect(api.recoverSimplifiedOnlineBulletinPublication).toHaveBeenCalledTimes(1)
 expect(api.startOnlineBulletinConversion).not.toHaveBeenCalled();expect(api.startOnlineBulletinExtraction).not.toHaveBeenCalled();expect(api.confirmOnlineBulletin).not.toHaveBeenCalled();expect(api.publishOnlineBulletin).not.toHaveBeenCalled()
})

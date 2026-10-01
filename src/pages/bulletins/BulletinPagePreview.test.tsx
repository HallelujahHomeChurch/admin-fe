import {render,screen,fireEvent,waitFor} from '@testing-library/react'
import {describe,it,expect,vi} from 'vitest'
import {LocaleProvider} from '../../preferences/locale-context'
import {BulletinPagePreview} from './BulletinPagePreview'
import {BULLETIN_RENDERER_V1_DIGEST} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinDocument} from '@hallelujahhomechurch/hhc-web-client'
import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist'

vi.mock('pdfjs-dist',()=>({GlobalWorkerOptions:{},getDocument:vi.fn()}))
const document:OnlineBulletinDocument={issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:1,components:[],pages:[{id:'p',width:600,height:800}],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:BULLETIN_RENDERER_V1_DIGEST,assets:[],pages:[{pageId:'p',slots:[]}]}}
describe('bulletin preview',()=>{
  it('shows the shared synthetic watermark without adding selectable trace text',()=>{
    const {container}=render(<LocaleProvider><BulletinPagePreview document={document} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={vi.fn()}/></LocaleProvider>)
    expect(screen.getByText('Watermark preview · DEMO')).toBeVisible()
    expect(container.querySelector('[data-reader-watermark]')).toHaveAttribute('aria-hidden','true')
    expect(container.textContent).not.toContain('DEMO-0000-0000-0000')
  })
  it('disables source overlay on checksum mismatch and aborts the PDF task when leaving',async()=>{
    const destroy=vi.fn().mockResolvedValue(undefined)
    vi.mocked(getDocument).mockReturnValue({promise:Promise.resolve({numPages:1,getPage:()=>new Promise(()=>{})}),destroy} as never)
    const load=vi.fn().mockResolvedValue({bytes:new ArrayBuffer(8),checksum:'c'.repeat(64),canonicalVersion:2})
    render(<LocaleProvider><BulletinPagePreview document={document} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={load}/></LocaleProvider>)
    fireEvent.click(screen.getByRole('button',{name:'Original PDF'}))
    await screen.findByText('This revision comes from a different PDF. Overlay is disabled.')
    expect(screen.getByRole('button',{name:'Overlay'})).toBeDisabled()
    expect(GlobalWorkerOptions.workerSrc).not.toMatch(/^(https?:|blob:)/)
    fireEvent.click(screen.getByRole('button',{name:'Online'}))
    expect(load.mock.calls[0]![0].aborted).toBe(true)
    expect(destroy).toHaveBeenCalled()
  })
  it('starts each new page at the top after scrolling',()=>{
    const content=structuredClone(document);content.pages.push({id:'p2',width:600,height:800});content.layoutManifest.pages.push({pageId:'p2',slots:[]})
    const {container}=render(<LocaleProvider><BulletinPagePreview document={content} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={vi.fn()}/></LocaleProvider>)
    const scroll=container.querySelector('.online-preview-scroll')!;scroll.scrollTop=400
    fireEvent.click(screen.getByRole('button',{name:'Next'}))
    expect(scroll.scrollTop).toBe(0)
  })
  it('keeps online preview available when the protected source fails',async()=>{
    const load=vi.fn().mockRejectedValue(new Error('unauthorized'))
    render(<LocaleProvider><BulletinPagePreview document={document} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={load}/></LocaleProvider>)
    expect(screen.getByRole('button',{name:'Desktop'})).toBeVisible()
    expect(screen.getByRole('button',{name:'iPad'})).toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'Original PDF'}))
    await screen.findByText('Current PDF is unavailable. Online content remains available.')
    fireEvent.click(screen.getByRole('button',{name:'Online'}))
    await waitFor(()=>expect(screen.getByRole('region',{name:'Preview'}).querySelector('[data-bulletin-page]')).not.toBeNull())
  })
})

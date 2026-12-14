import {render,screen,fireEvent,waitFor} from '@testing-library/react'
import {describe,it,expect,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {LocaleProvider} from '../../preferences/locale-context'
import {BulletinPagePreview} from './BulletinPagePreview'
import {BULLETIN_RENDERER_V1_DIGEST,BULLETIN_RENDERER_V4_DIGEST,BULLETIN_RENDERER_V5_DIGEST,BULLETIN_RENDERER_V13_DIGEST} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinDocument} from '@hallelujahhomechurch/hhc-web-client'
import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist'
import {editableComponents,newBlock} from './online-content'

const bulletinCss = ['bulletin-paper.css', 'bulletin-paper-v2.css', 'bulletin-paper-v7.css', 'bulletin-ebook.css'].map(file => readFileSync(new URL(import.meta.resolve(`@hallelujahhomechurch/ui/${file}`)), 'utf8')).join('\n')

vi.mock('pdfjs-dist',()=>({GlobalWorkerOptions:{},getDocument:vi.fn()}))
const sourcePaper = vi.hoisted(() => ({enabled: false}))
vi.mock('@hallelujahhomechurch/ui', async importOriginal => {
  const actual = await importOriginal<typeof import('@hallelujahhomechurch/ui')>()
  return {...actual, getBulletinRendererCapabilities: (version: string) => ({
    ...actual.getBulletinRendererCapabilities(version),
    ...(sourcePaper.enabled && {ownsPaperGeometry: true}),
  })}
})

const document:OnlineBulletinDocument={issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:1,components:[],pages:[{id:'p',width:600,height:800}],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:BULLETIN_RENDERER_V1_DIGEST,assets:[],pages:[{pageId:'p',slots:[]}]}}
describe('bulletin preview',()=>{
  it('shows source-verified V13 topics and scripture emphasis in paper and editable mobile previews',()=>{
    const raw=structuredClone(document),topic=newBlock(),quote=newBlock(),verse=newBlock()
    const box={x:.1,y:.2,width:.7,height:.03}
    topic.sentences[0]!.spans=[{text:'篇內小標',fontRole:'emphasis'}]
    topic.sentences[0]={...topic.sentences[0]!,source:{page:1,box,framedTopic:true}}
    quote.scriptureQuote=true
    quote.sentences[0]!.spans=[{text:'引文',fontRole:'emphasis'}]
    verse.sentences[0]!.spans=[{text:'我若不信',fontRole:'scripture'},{text:'恩惠',fontRole:'emphasis'}]
    raw.components=[{id:'cover',type:'cover',cover:{welcome:[],worship:[],work:[],wordQuestions:[],weeklyVerses:[verse]}},
      {id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[topic,quote]}}]
    raw.templateSnapshot={version:1,visionMission:'福音',visionFellowship:'同行',visionCommitment:'愛'}
    raw.layoutManifest.rendererVersion='v13'
    raw.layoutManifest.rendererArtifactSha256=BULLETIN_RENDERER_V13_DIGEST
    raw.layoutManifest.pages[0]!.slots=[verse,topic,quote].map((block,index)=>({id:block.id,componentId:block===verse?'cover':'body',blockId:block.id,box:{...box,y:.1*index},
      fragments:[{sentenceId:block.sentences[0]!.id,start:0,end:block.sentences[0]!.spans.reduce((sum,span)=>sum+Array.from(span.text).length,0)}]}))
    const editable={...raw,components:editableComponents(raw.components)}
    const props={canonicalMetadata:{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'},loadSource:vi.fn()}
    const preview=(content:OnlineBulletinDocument,sourceDocument?:OnlineBulletinDocument)=><LocaleProvider><BulletinPagePreview {...props} document={content} sourceDocument={sourceDocument}/></LocaleProvider>
    const {container,rerender}=render(preview(raw))
    expect(container.querySelector('[data-framed-topic]')).toHaveTextContent(/^篇內小標$/)
    expect(container.querySelectorAll('[data-scripture-emphasis]')).toHaveLength(2)
    rerender(preview(editable,raw))
    expect(container.querySelector('[data-framed-topic]')).toHaveTextContent(/^篇內小標$/)
    fireEvent.click(screen.getByRole('button',{name:'Mobile'}))
    expect(container.querySelector('h3[data-framed-topic]')).toHaveTextContent(/^篇內小標$/)
    expect(container.querySelectorAll('[data-scripture-emphasis]')).toHaveLength(2)
    const body=editable.components[1]
    if(body?.type!=='bodySection')throw new Error('invalid fixture')
    expect(body.bodySection.blocks[1]).not.toHaveProperty('scriptureQuote')
    body.bodySection.blocks[0]!.sentences[0]!.spans[0]!.text='改寫標題'
    body.bodySection.blocks[1]!.sentences[0]!.spans[0]!.text='改寫講解'
    rerender(preview({...editable},raw))
    expect(container.querySelector('[data-framed-topic]')).toBeNull()
    expect(container.querySelectorAll('[data-scripture-emphasis]')).toHaveLength(1)
    const projected={...editable,topicBlockIds:[topic.id]}
    rerender(preview(projected))
    expect(container.querySelector('h3[data-framed-topic]')).toHaveTextContent('改寫標題')
  })
  it('keeps controls and the scrollable paper in the same sticky frame',()=>{
    const editorCss=readFileSync('src/pages/bulletins/online-editor.css','utf8')
    const {container}=render(<><style>{editorCss}</style><LocaleProvider><BulletinPagePreview document={document} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={vi.fn()}/></LocaleProvider></>)
    const frame=container.querySelector<HTMLElement>('.online-preview-frame')
    expect(frame).not.toBeNull()
    expect(frame).toContainElement(screen.getByRole('button',{name:'Online'}))
    expect(frame).toContainElement(screen.getByRole('button',{name:'Next'}))
    expect(frame).toContainElement(container.querySelector('.online-preview-scroll'))
    expect(getComputedStyle(frame!).position).toBe('sticky')
  })
  it('centers retained text and titles on desktop and iPad without changing original PDF evidence',()=>{
    const content=structuredClone(document),block=newBlock()
    block.sentences[0]!.spans=[{text:'Body text',fontRole:'body'}]
    block.sentences[0]={...block.sentences[0]!,source:{page:1,box:{x:.14,y:.3,width:.8,height:.1}}}
    content.components=[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}}]
    content.layoutManifest.pages[0]!.slots=[{id:'body-slot',componentId:'body',blockId:block.id,box:{x:.14,y:.3,width:.8,height:.1},fragments:[{sentenceId:block.sentences[0]!.id,start:0,end:9}]}]
    content.layoutManifest.pages[0]!.fixedSlots=[{id:'title',element:'title',style:block.style,box:{x:.2,y:.1,width:.6,height:.1}}]
    const before=structuredClone(content)
    const {container}=render(<LocaleProvider><BulletinPagePreview document={content} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={vi.fn()}/></LocaleProvider>)
    for(const device of ['Desktop','iPad']){
      fireEvent.click(screen.getByRole('button',{name:device}))
      expect(parseFloat(container.querySelector<HTMLElement>('[data-block-id]')!.style.left)).toBeCloseTo(10)
      expect(parseFloat(container.querySelector<HTMLElement>('[data-fixed-element="title"]')!.style.left)).toBeCloseTo(16)
      expect(screen.getByText('Body text')).toBeVisible()
    }
    fireEvent.click(screen.getByRole('button',{name:'Mobile'}))
    expect(container.querySelector('[data-bulletin-mode="paper"]')).toBeNull()
    expect(screen.getByText('Body text')).toBeVisible()
    expect(content).toEqual(before)
  })
  it('compares the same physical page when a source-positioned sentence continues from an earlier page',async()=>{
    sourcePaper.enabled = true
    try {
      const content=structuredClone(document),block=newBlock()
      block.sentences[0]!.spans=[{text:'Two lines',fontRole:'body'}]
      block.sentences[0]={...block.sentences[0]!,source:{page:1,box:{x:.1,y:.2,width:.7,height:.04}}}
      content.sourcePageCount=2
      content.pages.push({id:'p2',width:600,height:800})
      content.components=[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}}]
      const slot={id:'continuation',componentId:'body',blockId:block.id,box:{x:.1,y:.2,width:.7,height:.04},fragments:[{sentenceId:block.sentences[0]!.id,start:4,end:9}]}
      content.layoutManifest.pages.push({pageId:'p2',slots:[slot]})
      const getPage=vi.fn().mockResolvedValue({getViewport:()=>({width:600,height:800}),render:()=>({promise:Promise.resolve(),cancel:vi.fn()})})
      vi.mocked(getDocument).mockReturnValueOnce({promise:Promise.resolve({numPages:2,getPage}),destroy:async()=>{}} as never)
      const loadSource=vi.fn().mockResolvedValue({bytes:new ArrayBuffer(8),checksum:content.sourceAssetChecksum,canonicalVersion:2})
      render(<LocaleProvider><BulletinPagePreview document={content} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={loadSource}/></LocaleProvider>)
      fireEvent.click(screen.getByRole('button',{name:'Next'}))
      fireEvent.click(screen.getByRole('button',{name:'Original PDF'}))
      await waitFor(()=>expect(getPage).toHaveBeenCalledWith(2))
      expect(screen.getByLabelText('Current uploaded PDF 2')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button',{name:'Online'}))
      expect(screen.getByText('lines')).toBeVisible()
    } finally {sourcePaper.enabled = false}
  })
  it('keeps the manually browsed page when switching between online, original and overlay previews',async()=>{
    const content=structuredClone(document)
    content.sourcePageCount=3
    const blocks=[newBlock(),newBlock(),newBlock()]
    blocks.forEach((block,index)=>{block.sentences[0]={...block.sentences[0]!,spans:[{text:`Page ${index+1} text`,fontRole:'body'}],source:{page:index+1,box:{x:.1,y:.2,width:.7,height:.04}}}})
    content.components=blocks.map((block,index)=>({id:`section-${index}`,type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}}))
    content.pages=blocks.map((_,index)=>({id:`p${index+1}`,width:600,height:800}))
    content.layoutManifest.pages=blocks.map((block,index)=>({pageId:`p${index+1}`,slots:[{id:`slot-${index}`,componentId:`section-${index}`,blockId:block.id,box:{x:.1,y:.2,width:.7,height:.04},fragments:[{sentenceId:block.sentences[0]!.id,start:0,end:11}]}]}))
    vi.mocked(getDocument).mockReturnValue({promise:Promise.resolve({numPages:3,getPage:()=>new Promise(()=>{})}),destroy:vi.fn().mockResolvedValue(undefined)} as never)
    render(<LocaleProvider><BulletinPagePreview document={content} selectedComponent="section-0" canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={vi.fn().mockResolvedValue({bytes:new ArrayBuffer(8),checksum:content.sourceAssetChecksum,canonicalVersion:2})}/></LocaleProvider>)
    fireEvent.click(screen.getByRole('button',{name:'Next'}))
    expect(screen.getByText('Page 2 / 3')).toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'Original PDF'}))
    expect(await screen.findByLabelText('Current uploaded PDF 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Overlay'}))
    expect(screen.getByText('Page 2 / 3')).toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'Online'}))
    expect(screen.getByText('Page 2 / 3')).toBeVisible()
    expect(screen.getByText('Page 2 text')).toBeVisible()
  })
  it('locates the selected sentence when source evidence arrives after opening overlay',async()=>{
    const content=structuredClone(document)
    content.sourcePageCount=4
    const block=newBlock();block.sentences[0]!.spans=[{text:'Body text',fontRole:'body'}]
    content.components=[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}}]
    content.pages.push({id:'p2',width:600,height:800})
    content.layoutManifest.pages.push({pageId:'p2',slots:[{id:'body-slot',componentId:'body',blockId:block.id,box:{x:.1,y:.2,width:.7,height:.04},fragments:[{sentenceId:block.sentences[0]!.id,start:0,end:9}]}]})
    vi.mocked(getDocument).mockReturnValue({promise:Promise.resolve({numPages:4,getPage:()=>new Promise(()=>{})}),destroy:vi.fn().mockResolvedValue(undefined)} as never)
    const props={document:content,selectedComponent:'body',selectedSentence:block.sentences[0]!.id,canonicalMetadata:{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'},loadSource:vi.fn().mockResolvedValue({bytes:new ArrayBuffer(8),checksum:content.sourceAssetChecksum,canonicalVersion:2})}
    const {rerender}=render(<LocaleProvider><BulletinPagePreview {...props}/></LocaleProvider>)
    fireEvent.click(screen.getByRole('button',{name:'Overlay'}))
    expect(await screen.findByLabelText('Current uploaded PDF 2')).toBeInTheDocument()
    const sourceDocument=structuredClone(content)
    const sourceBody=sourceDocument.components[0]!
    if(sourceBody.type!=='bodySection')throw new Error('Expected body fixture')
    sourceBody.bodySection.blocks[0]!.sentences[0]={...sourceBody.bodySection.blocks[0]!.sentences[0]!,source:{page:4,box:{x:.1,y:.2,width:.7,height:.04}}}
    rerender(<LocaleProvider><BulletinPagePreview {...props} sourceDocument={sourceDocument}/></LocaleProvider>)
    expect(screen.getByLabelText('Current uploaded PDF 4')).toBeInTheDocument()
  })
  it('pads and separates paper back panels after an unframed summary without changing mobile content',()=>{
    const content=structuredClone(document)
    const blocks=[newBlock(),newBlock(),newBlock()]
    content.components=(['backSummary','announcements','victoriesAndPrayers'] as const).map((type,index)=>({id:type,type,items:[{id:type,blocks:[blocks[index]!]}]}))
    content.layoutManifest.pages[0]!.slots=content.components.map((component,index)=>({id:component.id,componentId:component.id,blockId:blocks[index]!.id,box:{x:.1,y:.1+index*.2,width:.8,height:.2},fragments:[]}))
    content.layoutManifest.pages[0]!.fixedSlots=(['announcementsFrame','prayersFrame'] as const).map((element,index)=>({id:element,element,style:blocks[0]!.style,box:{x:.1,y:.3+index*.2,width:.8,height:.2}}))
    const original=structuredClone(content)
    const {container}=render(<LocaleProvider><BulletinPagePreview document={content} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={vi.fn()}/></LocaleProvider>)
    for(const device of ['Desktop','iPad']){
      fireEvent.click(screen.getByRole('button',{name:device}))
      const frame=container.querySelector<HTMLElement>('[data-fixed-element="announcementsFrame"]')!
      const summary=container.querySelector<HTMLElement>('[data-fixed-element="summaryFrame"]')!
      expect(parseFloat(frame.style.left)).toBeCloseTo(9)
      expect(summary).not.toBeNull()
      expect(parseFloat(summary.style.top)).toBeCloseTo(9.25)
      expect(parseFloat(summary.style.height)).toBeCloseTo(172)
      expect(parseFloat(frame.style.top)-parseFloat(summary.style.top)-parseFloat(summary.style.height)/800*100).toBeCloseTo(1.5)
    }
    fireEvent.click(screen.getByRole('button',{name:'Mobile'}))
    expect(container.querySelector('[data-fixed-element="announcementsFrame"]')).toBeNull()
    expect(content).toEqual(original)
  })
  it('matches the reader shadow-free masthead and article headings without changing content',()=>{
    const content=structuredClone(document)
    Object.assign(content.layoutManifest,{rendererVersion:'v7',rendererArtifactSha256:'cc55a5bd97412c64f90205f1cf8d9c27530d9fb2fedf2cd5b2e23a2435152c85'})
    const style=newBlock().style,box={x:.1,y:.1,width:.8,height:.1}
    content.pages.push({id:'p2',width:600,height:800})
    content.layoutManifest.pages[0]!.fixedSlots=[{id:'masthead',element:'masthead',style,box}]
    content.layoutManifest.pages.push({pageId:'p2',slots:[],fixedSlots:[{id:'title',element:'title',style,box},{id:'subtitle',element:'subtitle',style,box:{...box,y:.3}}]})
    const original=JSON.stringify(content)
    const editorCss=readFileSync('src/pages/bulletins/online-editor.css','utf8')
    const {container}=render(<><style>{bulletinCss+'\n'+editorCss}</style><LocaleProvider><BulletinPagePreview document={content} canonicalMetadata={{title:'Article title',subtitle:'Article subtitle',issueNumber:1,date:'2026-10-01'}} loadSource={vi.fn()}/></LocaleProvider></>)
    expect(getComputedStyle(container.querySelector('[data-fixed-element="masthead"]')!).textShadow).toMatch(/^(none|rgba\(0, 0, 0, 0\))$/)
    fireEvent.click(screen.getByRole('button',{name:'Next'}))
    const headings=container.querySelectorAll('[data-body-canonical-art] [data-sentence-id]')
    expect(headings).toHaveLength(2)
    for(const heading of headings)expect(getComputedStyle(heading).textShadow).toMatch(/^(none|rgba\(0, 0, 0, 0\))$/)
    expect(JSON.stringify(content)).toBe(original)
  })
  it.each((['zh-Hant','zh-Hans'] as const).flatMap(locale=>(['v7','v8'] as const).map(version=>[locale,version] as const)))('previews %s %s emphasis with the same serif family on paper and mobile',(contentLocale,rendererVersion)=>{
    const content=structuredClone(document)
    content.contentLocale=contentLocale
    content.templateVersion=content.layoutManifest.templateVersion=contentLocale==='zh-Hans'?'v2':'v1'
    Object.assign(content.layoutManifest,{rendererVersion,rendererArtifactSha256:rendererVersion==='v8'?'646c849b47e87cc3607abccd3e92ad60a432bc55d8b1835f97c5b34ca2793c66':'cc55a5bd97412c64f90205f1cf8d9c27530d9fb2fedf2cd5b2e23a2435152c85'})
    const block=newBlock()
    block.sentences[0]!.spans=[{text:'強調𥚃面',fontRole:'emphasis'}]
    content.components=[{id:'summary',type:'backSummary',items:[{id:'item',blocks:[block]}]}]
    content.layoutManifest.pages[0]!.slots=[{id:'slot',componentId:'summary',blockId:block.id,box:{x:.1,y:.1,width:.8,height:.1},fragments:[{sentenceId:block.sentences[0]!.id,start:0,end:4}]}]
    const original=JSON.stringify(content)
    const {container}=render(<><style>{bulletinCss}</style><LocaleProvider><BulletinPagePreview document={content} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={vi.fn()}/></LocaleProvider></>)
    for(const device of ['Desktop','iPad','Mobile']){
      fireEvent.click(screen.getByRole('button',{name:device}))
      const emphasis=container.querySelector<HTMLElement>('[data-font-role="emphasis"]')!
      expect(emphasis).toHaveTextContent('強調𥚃面')
      expect(emphasis.style.fontFamily).toContain('HHC Weekly Serif')
      expect(emphasis.style.fontFamily).not.toContain('Kai')
      expect(getComputedStyle(emphasis).fontWeight).toBe('700')
    }
    expect(JSON.stringify(content)).toBe(original)
  })
  it('opens an explicitly requested original page even without an editable component',async()=>{
    const content={...structuredClone(document),sourcePageCount:8}
    vi.mocked(getDocument).mockReturnValue({promise:Promise.resolve({numPages:8,getPage:()=>new Promise(()=>{})}),destroy:vi.fn().mockResolvedValue(undefined)} as never)
    const props={document:content,canonicalMetadata:{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'},loadSource:vi.fn().mockResolvedValue({bytes:new ArrayBuffer(8),checksum:content.sourceAssetChecksum,canonicalVersion:2})}
    const {rerender}=render(<LocaleProvider><BulletinPagePreview {...props} sourcePageRequest={{page:7}}/></LocaleProvider>)
    expect(await screen.findByLabelText('Current uploaded PDF 7')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Previous'}))
    expect(screen.getByLabelText('Current uploaded PDF 6')).toBeInTheDocument()
    rerender(<LocaleProvider><BulletinPagePreview {...props} sourcePageRequest={{page:7}}/></LocaleProvider>)
    expect(screen.getByLabelText('Current uploaded PDF 7')).toBeInTheDocument()
  })
  it('locates the exact sentence in a multi-page component in paper and source overlay',async()=>{
    const content=structuredClone(document)
    content.sourcePageCount=4
    const first=newBlock(),last=newBlock()
    for(const [block,page] of [[first,1],[last,4]] as const){block.sentences[0]={...block.sentences[0]!,spans:[{text:'Text',fontRole:'body'}],source:{page,box:{x:.1,y:.2,width:.7,height:.04}}}}
    content.components=[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[first,last]}}]
    content.pages.push({id:'p2',width:600,height:800})
    content.layoutManifest.pages=[first,last].map((block,index)=>({pageId:content.pages[index]!.id,slots:[{id:`slot${index}`,componentId:'body',blockId:block.id,box:{x:.1,y:.1,width:.8,height:.1},fragments:[{sentenceId:block.sentences[0]!.id,start:0,end:4}]}]}))
    vi.mocked(getDocument).mockReturnValue({promise:Promise.resolve({numPages:4,getPage:async()=>({getViewport:()=>({width:600,height:800}),render:()=>({promise:Promise.resolve(),cancel:vi.fn()})})}),destroy:vi.fn().mockResolvedValue(undefined)} as never)
    const props={document:content,selectedComponent:'body',canonicalMetadata:{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'},loadSource:vi.fn().mockResolvedValue({bytes:new ArrayBuffer(8),checksum:content.sourceAssetChecksum,canonicalVersion:2})}
    const {rerender}=render(<LocaleProvider><BulletinPagePreview {...props} selectedSentence={last.sentences[0]!.id} selectedBlock={last.id}/></LocaleProvider>)
    expect(screen.getByText('Page 2 / 2')).toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'Overlay'}))
    expect(await screen.findByRole('button',{name:`Source ${last.sentences[0]!.id}`})).toHaveAttribute('aria-current','true')
    expect(screen.getByText('Page 4 / 4')).toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'Online'}))
    expect(screen.getByText('Page 2 / 2')).toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'Overlay'}))
    expect(screen.getByText('Page 4 / 4')).toBeVisible()
    rerender(<LocaleProvider><BulletinPagePreview {...props} selectedSentence={first.sentences[0]!.id} selectedBlock={first.id}/></LocaleProvider>)
    expect(await screen.findByRole('button',{name:`Source ${first.sentences[0]!.id}`})).toHaveAttribute('aria-current','true')
    expect(screen.getByText('Page 1 / 4')).toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'Next'}))
    rerender(<LocaleProvider><BulletinPagePreview {...props} selectedSentence="missing-sentence" selectedBlock={last.id}/></LocaleProvider>)
    expect(screen.getByText('Page 2 / 4')).toBeVisible()
    expect(window.document.querySelector('.online-source-evidence[aria-current="true"]')).toBeNull()
  })
  it.each(['v1','v4','v5','v6'] as const)('uses the reader mobile presentation for %s without removing canonical metadata or article content',(rendererVersion)=>{
    const content=structuredClone(document)
    Object.assign(content.layoutManifest,{rendererVersion,rendererArtifactSha256:rendererVersion==='v6'?'142cdc601bfb33e2715b46efea7823bac8ee89b1b9620f5186599e34a4363d27':rendererVersion==='v5'?BULLETIN_RENDERER_V5_DIGEST:rendererVersion==='v4'?BULLETIN_RENDERER_V4_DIGEST:BULLETIN_RENDERER_V1_DIGEST})
    const textBlock=(text:string)=>{const block=newBlock();block.sentences[0]!.spans[0]!.text=text;return block}
    const style=newBlock().style
    content.layoutManifest.pages[0]!.fixedSlots=(['title','subtitle','date','issueNumber','visionMission','pastor','masthead'] as const).map(element=>({id:element,element,style,box:{x:.1,y:.1,width:.8,height:.05}}))
    content.components=[
      {id:'cover',type:'cover',cover:{welcome:[textBlock('Welcome prose')],worship:[],work:[],wordQuestions:[],weeklyVerses:[textBlock('Weekly scripture')]}},
      {id:'body',type:'bodySection',bodySection:{kind:'sermon',title:textBlock('Article heading'),contributors:[{role:'speaker',name:textBlock('Article speaker')}],header:{lectureDate:textBlock('Hidden lecture date'),contributors:[{role:'editor',name:textBlock('Hidden editor')}]},blocks:[textBlock('Article prose')]}},
      {id:'songs',type:'hymnLyrics',hymnLyrics:{hymns:[{id:'song',title:textBlock('Song title'),sections:[{id:'verse',kind:'verse',lines:[textBlock('Song lyric')]}]}]}},
      {id:'back',type:'backSummary',items:[{id:'summary',blocks:[textBlock('Summary prose')]}]},
    ]
    const original=JSON.stringify(content)
    const {container}=render(<LocaleProvider><BulletinPagePreview document={content} canonicalMetadata={{title:'Cover title',subtitle:'Cover subtitle',issueNumber:1741,date:'2026-10-04'}} loadSource={vi.fn()}/></LocaleProvider>)
    expect(container.querySelector('[data-bulletin-mode="paper"]')).not.toBeNull()
    for(const device of ['Desktop','iPad']){
      fireEvent.click(screen.getByRole('button',{name:device}))
      const toggle=screen.getByRole('button',{name:'Continuous reading'})
      fireEvent.click(toggle)
      expect(container.querySelectorAll('.hhc-reading-edition [data-chapter]')).toHaveLength(4)
      expect(container.querySelector('[data-reader-watermark]')).not.toBeNull()
      fireEvent.click(toggle)
      expect(container.querySelector('[data-bulletin-mode="paper"]')).not.toBeNull()
    }
    fireEvent.click(screen.getByRole('button',{name:'Mobile'}))
    expect(container.querySelector('[data-fixed-element="pastor"]')).toBeNull()
    expect(container.querySelector('[data-fixed-element="masthead"]')).not.toBeNull()
    for(const name of ['welcomeLabel','worshipLabel','workLabel','wordLabel'])expect(container.querySelector(`[data-fixed-element="${name}"]`)?.textContent).not.toMatch(/[：:]\s*$/)
    expect(screen.queryByText('Hidden lecture date')).not.toBeInTheDocument()
    expect(screen.queryByText('Hidden editor')).not.toBeInTheDocument()
    expect(container.querySelector('.hhc-ebook-body-heading')).toHaveTextContent('Article heading～ Article speaker')
    for(const text of ['Cover title','Cover subtitle','Welcome prose','Weekly scripture','Article prose','Song lyric','Summary prose'])expect(screen.getByText(text)).toBeInTheDocument()
    expect(container.querySelectorAll('.hhc-bulletin-ebook')).toHaveLength(4)
    expect(JSON.stringify(content)).toBe(original)
    fireEvent.click(screen.getByRole('button',{name:'iPad'}))
    expect(container.querySelector('[data-bulletin-mode="paper"]')).not.toBeNull()
    expect(container.querySelector('.hhc-bulletin-ebook')).toBeNull()
  })
  it.each(['zh-Hant','zh-Hans'] as const)('keeps V6 historical %s headers and source anchors in desktop, iPad and ebook previews',async contentLocale=>{
    const content=structuredClone(document),hans=contentLocale==='zh-Hans'
    content.contentLocale=contentLocale;content.templateVersion=hans?'v2':'v1';content.sourcePageCount=2
    Object.assign(content.layoutManifest,{templateVersion:content.templateVersion,rendererVersion:'v6',rendererArtifactSha256:'142cdc601bfb33e2715b46efea7823bac8ee89b1b9620f5186599e34a4363d27'})
    const rows=hans?[
      ['historicalVision','一个异象：合一与宣教'],['historicalGospelGoals','两个目标：福音为华人、华人为福音'],['historicalActions','三个行动：共同生活、爱与成全、恩膏传承'],['historicalCommitment','四个坚持：宣教主导、灵恩神学、团队事奉、门徒训练'],
    ] as const:[
      ['historicalVision','一個異象：合一與宣教'],['historicalGoals','兩個目標：宣教為中國、中國為宣教'],['historicalActions','三個行動：共同生活、愛與成全、恩膏傳承'],['historicalCommitment','四個堅持：宣教主導、靈恩神學、團隊事奉、門徒訓練'],
    ] as const
    const welcome=newBlock(),paragraph=newBlock()
    welcome.sentences[0]!.spans[0]!.text='Welcome sentence'
    paragraph.sentences[0]={...paragraph.sentences[0]!,spans:[{text:'Article prose',fontRole:'body'}],source:{page:2,box:{x:.1,y:.2,width:.7,height:.04}}}
    content.components=[{id:'cover',type:'cover',cover:{welcome:[welcome],worship:[],work:[],wordQuestions:[],weeklyVerses:[]}},{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[paragraph]}}]
    content.pages.push({id:'p2',width:600,height:800})
    content.layoutManifest.pages[0]!.fixedSlots=rows.map(([element],index)=>({id:element,element,style:{...welcome.style,fontSize:9.6,lineHeight:12},box:{x:.422+index*.0336,y:.1465+index*.019,width:.48-index*.0336,height:.02}}))
    content.layoutManifest.pages=[welcome,paragraph].map((block,index)=>({...content.layoutManifest.pages[index],pageId:content.pages[index]!.id,slots:[{id:`slot${index}`,componentId:index?'body':'cover',blockId:block.id,box:{x:.1,y:.3,width:.8,height:.1},fragments:[{sentenceId:block.sentences[0]!.id,start:0,end:Array.from(block.sentences[0]!.spans[0]!.text).length}]}]}))
    const original=JSON.stringify(content)
    vi.mocked(getDocument).mockReturnValue({promise:Promise.resolve({numPages:2,getPage:()=>new Promise(()=>{})}),destroy:vi.fn().mockResolvedValue(undefined)} as never)
    const props={document:content,canonicalMetadata:{title:'Cover title',subtitle:'',issueNumber:1738,date:'2026-09-13'},loadSource:vi.fn().mockResolvedValue({bytes:new ArrayBuffer(8),checksum:content.sourceAssetChecksum,canonicalVersion:2})}
    const {container,rerender}=render(<LocaleProvider><BulletinPagePreview {...props}/></LocaleProvider>)
    for(const [,text] of rows)expect(screen.getByText(text)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'iPad'}))
    for(const [,text] of rows)expect(screen.getByText(text)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Next'}))
    const anchor=container.querySelector(`[data-sentence-id="${paragraph.sentences[0]!.id}"]`)
    expect(anchor).toHaveTextContent('Article prose');expect(anchor).toHaveAttribute('data-fragment-start','0');expect(anchor).toHaveAttribute('data-fragment-end','13')
    fireEvent.click(screen.getByRole('button',{name:'Mobile'}))
    expect(container.querySelector('[data-fixed-element=visionMission]')).toHaveTextContent(hans?'异象使命':'異象使命')
    expect(container.querySelector(`[data-sentence-id="${paragraph.sentences[0]!.id}"]`)).toHaveAttribute('data-fragment-end','13')
    const root=window.document.documentElement,previousTheme=root.getAttribute('data-theme')
    try{
      root.setAttribute('data-theme','dark');rerender(<LocaleProvider><BulletinPagePreview {...props}/></LocaleProvider>)
    expect(container.querySelector('[data-fixed-element=visionMission]')).toHaveTextContent(hans?'异象使命':'異象使命')
      expect(container.querySelector(`[data-sentence-id="${paragraph.sentences[0]!.id}"]`)).toHaveAttribute('data-fragment-end','13')
      expect(JSON.stringify(content)).toBe(original)
    }finally{if(previousTheme===null)root.removeAttribute('data-theme');else root.setAttribute('data-theme',previousTheme)}
    rerender(<LocaleProvider><BulletinPagePreview {...props} sourcePageRequest={{page:2}}/></LocaleProvider>)
    expect(await screen.findByLabelText(`${hans?'Traditional Chinese source PDF':'Current uploaded PDF'} 2`)).toBeInTheDocument()
    expect(JSON.stringify(content)).toBe(original)
  })
  it('labels provisional content as mobile reflow instead of selected desktop',()=>{
    render(<LocaleProvider><BulletinPagePreview dirty document={document} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={vi.fn()}/></LocaleProvider>)
    expect(screen.getByRole('button',{name:'Desktop'})).toBeDisabled()
    expect(screen.getByRole('button',{name:'Desktop'})).toHaveAttribute('aria-pressed','false')
    expect(screen.getByRole('button',{name:'Mobile'})).toHaveAttribute('aria-pressed','true')
  })
  it('locates the selected component on its layout page',()=>{
    const content=structuredClone(document)
    const block=newBlock();block.sentences[0]!.spans[0]!.text='Text'
    content.components.push({id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}})
    content.pages.push({id:'p2',width:600,height:800})
    content.layoutManifest.pages.push({pageId:'p2',slots:[{id:'slot',componentId:'body',blockId:block.id,box:{x:.1,y:.1,width:.8,height:.1},fragments:[{sentenceId:block.sentences[0]!.id,start:0,end:4}]}]})
    render(<LocaleProvider><BulletinPagePreview selectedComponent="body" document={content} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={vi.fn()}/></LocaleProvider>)
    expect(screen.getByText('Page 2 / 2')).toBeVisible()
  })
  it('shows the shared synthetic watermark without adding selectable trace text',()=>{
    const {container}=render(<LocaleProvider><BulletinPagePreview document={document} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={vi.fn()}/></LocaleProvider>)
    expect(screen.getByText('Watermark preview · DEMO')).toBeVisible()
    expect(container.querySelector('[data-reader-watermark]')).toHaveAttribute('aria-hidden','true')
    expect(container.textContent).not.toContain('DEMO-0000-0000-0000')
  })
  it('follows the selected component when a saved layout moves it to another page',()=>{
    const content=structuredClone(document)
    content.pages.push({id:'p2',width:600,height:800})
    const block=newBlock();block.sentences[0]!.spans[0]!.text='Text'
    content.components.push({id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}})
    const slot={id:'slot',componentId:'body',blockId:block.id,box:{x:.1,y:.1,width:.8,height:.1},fragments:[{sentenceId:block.sentences[0]!.id,start:0,end:4}]}
    content.layoutManifest.pages[0]!.slots.push(slot)
    content.layoutManifest.pages.push({pageId:'p2',slots:[]})
    const props={selectedComponent:'body',canonicalMetadata:{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'},loadSource:vi.fn()}
    const {rerender}=render(<LocaleProvider><BulletinPagePreview {...props} document={content}/></LocaleProvider>)
    expect(screen.getByText('Page 1 / 2')).toBeVisible()
    const updated=structuredClone(content)
    updated.layoutManifest.pages[0]!.slots=[]
    updated.layoutManifest.pages[1]!.slots.push(slot)
    rerender(<LocaleProvider><BulletinPagePreview {...props} document={updated}/></LocaleProvider>)
    expect(screen.getByText('Page 2 / 2')).toBeVisible()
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
  it.each(['reopen','replace source'])('%s without rendering a destroyed PDF document',async action=>{
    vi.mocked(getDocument).mockImplementation(()=>{
      let destroyed=false
      return {promise:Promise.resolve({numPages:24,getPage:()=>{
        if(destroyed)throw new TypeError("Cannot read properties of null (reading 'sendWithPromise')")
        return Promise.resolve({getViewport:()=>({width:600,height:800}),render:()=>({promise:Promise.resolve(),cancel:vi.fn()})})
      }}),destroy:async()=>{destroyed=true}} as never
    })
    const content={...document,sourcePageCount:24}
    const props={document:content,canonicalMetadata:{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'},loadSource:vi.fn().mockResolvedValue({bytes:new ArrayBuffer(8),checksum:content.sourceAssetChecksum,canonicalVersion:2})}
    const {rerender}=render(<LocaleProvider><BulletinPagePreview {...props} sourcePageRequest={{page:2}}/></LocaleProvider>)
    await waitFor(()=>expect(screen.getByLabelText('Current uploaded PDF 2')).toHaveAttribute('width','600'))
    if(action==='reopen')fireEvent.click(screen.getByRole('button',{name:'Online'}))
    const loadSource=action==='reopen'?props.loadSource:vi.fn().mockResolvedValue({bytes:new ArrayBuffer(8),checksum:content.sourceAssetChecksum,canonicalVersion:3})
    rerender(<LocaleProvider><BulletinPagePreview {...props} loadSource={loadSource} sourcePageRequest={{page:24}}/></LocaleProvider>)
    await waitFor(()=>expect(screen.getByLabelText('Current uploaded PDF 24')).toHaveAttribute('width','600'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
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
  it('retries a failed source request and selects the matching source sentence in overlay',async()=>{
    const content=structuredClone(document),block=newBlock()
    block.sentences[0]!.spans[0]!.text='Text'
    block.sentences[0]={...block.sentences[0]!,source:{page:1,box:{x:.1,y:.2,width:.7,height:.04}}}
    content.components.push({id:'body',type:'bodySection',bodySection:{kind:'sermon',title:newBlock(),blocks:[block]}})
    const renderPage=vi.fn().mockReturnValue({promise:Promise.resolve(),cancel:vi.fn()})
    vi.mocked(getDocument).mockReturnValue({promise:Promise.resolve({numPages:1,getPage:async()=>({getViewport:()=>({width:600,height:800}),render:renderPage})}),destroy:vi.fn().mockResolvedValue(undefined)} as never)
    const load=vi.fn().mockRejectedValueOnce(new Error('unavailable')).mockResolvedValue({bytes:new ArrayBuffer(8),checksum:content.sourceAssetChecksum,canonicalVersion:2})
    const select=vi.fn()
    render(<LocaleProvider><BulletinPagePreview document={content} canonicalMetadata={{title:'Title',subtitle:'',issueNumber:1,date:'2026-10-01'}} loadSource={load} onSelect={select}/></LocaleProvider>)
    fireEvent.click(screen.getByRole('button',{name:'Overlay'}))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button',{name:'Retry'}))
    const source=await screen.findByRole('button',{name:`Source ${block.sentences[0]!.id}`})
    fireEvent.click(source)
    expect(select).toHaveBeenCalledWith('body',block.sentences[0]!.id)
    expect(load).toHaveBeenCalledTimes(2)
    await waitFor(()=>expect(renderPage).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

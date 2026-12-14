import {BulletinDocumentRenderer,ReadingEdition,ReaderWatermark,Button,bulletinBlocks,bulletinPaperPresentation,getBulletinRendererCapabilities,type BulletinCanonicalMetadata} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinDocument} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useMemo,useRef,useState} from 'react'
import {GlobalWorkerOptions,getDocument,type PDFDocumentProxy} from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import '@hallelujahhomechurch/ui/bulletin-paper.css'
import '@hallelujahhomechurch/ui/bulletin-paper-v2.css'
import '@hallelujahhomechurch/ui/bulletin-paper-v7.css'
import '@hallelujahhomechurch/ui/bulletin-ebook.css'
import {withSourceEvidence} from './online-content'
import {useOnlineCopy} from './online-copy'

GlobalWorkerOptions.workerSrc=workerUrl
type SourcePDF={bytes:ArrayBuffer;checksum:string;canonicalVersion:number}

export function BulletinPagePreview({document:draft,sourceDocument,canonicalMetadata,loadSource,dirty=false,unsaved=dirty,onReview,onSelect,selectedComponent,selectedSentence,selectedBlock,sourcePageRequest}:{document:OnlineBulletinDocument;sourceDocument?:OnlineBulletinDocument;canonicalMetadata:BulletinCanonicalMetadata;loadSource:(signal:AbortSignal)=>Promise<SourcePDF>;dirty?:boolean;unsaved?:boolean;onReview?:()=>void;onSelect?:(componentId:string,sentenceId?:string)=>void;selectedComponent?:string;selectedSentence?:string;selectedBlock?:string;sourcePageRequest?:{page:number;view?:'online'}}) {
  const content=useMemo(()=>draft.layoutManifest.rendererVersion==='v13' && sourceDocument!==draft
    ? withSourceEvidence(draft,sourceDocument) : draft,[draft,sourceDocument])
  const c=useOnlineCopy()
  const sourceLabel=content.contentLocale==='zh-Hans'?c.traditionalSource:c.currentPdf
  const [mode,setMode]=useState<'online'|'original'|'overlay'>('online')
  const [continuous,setContinuous]=useState(false)
  const [device,setDevice]=useState<'desktop'|'ipad'|'mobile'>('desktop')
  const [page,setPage]=useState(0)
  const [width,setWidth]=useState(620)
  const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null)
  const activePDF=useRef<PDFDocumentProxy|null>(null)
  const [source,setSource]=useState<{checksum:string;canonicalVersion:number}|null>(null)
  const [pdfError,setPdfError]=useState(false)
  const [retry,setRetry]=useState(0)
  const canvas=useRef<HTMLCanvasElement>(null),container=useRef<HTMLDivElement>(null)
  const wantsPDF=mode!=='online'
  const selectionKey=useRef('')
  useEffect(()=>{
    if(!sourcePageRequest||!Number.isInteger(sourcePageRequest.page)||sourcePageRequest.page<1||sourcePageRequest.page>content.sourcePageCount)return
    setMode(sourcePageRequest.view??'original');setPage(sourcePageRequest.page-1)
  },[sourcePageRequest,content.sourcePageCount])
  useEffect(()=>{
    if(sourcePageRequest)return
    const layout=content.layoutManifest.pages.find(entry=>entry.slots.some(slot=>slot.componentId===selectedComponent&&(!selectedBlock||slot.blockId===selectedBlock)&&(!selectedSentence||slot.fragments.some(fragment=>fragment.sentenceId===selectedSentence))))
    const sourcePage=bulletinBlocks(sourceDocument??content).filter(entry=>entry.componentId===selectedComponent&&(!selectedBlock||entry.block.id===selectedBlock)).flatMap(entry=>entry.block.sentences).find(sentence=>(!selectedSentence||sentence.id===selectedSentence)&&sentence.source)?.source?.page
    const key=JSON.stringify([device,continuous,dirty,selectedComponent,selectedBlock,selectedSentence,layout?.pageId,sourcePage])
    if(!selectedComponent||selectionKey.current===key)return
    selectionKey.current=key
    if(mode==='online'){
      const index=content.pages.findIndex(entry=>entry.id===layout?.pageId)
      if(index>=0)setPage(index)
      const frame=requestAnimationFrame(()=>{const target=Array.from(container.current?.querySelectorAll<HTMLElement>('[data-sentence-id],[data-block-id],[data-component-id]')??[]).find(element=>selectedSentence?element.dataset.sentenceId===selectedSentence:selectedBlock?element.dataset.blockId===selectedBlock:element.dataset.componentId===selectedComponent);if(target&&container.current&&(dirty||device==='mobile'))container.current.scrollTop+=target.getBoundingClientRect().top-container.current.getBoundingClientRect().top})
      return()=>cancelAnimationFrame(frame)
    }else{
      if(sourcePage)setPage(sourcePage-1)
    }
  },[selectedComponent,selectedBlock,selectedSentence,sourcePageRequest,mode,content,sourceDocument,dirty,device,continuous])
  useEffect(()=>{if(container.current){container.current.scrollTop=0;container.current.scrollLeft=0}},[page,mode,device,continuous])
  useEffect(()=>{
    const element=container.current
    if (!element || typeof ResizeObserver==='undefined') return
    const observer=new ResizeObserver(entries=>setWidth(Math.max(200,entries[0]!.contentRect.width-24)))
    observer.observe(element);return()=>observer.disconnect()
  },[])
  useEffect(()=>{
    if(!wantsPDF) return
    const controller=new AbortController()
    let task:ReturnType<typeof getDocument>|undefined
    setPdf(null);setSource(null);setPdfError(false)
    void loadSource(controller.signal).then(async value=>{
      if(controller.signal.aborted) return
      setSource({checksum:value.checksum,canonicalVersion:value.canonicalVersion})
      task=getDocument({data:value.bytes,useWasm:false,useWorkerFetch:false,stopAtErrors:true,verbosity:0})
      const next=await task.promise
      if(controller.signal.aborted) return
      if(next.numPages<1 || next.numPages>200) throw new Error('invalid_source')
      activePDF.current=next
      setPdf(next);setPage(p=>Math.min(p,next.numPages-1))
    }).catch(()=>{if(!controller.signal.aborted)setPdfError(true)})
    return()=>{controller.abort();activePDF.current=null;void task?.destroy().catch(()=>{})}
  },[loadSource,wantsPDF,retry])
  const displayedWidth=Math.min(width,device==='desktop'?860:device==='ipad'?768:390)
  useEffect(()=>{
    // State can still hold the disposed proxy during a source/mode transition.
    if(!pdf || pdf!==activePDF.current || !canvas.current || !wantsPDF) return
    let disposed=false,task:ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']>|undefined
    void pdf.getPage(Math.min(page+1,pdf.numPages)).then(sourcePage=>{
      if(disposed || !canvas.current)return
      const original=sourcePage.getViewport({scale:1})
      if(!Number.isFinite(original.width) || !Number.isFinite(original.height) || original.width<=0 || original.height<=0 || original.height/original.width>10) throw new Error('invalid_source')
      const viewport=sourcePage.getViewport({scale:displayedWidth/original.width*Math.min(window.devicePixelRatio||1,2)})
      canvas.current.width=Math.ceil(viewport.width);canvas.current.height=Math.ceil(viewport.height)
      task=sourcePage.render({canvas:canvas.current,viewport})
      return task.promise
    }).catch(()=>{if(!disposed)setPdfError(true)})
    return()=>{disposed=true;task?.cancel()}
  },[pdf,page,displayedWidth,wantsPDF])
  const matching=source?.checksum===content.sourceAssetChecksum
  const currentPage=content.pages[Math.min(page,content.pages.length-1)]
  const reflow=device==='mobile'||dirty||continuous
  const paperManifest=useMemo(()=>bulletinPaperPresentation(content),[content])
  const count=wantsPDF ? pdf?.numPages??content.sourcePageCount : content.pages.length
  const scale=currentPage?Math.min(1,displayedWidth/(currentPage.width*4/3)):1
  const evidence=mode==='overlay'&&matching&&pdf&&!pdfError ? bulletinBlocks(sourceDocument??content).flatMap(({componentId,block})=>block.sentences.flatMap(sentence=>sentence.source?.page===page+1?[{componentId,blockId:block.id,id:sentence.id,box:sentence.source.box}]:[])) : []
  function changeMode(next:typeof mode){
    if(next===mode)return
    const capabilities=getBulletinRendererCapabilities(content.layoutManifest.rendererVersion)
    // Source-positioned layouts retain each physical page even when a
    // continued sentence carries its source location from an earlier page.
    if('ownsPaperGeometry' in capabilities && capabilities.ownsPaperGeometry && content.pages.length===content.sourcePageCount){
      setMode(next)
      return
    }
    const sentences=bulletinBlocks(sourceDocument??content).flatMap(({block})=>block.sentences)
    if(mode==='online'){
      const fragments=content.layoutManifest.pages.find(entry=>entry.pageId===currentPage?.id)?.slots.flatMap(slot=>slot.fragments)??[]
      const visible=sentences.filter(sentence=>sentence.source&&fragments.some(fragment=>fragment.sentenceId===sentence.id))
      const sourcePage=(visible.find(sentence=>sentence.id===selectedSentence)??visible[0])?.source?.page
      setPage(Math.min(sourcePage?sourcePage-1:page,(pdf?.numPages??content.sourcePageCount)-1))
    }else if(next==='online'){
      const ids=new Set(sentences.filter(sentence=>sentence.source?.page===page+1).map(sentence=>sentence.id))
      const layout=content.layoutManifest.pages.find(entry=>entry.slots.some(slot=>slot.fragments.some(fragment=>ids.has(fragment.sentenceId))))
      const index=content.pages.findIndex(entry=>entry.id===layout?.pageId)
      setPage(index>=0?index:Math.min(page,content.pages.length-1))
    }
    setMode(next)
  }
  return <section className="online-preview" aria-label={c.preview}>
    <div className="online-preview-frame">
    <div className="online-preview-header">
    <div className="online-preview-controls"><div role="group" aria-label={c.preview}>{(['online','original','overlay'] as const).map(value=><Button key={value} size="sm" variant={mode===value?'secondary':'ghost'} aria-pressed={mode===value} isDisabled={value==='overlay'&&Boolean(source)&&!matching} onPress={()=>changeMode(value)}>{value==='original'&&content.contentLocale==='zh-Hans'?c.traditionalSource:c[value]}</Button>)}</div><div role="group" aria-label={c.desktop}>{(['desktop','ipad','mobile'] as const).map(value=><Button key={value} size="sm" isDisabled={dirty&&mode==='online'&&value!=='mobile'} variant={(dirty&&mode==='online'?'mobile':device)===value?'secondary':'ghost'} aria-pressed={(dirty&&mode==='online'?'mobile':device)===value} onPress={()=>setDevice(value)}>{c[value]}</Button>)}</div></div>
    {mode==='online'&&!dirty&&device!=='mobile'&&<Button size="sm" aria-pressed={continuous} variant={continuous?'secondary':'ghost'} onPress={()=>setContinuous(!continuous)}>{c.continuous}</Button>}
    <div className="online-page-controls">{!wantsPDF&&reflow?<span>{c.continuous}</span>:<><Button size="sm" variant="outline" isDisabled={page===0||(!wantsPDF&&reflow)} onPress={()=>setPage(p=>p-1)}>{c.previous}</Button><span>{c.page} {Math.min(page+1,count)} / {count}</span><Button size="sm" variant="outline" isDisabled={page>=count-1||(!wantsPDF&&reflow)} onPress={()=>setPage(p=>p+1)}>{c.next}</Button></>}</div>
    <p className="online-field-hint">{c.sourcePages}: {content.sourcePageCount} · {c.onlinePages}: {content.pages.length}</p>
    {mode==='online'&&<p className="online-field-hint">{c.watermarkDemo}</p>}
    {dirty&&mode==='online'&&<div className="online-preview-notice" role="status"><p>{unsaved?c.provisional:c.layoutUnavailable}</p>{!unsaved&&onReview&&<Button size="sm" variant="outline" onPress={onReview}>{c.viewIssues}</Button>}</div>}
    {wantsPDF&&source&&<p className="online-checksum">{sourceLabel} · v{source.canonicalVersion} · SHA-256 {source.checksum}</p>}
    {wantsPDF&&source&&!matching&&<p role="status">{c.checksumMismatch}</p>}
    {mode==='overlay'&&matching&&<p>{c.overlayHint}</p>}
    {pdfError&&wantsPDF&&<div role="alert">{c.pdfError}<Button variant="outline" size="sm" onPress={()=>setRetry(n=>n+1)}>{c.retry}</Button></div>}
    {wantsPDF&&!pdf&&!pdfError&&<p role="status">{c.loading}</p>}
    </div>
    <div className="online-preview-scroll" ref={container}>
      {mode==='online' ? reflow ? <div className="online-mobile-preview" style={{position:'relative',maxWidth:device==='mobile'?390:displayedWidth}}><ReadingEdition key={selectedSentence??selectedBlock??selectedComponent} document={content} canonicalMetadata={canonicalMetadata}/><ReaderWatermark traceCode="DEMO-0000-0000-0000"/></div> : currentPage && <div style={{width:currentPage.width*4/3*scale,height:currentPage.height*4/3*scale,margin:'0 auto'}}><div style={{position:'relative',width:currentPage.width*4/3,height:currentPage.height*4/3,transform:`scale(${scale})`,transformOrigin:'top left'}}><BulletinDocumentRenderer document={content} manifest={paperManifest} mode="paper" activePage={currentPage.id} canonicalMetadata={canonicalMetadata}/><ReaderWatermark traceCode="DEMO-0000-0000-0000"/></div></div> : <div className="online-source-canvas" style={{width:displayedWidth}}>
        <canvas ref={canvas} aria-label={`${sourceLabel} ${page+1}`} style={{width:'100%',height:'auto',display:pdf&&!pdfError?'block':'none'}}/>
        {evidence.map(item=><button type="button" key={item.id} className="online-source-evidence" aria-current={item.componentId===selectedComponent&&(selectedSentence?item.id===selectedSentence:Boolean(selectedBlock)&&item.blockId===selectedBlock)?'true':undefined} aria-label={`${c.source} ${item.id}`} style={{left:`${item.box.x*100}%`,top:`${item.box.y*100}%`,width:`${item.box.width*100}%`,height:`${item.box.height*100}%`}} onClick={()=>onSelect?.(item.componentId,item.id)}/>)}
      </div>}
    </div>
    </div>
  </section>
}

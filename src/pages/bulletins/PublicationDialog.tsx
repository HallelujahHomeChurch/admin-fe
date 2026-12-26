import {useLocale} from '../../preferences/locale-context'
import {useEffect,useMemo,useState} from 'react'
import {SearchInput, Button,Modal,bulletinBlocks} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinState,OnlineBulletinPublishInput,OnlineBulletinSelector,HhcWebClient,components} from '@hallelujahhomechurch/hhc-web-client'
import {resolvePublicationMappings,type MappingChoice} from './publication-mappings'
import {useOnlineCopy} from './online-copy'

export function PublicationDialog({takeover=false,state,edition,api,busy,error,onClose,onPublish}:{takeover?:boolean;state:OnlineBulletinState;edition:OnlineBulletinSelector;api:HhcWebClient;busy:boolean;error?:string;onClose:()=>void;onPublish:(mappings:NonNullable<OnlineBulletinPublishInput['mappings']>)=>Promise<unknown>}) {
  const {messages}=useLocale()
  const c=useOnlineCopy(),[previous,setPrevious]=useState<components['schemas']['OnlineBulletinDocument']|null>(null)
  const [loading,setLoading]=useState(state.publishedRevision!==null),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0)
  const [choices,setChoices]=useState<Record<string,MappingChoice>>({}),[query,setQuery]=useState(''),[targetQuery,setTargetQuery]=useState(''),[showAll,setShowAll]=useState(false),[page,setPage]=useState(0)
  useEffect(()=>{
    if(state.publishedRevision===null)return
    const controller=new AbortController();setLoading(true);setFailed(false)
    void api.getOnlineBulletinRevision(edition,state.publishedRevision,controller.signal).then(value=>{if(!controller.signal.aborted)setPrevious(value.document)}).catch(()=>{if(!controller.signal.aborted)setFailed(true)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)})
    return()=>controller.abort()
  },[api,edition,state.publishedRevision,retry])
  const before=useMemo(()=>previous?bulletinBlocks(previous).flatMap(({block})=>block.sentences):[],[previous])
  const after=useMemo(()=>state.local?bulletinBlocks(state.local.document).flatMap(({block})=>block.sentences):[],[state.local])
  const text=(sentence:typeof after[number])=>sentence.spans.map(span=>span.text).join('')
  const targetMap=new Map(after.map(sentence=>[sentence.id,sentence]))
  const rows=before.filter(sentence=>(showAll||!targetMap.has(sentence.id))&&text(sentence).includes(query))
  const resolved=resolvePublicationMappings(before.map(s=>s.id),after.map(s=>s.id),choices)
  const valid=!loading&&!failed&&resolved.valid
  const previousIds=new Set(before.map(sentence=>sentence.id))
  const hasNew=after.some(sentence=>!previousIds.has(sentence.id))
  return <Modal isOpen onOpenChange={open=>{if(!open&&!busy)onClose()}}><Modal.Backdrop isDismissable={!busy}><Modal.Container className="online-publication-modal"><Modal.Dialog role="alertdialog"><Modal.Header><Modal.Heading>{c.publish}</Modal.Heading></Modal.Header><Modal.Body>
    <p>{takeover?c.manualTakeoverHint:c.publishHint}</p>
    {edition.contentLocale==='zh-Hant'&&<p>{c.publishTraditionalHint}</p>}
    {error&&<p role="alert">{error}</p>}
    {loading&&<p role="status">{c.loading}</p>}
    {failed&&<div role="alert">{c.loadError}<Button variant="outline" onPress={()=>setRetry(n=>n+1)}>{c.retry}</Button></div>}
    {previous&&<section><h2>{c.mapping}</h2><p>{c.mappingHint}</p>
      <SearchInput label={c.searchSentences} clearLabel={messages.clearSearch+' — '+c.searchSentences}
        value={query} onChange={value=>{setQuery(value);setPage(0)}}/>
      <label><input type="checkbox" checked={showAll} onChange={e=>{setShowAll(e.target.checked);setPage(0)}}/>{c.showAll}</label>
      <SearchInput label={c.targets+' — '+c.searchSentences} clearLabel={messages.clearSearch+' — '+c.targets}
        value={targetQuery} onChange={setTargetQuery}/>
      {rows.slice(page*20,page*20+20).map(sentence=>{
        const choice=choices[sentence.id]??{kind:'auto' as const,targets:targetMap.has(sentence.id)?[sentence.id]:[]}
        const required=resolved.invalidIds.includes(sentence.id)
        const candidates=after.filter(target=>choice.targets.includes(target.id)||text(target).includes(targetQuery)).filter((target,index)=>index<200||choice.targets.includes(target.id))
        return <fieldset disabled={busy} className="online-block" key={sentence.id} data-mapping-id={sentence.id} tabIndex={-1}><legend>{text(sentence).slice(0,80)}</legend><label className="content-field"><span>{c.mapping}</span><select value={choice.kind} aria-invalid={required} onChange={e=>{const kind=e.target.value as MappingChoice['kind'];setChoices({...choices,[sentence.id]:{kind,targets:kind==='removed'?[]:targetMap.has(sentence.id)?[sentence.id]:[]}})}}><option value="auto">{targetMap.has(sentence.id)?c.keepAnchor:hasNew?c.unknown:c.removed}</option>{!targetMap.has(sentence.id)&&<option value="removed">{c.removed}</option>}<option value="split">{c.split}</option><option value="merged">{c.merge}</option></select></label>
          {(choice.kind==='split'||choice.kind==='merged')&&<label className="content-field"><span>{c.targets}</span><select multiple size={5} value={choice.targets} onChange={e=>setChoices({...choices,[sentence.id]:{...choice,targets:Array.from(e.target.selectedOptions,option=>option.value)}})}>{candidates.map(target=><option key={target.id} value={target.id}>{text(target).slice(0,100)}</option>)}</select></label>}
          {required&&<p role="alert">{c.mappingRequired}</p>}
        </fieldset>
      })}
      <div className="online-page-controls"><Button variant="outline" isDisabled={page===0} onPress={()=>setPage(n=>n-1)}>{c.previous}</Button><span>{page+1} / {Math.max(1,Math.ceil(rows.length/20))}</span><Button variant="outline" isDisabled={(page+1)*20>=rows.length} onPress={()=>setPage(n=>n+1)}>{c.next}</Button></div>
      {!resolved.valid&&<div role="alert"><p>{c.mappingRequired}</p><Button variant="outline" onPress={()=>{const id=resolved.invalidIds[0];setQuery('');setShowAll(true);setPage(Math.floor(before.findIndex(sentence=>sentence.id===id)/20));requestAnimationFrame(()=>Array.from(document.querySelectorAll<HTMLElement>('[data-mapping-id]')).find(element=>element.dataset.mappingId===id)?.focus())}}>{c.firstInvalid}</Button></div>}
    </section>}
  </Modal.Body><Modal.Footer className="modal-actions"><Button variant="secondary" isDisabled={busy} onPress={onClose}>{c.stay}</Button><Button isDisabled={!valid||busy} onPress={()=>{if(valid)void onPublish(resolved.mappings)}}>{c.publish}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
}

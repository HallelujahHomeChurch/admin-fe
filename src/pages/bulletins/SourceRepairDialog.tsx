import {useEffect,useState} from 'react'
import {Button,Modal,bulletinBlocks} from '@hallelujahhomechurch/ui'
import type {components,OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {blockText} from './online-content'
import {useOnlineCopy} from './online-copy'

type Catalog=components['schemas']['OnlineBulletinSourceRepairCatalog']
type Input=components['schemas']['OnlineBulletinSourceRepairInput']
type Result=components['schemas']['OnlineBulletinSourceRepairResult']
export function SourceRepairDialog({state,page,kind,onClose,onSourcePage,onRepair}:{state:OnlineBulletinState;page?:number;kind?:'text'|'image';onClose:()=>void;onSourcePage:(page:number,online?:boolean)=>void;onRepair:(input:Input)=>Promise<Result>}) {
  const {cmsApi}=useAuth(),c=useOnlineCopy()
  const [catalog,setCatalog]=useState<Catalog>(),[error,setError]=useState(false),[busy,setBusy]=useState(false),[waiting,setWaiting]=useState(false),[retry,setRetry]=useState(0)
  const [partId,setPartId]=useState(''),[componentId,setComponentId]=useState(''),[afterBlockId,setAfterBlockId]=useState(''),[alt,setAlt]=useState('')
  useEffect(()=>{
    const controller=new AbortController()
    setError(false);setCatalog(undefined);setPartId('');setComponentId('');setAfterBlockId('')
    void cmsApi.onlineBulletins.getOnlineBulletinSourceParts({issueId:state.issueId,series:'general',contentLocale:'zh-Hant'},controller.signal).then(next=>{
      if(controller.signal.aborted)return
      if(next.version!==state.version||next.revision!==state.local?.revision||next.canonicalVersion!==state.canonicalVersion)throw new Error('source_changed')
      setCatalog(next)
    }).catch(()=>{if(!controller.signal.aborted)setError(true)})
    return()=>controller.abort()
  },[cmsApi.onlineBulletins,state.issueId,state.version,state.canonicalVersion,state.local?.revision,retry])
  const selected=catalog?.parts.find(part=>part.id===partId)
  const document=state.local?.document
  const sourcePage=selected?.page??page
  const pageIds=new Set(document?.layoutManifest.pages.filter((_,index)=>!sourcePage||index+1===sourcePage).flatMap(layout=>layout.slots.map(slot=>slot.componentId)))
  const sections=document?.components.filter(component=>pageIds.has(component.id)&&(selected?.kind!=='text'||component.type==='bodySection'))??[]
  const blocks=document?bulletinBlocks(document).filter(entry=>entry.componentId===componentId&&document.layoutManifest.pages.some((layout,index)=>(!sourcePage||index+1===sourcePage)&&layout.slots.some(slot=>slot.blockId===entry.block.id))):[]
  const restored=selected?.kind==='image'?document?.components.find(component=>component.illustrations?.some(picture=>picture.id===selected.id)):undefined
  async function save(remove=false){
    if(!catalog||!selected||!(remove?restored?.id:componentId)||busy)return
    setBusy(true);setError(false);setWaiting(false)
    try{
      const result=await onRepair({canonicalVersion:catalog.canonicalVersion,revision:catalog.revision,sourceChecksum:catalog.sourceChecksum,partId,componentId:remove?restored!.id:componentId,...(remove?{remove:true}:{}),...(afterBlockId?{afterBlockId}:{}),...(!remove&&selected.kind==='image'?{alt}:{})})
      if(result.status==='waitingForScan')setWaiting(true)
      else {onSourcePage(selected.page,true);onClose()}
    }catch{setError(true)}finally{setBusy(false)}
  }
  return <Modal isOpen onOpenChange={open=>{if(!open&&!busy)onClose()}}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog online-source-repair">
    <Modal.Header><Modal.Heading>{c.sourceRepair}</Modal.Heading></Modal.Header>
    <Modal.Body>
      <p>{c.sourceRepairHint}</p>
      {!catalog&&!error&&<p role="status">{c.loading}</p>}
      {error&&<p role="alert">{c.sourceRepairError}<Button variant="outline" size="sm" isDisabled={busy} onPress={()=>setRetry(value=>value+1)}>{c.retry}</Button></p>}
      {catalog&&<>
        <fieldset disabled={busy}><legend>{c.sourceParts}</legend><div className="online-source-parts">{catalog.parts.filter(part=>(!page||part.page===page)&&(!kind||part.kind===kind)).map((part,index)=><label key={part.id} data-selected={partId===part.id||undefined}>
          <input type="radio" name="source-part" value={part.id} checked={partId===part.id} disabled={!part.available&&!document?.components.some(component=>component.illustrations?.some(picture=>picture.id===part.id))} onChange={()=>{setPartId(part.id);setComponentId('');setAfterBlockId('');setWaiting(false);onSourcePage(part.page)}}/>
          <span>{c.page} {part.page} · {part.kind==='image'?c.sourceImage:c.sourceText} {index+1}</span>
          {part.kind==='image'&&part.png&&part.png.length<=2796204&&/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(part.png)?<img src={`data:image/png;base64,${part.png}`} alt={`${c.sourceImage} ${index+1}`}/>:part.text?<q>{part.text}</q>:null}
          {!part.available&&<small>{c.sourceReconvert}</small>}
        </label>)}</div></fieldset>
        {selected&&<div className="online-source-placement"><Button size="sm" variant="outline" onPress={()=>onSourcePage(selected.page)}>{c.original} · {c.page} {selected.page}</Button>
          <label>{c.sourceDestination}<select value={componentId} onChange={event=>{setComponentId(event.target.value);setAfterBlockId('')}}><option value="">{c.sourceChooseSection}</option>{sections.map(component=><option key={component.id} value={component.id}>{component.type==='bodySection'?blockText(component.bodySection.title):c[component.type]}</option>)}</select></label>
          <label>{c.sourceAfter}<select value={afterBlockId} onChange={event=>setAfterBlockId(event.target.value)}><option value="">{selected.kind==='image'?c.sourceAtStart:c.sourceAtEnd}</option>{blocks.map(({block})=><option key={block.id} value={block.id}>{blockText(block).slice(0,80)}</option>)}</select></label>
          {selected.kind==='image'&&<label>{c.sourceAlt}<input value={alt} maxLength={256} required onChange={event=>setAlt(event.target.value)}/></label>}
        </div>}
      </>}
      {waiting&&<p role="status">{c.sourceScanWaiting}</p>}
    </Modal.Body>
    <Modal.Footer>{restored&&<Button variant="outline" isDisabled={busy} onPress={()=>void save(true)}>{c.sourceRemove}</Button>}<Button variant="ghost" isDisabled={busy} onPress={onClose}>{c.sourceCancel}</Button><Button isDisabled={busy||!selected?.available||!sections.some(section=>section.id===componentId)||selected.kind==='image'&&!alt.trim()} onPress={()=>void save()}>{busy?c.working:waiting?c.retry:c.sourceRestore}</Button></Modal.Footer>
  </Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
}

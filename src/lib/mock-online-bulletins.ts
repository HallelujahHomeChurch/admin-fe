import {createHhcWebClient,type HhcWebClient,type BulletinIssue,type OnlineBulletinState,type OnlineBulletinDocument,type OnlineBulletinRecoveryResult,type OnlineBulletinSimplifiedRecoveryResult,type components} from '@hallelujahhomechurch/hhc-web-client'
import {BULLETIN_RENDERER_V1_DIGEST,BULLETIN_RENDERER_V2_DIGEST,BULLETIN_RENDERER_V11_DIGEST,bulletinBlocks} from '@hallelujahhomechurch/ui'

import {tw2s} from './zh-hans'

// Synthetic UI demo only. Production layout authority lives exclusively in the worker.
export function createMockOnlineBulletins(getIssue:(id:string)=>BulletinIssue,publishPDF:(id:string)=>Promise<void>) {
  const receipts=new Map<string,{input:string;result:OnlineBulletinRecoveryResult|OnlineBulletinSimplifiedRecoveryResult}>()
  const states=new Map<string,OnlineBulletinState>()
  const revisions=new Map<string,Map<number,components['schemas']['OnlineBulletinHistoricalRevision']>>()
  const response=(data:unknown,status=200)=>new Response(JSON.stringify({data,meta:{},error:status>=400?{code:status===409?'version_conflict':'not_found',message:'Mock operation unavailable'}:null}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
  function save(state:OnlineBulletinState,document:OnlineBulletinDocument) {
    const history=revisions.get(state.documentId)??new Map();revisions.set(state.documentId,history)
    const revision=Math.max(0,...history.keys())+1
    const snapshot={documentId:state.documentId,revision,document:structuredClone(document),reviewIssues:[],canonicalMetadata:state.canonicalMetadata,createdBy:'mock-admin',createdAt:new Date().toISOString()}
    history.set(revision,snapshot)
    return snapshot
  }
  const publish=(state:OnlineBulletinState)=>{if(!state.local)return;state.confirmed=true;state.publishedRevision=state.local.revision;state.publishedMetadata=state.canonicalMetadata;state.draftStatus='published'}
  const client:HhcWebClient=createHhcWebClient({baseUrl:'/api',getAccessToken:()=>null,fetcher:async input=>{
    const request=input as Request,match=new URL(request.url).pathname.match(/^\/api\/admin\/bulletins\/([^/]+)\/online\/general\/(zh-Hant|zh-Hans)(.*)$/)
    if(!match)return response(null,404)
    const [,issueId,locale,suffix]=match,issue=getIssue(issueId!),edition=issue.versions.find(value=>value.series==='general'&&value.locale===locale)
    const key=`${issueId}:${locale}`
    if(!edition&&!states.has(key)&&suffix!=='/conversions')return response(null,404)
    const sourceEdition=edition??issue.versions.find(value=>value.series==='general'&&value.locale==='zh-Hant')
    if(!sourceEdition)return response(null,404)
    const metadata={title:sourceEdition.title,subtitle:sourceEdition.subtitle,issueNumber:issue.issueNumber!,date:issue.issueDate}
    let state=states.get(key)
    if(!state){state={issueId:issueId!,series:'general',contentLocale:locale as 'zh-Hant'|'zh-Hans',canonicalVersion:issue.version,canonicalMetadata:metadata,pdfStatus:edition?.status??'draft',documentId:'',version:0,draftStatus:'notStarted',baseRevision:null,incomingRevision:null,publishedRevision:null,metadataSyncPending:false,confirmed:false,publishedMetadata:null,local:null,extraction:null,layout:null};states.set(key,state)}
    state.capabilities={explicitOnlinePublication:true,qualifiedDraftRecovery:locale==='zh-Hant',simplifiedPublicationRecovery:locale==='zh-Hans'}
    if(locale==='zh-Hant'&&!state.automation)state.automation={autoPublish:false,update:null,summary:'',changeKind:''}
    state.canonicalVersion=issue.version;if(edition)state.canonicalMetadata=metadata;state.pdfStatus=edition?.status??'draft'
    if(request.method==='GET') {
      if(state.production)state.production.observedAt=new Date().toISOString()
      if(state.derivation)state.derivation.stale=state.derivation.sourceRevision!==states.get(`${issueId}:zh-Hant`)?.publishedRevision
      if(state.derivedPublication)state.derivedPublication.sourceCurrent=state.derivedPublication.source.documentId===states.get(`${issueId}:zh-Hant`)?.documentId&&state.derivedPublication.source.revision===states.get(`${issueId}:zh-Hant`)?.publishedRevision
      if(!suffix)return response(state)
      if(suffix==='/source-parts'&&locale==='zh-Hant'&&state.local)return response({documentId:state.documentId,version:state.version,revision:state.local.revision,canonicalVersion:state.canonicalVersion,sourceChecksum:state.local.document.sourceAssetChecksum,parts:[{id:'c'.repeat(64),kind:'image',page:2,available:true,box:{x:.1,y:.65,width:.3,height:.15},png:mockPNG},{id:'d'.repeat(64),kind:'text',page:2,available:true,box:{x:.1,y:.55,width:.8,height:.04},text:'這是從示範原稿補回的文字。'}]})
      if(suffix==='/source-pdf')return response(null,404)
      if(suffix==='/revisions'){const before=Number(new URL(request.url).searchParams.get('before'))||Infinity;const items=[...(revisions.get(state.documentId)?.values()??[])].filter(row=>row.revision<before).sort((a,b)=>b.revision-a.revision).slice(0,20);return response({documentId:state.documentId,items:items.map(row=>({revision:row.revision,createdBy:row.createdBy,createdAt:row.createdAt,sourceAssetChecksum:row.document.sourceAssetChecksum,layoutValidated:true})),nextBefore:items.length===20?items.at(-1)!.revision:null})}
      if(/^\/revisions\/\d+$/.test(suffix!)){const value=revisions.get(state.documentId)?.get(Number(suffix!.split('/')[2]));return response(value??null,value?200:404)}
      if(suffix==='/comparison'&&state.local&&state.incomingRevision){const incoming=revisions.get(state.documentId)!.get(state.incomingRevision)!,base=revisions.get(state.documentId)!.get(state.baseRevision!)!;return response({documentId:state.documentId,version:state.version,canonicalVersion:state.canonicalVersion,baseRevision:state.baseRevision,localRevision:state.local.revision,incomingRevision:state.incomingRevision,units:state.local.document.components.map(local=>({componentId:local.id,blockId:'',base:base.document.components.find(c=>c.id===local.id)??null,local,incoming:incoming.document.components.find(c=>c.id===local.id)??null,suggestion:'conflict'}))})}
      return response(null,404)
    }
    const body=await request.json()
    if(suffix==='/recover-publication'&&locale==='zh-Hans'){
      const key=request.headers.get('Idempotency-Key')??'',identity=JSON.stringify([issueId,locale,request.headers.get('If-Match'),body]),saved=receipts.get(key)
      if(saved)return saved.input===identity?response({...saved.result,replayed:true}):response(null,409)
      const source=states.get(`${issueId}:zh-Hant`),operation=state.derivedPublication
      if(!source||!operation||!state.local||!key||request.headers.get('If-Match')!==`"${state.version}"`||body.targetDocumentId!==state.documentId||body.canonicalVersion!==state.canonicalVersion||body.source?.documentId!==source.documentId||body.source?.revision!==source.publishedRevision||body.source?.onlineVersion!==source.version||body.source?.contentHash!==operation.source.contentHash||body.publicationOperationId!==operation.operationId||body.revision!==state.local.revision||body.layoutValidationHash!==state.local.document.layoutManifest.layoutValidationHash||state.layout?.status!=='ready'||state.incomingRevision!==null||state.metadataSyncPending||state.local.reviewIssues.some(issue=>issue.blocking))return response(null,409)
      const onlineVersion=state.version;publish(state);state.version++
      const receipt={id:crypto.randomUUID(),authorizationId:crypto.randomUUID(),operationKey:key,documentId:state.documentId,revision:state.local.revision,canonicalVersion:state.canonicalVersion,onlineVersion,layoutValidationHash:body.layoutValidationHash,source:body.source,publicationOperationId:operation.operationId,outcome:'published' as const,createdAt:new Date().toISOString()}
      const result:OnlineBulletinSimplifiedRecoveryResult={receipt,publication:{documentId:state.documentId,revision:state.local.revision,version:state.version},replayed:false}
      receipts.set(key,{input:identity,result:structuredClone(result)})
      operation.recovery={authorizationId:receipt.authorizationId,receiptId:receipt.id,revision:receipt.revision,createdAt:receipt.createdAt}
      return response(result)
    }
    if(suffix==='/recover-publication'&&locale==='zh-Hant'){
      const key=request.headers.get('Idempotency-Key')??'',identity=JSON.stringify([issueId,locale,request.headers.get('If-Match'),body]),saved=receipts.get(key)
      if(saved)return saved.input===identity?response({...saved.result,replayed:true}):response(null,409)
      if(!state.local||!key||request.headers.get('If-Match')!==`"${state.version}"`||body.canonicalVersion!==state.canonicalVersion||body.revision!==state.local?.revision||body.layoutValidationHash!==state.local.document.layoutManifest.layoutValidationHash||state.pdfStatus!=='published'||state.layout?.status!=='ready'||state.incomingRevision!==null)return response(null,409)
      const onlineVersion=state.version;publish(state);state.version++
      const receipt={id:crypto.randomUUID(),operationKey:key,documentId:state.documentId,revision:state.local.revision,canonicalVersion:state.canonicalVersion,onlineVersion,layoutValidationHash:body.layoutValidationHash,outcome:'published' as const,createdAt:new Date().toISOString()}
      const result={receipt,publication:{documentId:state.documentId,revision:state.local.revision,version:state.version},replayed:false}
      receipts.set(key,{input:identity,result:structuredClone(result)})
      state.automation={autoPublish:false,update:state.automation?.update??null,summary:'',changeKind:'',disposition:{intentId:crypto.randomUUID(),epoch:1,status:'completed',reasonCode:'recovery_published',changedAt:receipt.createdAt,canonicalVersion:state.canonicalVersion,sourceAssetId:sourceEdition.pdfAssetId??'mock-asset',sourceChecksum:state.local.document.sourceAssetChecksum,documentId:state.documentId,revision:state.local.revision,receiptId:receipt.id}}
      return response(result)
    }
    if(request.headers.get('If-Match')!==`"${state.version}"`||body.canonicalVersion!==state.canonicalVersion)return response(null,409)
    if(suffix==='/conversions'&&locale==='zh-Hans') {
      const source=states.get(`${issueId}:zh-Hant`)
      if(!source?.confirmed||!source.local||source.version!==body.sourceOnlineVersion||source.local.revision!==body.sourceRevision)return response(null,409)
      if(state.derivation?.sourceRevision===source.local.revision&&!state.incomingRevision)return response({documentId:state.documentId,version:state.version,job:state.conversion})
      const document=structuredClone(source.local.document)
      for(const {block} of bulletinBlocks(document))for(const sentence of block.sentences)for(const span of sentence.spans)span.text=tw2s(span.text)
      document.contentLocale='zh-Hans';document.templateVersion='v2';document.layoutManifest.templateVersion='v2';document.layoutManifest.rendererVersion=document.components.some(component=>component.illustrations?.length)?'v11':'v2';document.layoutManifest.rendererArtifactSha256=document.layoutManifest.rendererVersion==='v11'?BULLETIN_RENDERER_V11_DIGEST:BULLETIN_RENDERER_V2_DIGEST
      const convertedMetadata={...source.canonicalMetadata,title:tw2s(source.canonicalMetadata.title),subtitle:tw2s(source.canonicalMetadata.subtitle)}
      if(!state.local&&!edition)state.canonicalMetadata=convertedMetadata
      state.documentId=state.documentId||crypto.randomUUID();composeMock(document)
      const revision=save(state,document)
      state.local=revision;state.baseRevision=revision.revision;state.incomingRevision=null
      state.derivation={sourceDocumentId:source.documentId,sourceRevision:source.local.revision,sourceContentHash:'a'.repeat(64),sourceMetadataVersion:source.canonicalVersion,converterVersion:'mock-only',resultRevision:revision.revision,convertedMetadata,stale:false}
      state.version++;state.confirmed=false;state.draftStatus='reviewRequired';state.conversion={id:'mock-conversion',status:'ready',attempts:1,errorCode:''};state.layout={id:'mock-layout',status:'ready',attempts:1,errorCode:''}
      return response({documentId:state.documentId,version:state.version,job:state.conversion},202)
    }
    if(suffix==='/extractions'&&locale==='zh-Hant') {
      state.documentId=state.documentId||crypto.randomUUID()
      const document=body.autoPublish&&state.local?structuredClone(state.local.document):mockDocument(issueId!)
      const revision=save(state,document)
      if(!state.local){state.local=revision;state.baseRevision=revision.revision}else state.incomingRevision=revision.revision
      state.version++;state.draftStatus='reviewRequired';state.confirmed=false;state.extraction={id:'mock-extraction',status:'ready',attempts:1,errorCode:''};state.layout={id:'mock-layout',status:'ready',attempts:1,errorCode:''}
      state.automation={autoPublish:Boolean(body.autoPublish),update:{id:'mock-update',status:'ready',attempts:1,errorCode:'',resultRevision:revision.revision},summary:'',changeKind:''}
      const now=new Date().toISOString()
      state.production={sourceIdentity:`mock-source-${issueId}-${revision.revision}`,jobId:crypto.randomUUID(),attemptId:'1',progressVersion:1,phase:'reconciliation',status:'completed',totalPages:6,currentPage:null,verifiedPages:6,subphase:'verified',startedAt:now,lastProgressAt:now,heartbeatAt:now,observedAt:now,verifiedReuseCount:0}
      if(body.autoPublish){
        if(state.pdfStatus!=='published')await publishPDF(issueId!)
        state.canonicalVersion=getIssue(issueId!).version;state.pdfStatus='published';state.local=revision;state.baseRevision=revision.revision;state.incomingRevision=null
        publish(state)
        state.automation={autoPublish:true,summary:'已更新示範週報內容。',changeKind:'correction',update:{id:'mock-update',status:'ready',attempts:2,errorCode:'',resultRevision:revision.revision}}
        const target={issueId:issueId!,series:'general',contentLocale:'zh-Hans'} as const
        const previous=states.get(`${issueId}:zh-Hans`)
        await client.startOnlineBulletinConversion(target,previous?.version??0,{canonicalVersion:state.canonicalVersion,sourceOnlineVersion:state.version,sourceRevision:revision.revision,retry:false})
        const simplified=states.get(`${issueId}:zh-Hans`)!
        publish(simplified)
        simplified.derivedPublication={operationId:crypto.randomUUID(),source:{documentId:state.documentId,revision:state.publishedRevision!,contentHash:'a'.repeat(64),metadataHash:'a'.repeat(64)},sourceCurrent:true,status:'completed',phase:'complete',conversionJobId:simplified.conversion?.id??null,resultRevision:simplified.local!.revision,attempts:1,failureCount:0,createdAt:now,updatedAt:now,nextAttemptAt:null,errorCode:'',lastFailure:null,history:[],hasMore:false,historyCoverage:'complete',recovery:null}
        if(body.notifySubscribers===true)state.notification??={id:crypto.randomUUID(),generation:0,status:'accepted',attempts:1,errorCode:'',canonicalVersion:null,createdAt:now,updatedAt:now,nextAttemptAt:null}
      }
      return response({documentId:state.documentId,version:state.version,job:state.extraction})
    }
    if(!state.local)return response(null,409)
    if(state.automation)state.automation.autoPublish=false
    if(suffix==='/source-repairs'&&locale==='zh-Hant') {
      if(body.revision!==state.local.revision||body.sourceChecksum!==state.local.document.sourceAssetChecksum||!['c'.repeat(64),'d'.repeat(64)].includes(body.partId))return response(null,409)
      const document=structuredClone(state.local.document),component=document.components.find(component=>component.id===body.componentId)
      if(!component)return response(null,409)
      if(body.partId==='c'.repeat(64)){
        component.illustrations=component.illustrations?.filter(picture=>picture.id!==body.partId)??[]
        if(!body.remove)component.illustrations.push({id:body.partId,componentId:component.id,pageId:'page-body',...(body.afterBlockId?{afterBlockId:body.afterBlockId}:{}),box:{x:.1,y:.65,width:.3,height:.15},alt:body.alt,sha256:'e'.repeat(64),sizeBytes:68,png:mockPNG})
        document.layoutManifest.rendererVersion='v11';document.layoutManifest.rendererArtifactSha256=BULLETIN_RENDERER_V11_DIGEST
        document.templateSnapshot={version:1,visionMission:'使命',visionFellowship:'同行',visionCommitment:'回應'}
      }else if(component.type==='bodySection'){
        const template=structuredClone(component.bodySection.blocks[0]);template.id='restored-text';template.sentences=[{id:'restored-sentence',spans:[{text:'這是從示範原稿補回的文字。',fontRole:'body'}]}];component.bodySection.blocks.push(template)
      }else return response(null,409)
      composeMock(document);state.local=save(state,document);state.version++;state.confirmed=false;state.draftStatus='reviewRequired';state.layout={id:'mock-layout',status:'ready',attempts:1,errorCode:''}
      return response({status:'saved',draft:{documentId:state.documentId,version:state.version,revision:state.local.revision,layoutJobId:'mock-layout'}})
    }
    if(suffix==='/draft'||suffix==='/compare'||/^\/revisions\/\d+\/restore$/.test(suffix!)) {
      if(locale==='zh-Hans')return response(null,409)
      let document=structuredClone(state.local.document)
      if(suffix==='/draft')document.components=body.components.map((component:OnlineBulletinDocument['components'][number])=>({...component,illustrations:document.components.find(saved=>saved.id===component.id)?.illustrations}))
      else if(suffix==='/compare') {
        const incoming=revisions.get(state.documentId)!.get(state.incomingRevision!)!
        for(const choice of body.choices??[]) {const selected=choice.choice==='manual'?choice.value:choice.choice==='incoming'?incoming.document.components.find(c=>c.id===choice.componentId):document.components.find(c=>c.id===choice.componentId);document.components=document.components.filter(c=>c.id!==choice.componentId);if(selected)document.components.push(selected)}
        state.baseRevision=state.incomingRevision;state.incomingRevision=null
      }else {const snapshot=revisions.get(state.documentId)?.get(Number(suffix!.split('/')[2]));if(!snapshot)return response(null,404);document=structuredClone(snapshot.document)}
      composeMock(document);state.local=save(state,document);state.version++;state.confirmed=false;state.draftStatus='reviewRequired';state.layout={id:'mock-layout',status:'ready',attempts:1,errorCode:''}
      return response({documentId:state.documentId,version:state.version,revision:state.local.revision,layoutJobId:'mock-layout'})
    }
    if(suffix==='/confirm'){state.confirmed=true;state.version++;return response({documentId:state.documentId,version:state.version,revision:state.local.revision})}
    if(suffix==='/publish'){if(!state.confirmed||(locale==='zh-Hant'&&state.pdfStatus!=='published'))return response(null,409);state.publishedRevision=state.local.revision;state.publishedMetadata=state.canonicalMetadata;state.draftStatus='published';state.version++;return response({documentId:state.documentId,version:state.version,revision:state.local.revision})}
    if(suffix==='/unpublish'){state.publishedRevision=null;state.publishedMetadata=null;state.version++;return response({documentId:state.documentId,version:state.version})}
    return response(null,404)
  }})
  return Object.assign(client,{async cancelPendingAutomaticPublication(issueId:string,expectedVersion:number){
    const selector={issueId,series:'general',contentLocale:'zh-Hant'} as const
    await client.getOnlineBulletinState(selector)
    const state=states.get(`${issueId}:zh-Hant`)!
    if(state.version!==expectedVersion)throw new Error('version_conflict')
    const issue=getIssue(issueId),source=issue.versions.find(version=>version.series==='general'&&version.locale==='zh-Hant')
    state.automation={autoPublish:false,update:state.automation?.update??null,summary:'',changeKind:'',disposition:{intentId:crypto.randomUUID(),epoch:(state.automation?.disposition?.epoch??0)+1,status:'cancelled',reasonCode:'pdf_only',changedAt:new Date().toISOString(),canonicalVersion:state.canonicalVersion,sourceAssetId:source?.pdfAssetId??'mock-asset',sourceChecksum:state.local?.document.sourceAssetChecksum??'a'.repeat(64),...(state.documentId?{documentId:state.documentId}:{}),...(state.local?{revision:state.local.revision}:{})}}
    state.version++
  }})
}

const mockPNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2uoAAAAASUVORK5CYII='
function mockDocument(issueId:string):OnlineBulletinDocument {
  let id=0
  const block=(text:string):components['schemas']['OnlineBulletinBlock']=>({id:`b${++id}`,style:{fontSize:16,lineHeight:24,indent:0,firstLineIndent:0,spaceBefore:0,spaceAfter:0},sentences:[{id:`s${id}`,spans:[{text,fontRole:'body'}]}]})
  const item=(text:string)=>({id:`i${id}`,blocks:[block(text)]})
  const document:OnlineBulletinDocument={issueId,series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:6,pages:[],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:BULLETIN_RENDERER_V1_DIGEST,layoutValidationHash:'b'.repeat(64),assets:[],pages:[]},components:[
    {id:'cover',type:'cover',cover:{welcome:[block('歡迎參加主日聚會（示範內容）')],worship:[item('讚美與敬拜'),item('主是我的牧者'),item('恩典之路')],work:[item('同心禱告'),item('彼此關懷'),item('分享福音')],wordQuestions:[item('本週如何應用所領受的話語？')],weeklyVerses:[block('耶和華是我的牧者，我必不致缺乏。')]}},
    {id:'body',type:'bodySection',bodySection:{kind:'sermon',title:block('主是我們的牧者'),header:{lectureDate:block('2026年10月1日'),contributors:[{role:'speaker',name:block('示範講員')},{role:'transcriber',name:block('示範謄稿')},{role:'editor',name:block('示範完稿')}]},blocks:[block('這是供管理介面驗證的示範內容，不是正式週報。'),block('文字可以在元件內修改，儲存後另行審核與發布。')]}},
    {id:'hymns',type:'hymnLyrics',hymnLyrics:{hymns:[{id:'h1',title:block('敬拜詩歌'),sections:[{id:'verse1',kind:'verse',lines:[block('以感謝的心來敬拜。')]}]}]}},
    {id:'summary',type:'backSummary',items:[item('本週信息摘要。')]},{id:'announcements',type:'announcements',items:[item('本週聚會通知。')]},{id:'prayers',type:'victoriesAndPrayers',items:[item('為弟兄姊妹代禱。')]},
  ]}
  composeMock(document);return document
}
function composeMock(document:OnlineBulletinDocument) {
  document.pages=[];document.layoutManifest.pages=[]
  for(const component of document.components){const pageId=`page-${component.id}`;document.pages.push({id:pageId,width:595.32,height:841.92});document.layoutManifest.pages.push({pageId,slots:bulletinBlocks(document).filter(entry=>entry.componentId===component.id).map(({block},index)=>({id:`slot-${block.id}`,componentId:component.id,blockId:block.id,box:{x:.1,y:.06+index*.065,width:.8,height:.06},fragments:block.sentences.map(sentence=>({sentenceId:sentence.id,start:0,end:Array.from(sentence.spans.map(span=>span.text).join('')).length}))}))})}
}

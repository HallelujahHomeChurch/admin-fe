import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const args=process.argv.slice(2),value=name=>args[args.indexOf(name)+1]
for(const flag of ['--base-url','--playwright-path','--evidence','--output'])if(!args.includes(flag))throw new Error(`Missing ${flag}`)
const base=value('--base-url'),output=resolve(value('--output')),evidence=JSON.parse(readFileSync(value('--evidence'),'utf8'))
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base))throw new Error('Synthetic acceptance requires a local server')
const {chromium}=await import(pathToFileURL(resolve(value('--playwright-path'))).href)
mkdirSync(output,{recursive:true})
const issueId='77777777-7777-4777-8777-777777777777',sourceId='11111111-1111-4111-8111-111111111111',targetId='33333333-3333-4333-8333-333333333333',operationId='22222222-2222-4222-8222-222222222222',hash='a'.repeat(64),proof='b'.repeat(64),now='2026-11-14T10:00:00Z'
const metadata={title:'Synthetic publication acceptance',subtitle:'Synthetic only',issueNumber:1900,date:'2026-11-15'}
const document=locale=>({issueId,series:'general',contentLocale:locale,schemaVersion:'1',templateVersion:locale==='zh-Hant'?'v1':'v2',sourceAssetChecksum:hash,sourcePageCount:1,components:[],pages:[],layoutManifest:{templateVersion:locale==='zh-Hant'?'v1':'v2',rendererVersion:'v2',rendererArtifactSha256:hash,layoutValidationHash:proof,assets:[],pages:[]}})
const makeSource=()=>({issueId,series:'general',contentLocale:'zh-Hant',documentId:sourceId,canonicalVersion:12,canonicalMetadata:metadata,pdfStatus:'published',version:8,draftStatus:'ready',baseRevision:6,incomingRevision:null,publishedRevision:6,publishedMetadata:metadata,metadataSyncPending:false,confirmed:false,extraction:null,layout:{id:'layout',status:'ready',attempts:1,errorCode:''},capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:true,simplifiedPublicationRecovery:false},automation:{autoPublish:false,update:null,summary:'',changeKind:''},notification:{id:'66666666-6666-4666-8666-666666666666',generation:0,status:'accepted',attempts:1,errorCode:'',canonicalVersion:null,createdAt:now,updatedAt:now,nextAttemptAt:null},local:{revision:7,document:document('zh-Hant'),reviewIssues:[]}})
const makeTarget=()=>({...makeSource(),contentLocale:'zh-Hans',documentId:targetId,version:9,publishedRevision:3,layout:{id:'layout',status:'ready',attempts:1,errorCode:'',resultRevision:4},local:{revision:4,document:document('zh-Hans'),reviewIssues:[]},capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:false,simplifiedPublicationRecovery:true},conversion:{id:'conversion',status:'review_ready',attempts:1,errorCode:''},derivation:{sourceDocumentId:sourceId,sourceRevision:6,sourceContentHash:hash,sourceMetadataVersion:12,converterVersion:'synthetic',resultRevision:1,convertedMetadata:metadata,stale:false},derivedPublication:{operationId,source:{documentId:sourceId,revision:6,contentHash:hash,metadataHash:hash},sourceCurrent:true,status:'processing',phase:'publication',conversionJobId:'conversion',resultRevision:4,attempts:1,failureCount:1,createdAt:now,updatedAt:now,nextAttemptAt:null,errorCode:'',lastFailure:{code:'simplified_publication_failed',at:now,attempts:1,kind:'failure',phase:'publication'},history:[{code:'simplified_publication_failed',at:now,attempts:1,kind:'failure',phase:'publication'}],hasMore:true,historyCoverage:'partial',recovery:null}})
const bulletin={id:issueId,version:12,issueNumber:1900,issueDate:metadata.date,status:'published',createdAt:now,updatedAt:now,createdBy:'synthetic',updatedBy:'synthetic',versions:[{id:'88888888-8888-4888-8888-888888888888',issueId,series:'general',locale:'zh-Hant',title:metadata.title,subtitle:metadata.subtitle,pdfAssetId:'99999999-9999-4999-8999-999999999999',pdfFileName:'synthetic.pdf',status:'published',version:1,createdAt:now,updatedAt:now}]}
const browser=await chromium.launch({headless:true})
const results=[]
try{
 for(const width of [1440,390])for(const surface of ['zh-Hans','zh-Hant'])for(const pdfStatus of ['published','unpublished']){
  // Every viewport starts at Detail in a new browser context. No editor CSS is warmed.
  const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage(),requests=[],errors=[]
  let source={...makeSource(),pdfStatus},target={...makeTarget(),pdfStatus:'draft'},receipt=null,original=null
  const issue={...bulletin,status:pdfStatus,versions:bulletin.versions.map(version=>({...version,status:pdfStatus}))}
  page.on('pageerror',error=>errors.push(error.message))
  await context.addCookies([{name:'hhc_admin_locale',value:'en',url:base}])
  await page.route('**/api/**',async route=>{
   const request=route.request(),url=new URL(request.url()),path=url.pathname
   requests.push({method:request.method(),path})
   const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'Cache-Control':'no-store'},body:JSON.stringify(data)})
   const envelope=data=>json({data,meta:{},error:null})
   if(path.endsWith('/session'))return json({authenticated:true,user:{id:'synthetic-actor',email:'synthetic@example.test',display_name:'Synthetic',avatar_url:null},permissions:['cms:bulletins:read','cms:bulletins:write','cms:bulletins:publish'],permission_availability:{status:'available'}})
   if(path.endsWith('/csrf-token'))return json({csrf_token:'synthetic-csrf'})
   if(path.endsWith('/session/access-token')||path.endsWith('/refresh'))return json({access_token:'synthetic-not-a-real-token',expires_in:900})
   if(path.endsWith('/me'))return json({id:'synthetic-actor',email:'synthetic@example.test',roles:['synthetic'],permissions:['cms:bulletins:read','cms:bulletins:write','cms:bulletins:publish']})
   if(path===`/api/admin/bulletins/${issueId}`)return envelope(issue)
   if(path===`/api/admin/bulletins/${issueId}/assets/99999999-9999-4999-8999-999999999999`)return envelope({id:'99999999-9999-4999-8999-999999999999',uploadStatus:'completed',scanStatus:'clean',processingStatus:'not_required',retryable:false})
   const online=path.match(/\/online\/general\/(zh-Hant|zh-Hans)(.*)$/)
   if(online){const state=online[1]==='zh-Hant'?source:target,suffix=online[2]
    if(!suffix)return envelope(state)
    if(suffix==='/recover-publication'){
     const packet={body:request.postData(),version:request.headers()['if-match'],key:request.headers()['idempotency-key']}
     if(!original){original=packet;const input=JSON.parse(packet.body);assert.equal(packet.version,'"9"');assert.equal(input.source.revision,6);assert.equal(input.source.onlineVersion,8);assert.equal(input.targetDocumentId,targetId)
      receipt={receipt:{id:'44444444-4444-4444-8444-444444444444',authorizationId:'55555555-5555-4555-8555-555555555555',operationKey:packet.key,documentId:targetId,canonicalVersion:12,onlineVersion:9,revision:4,layoutValidationHash:proof,source:input.source,publicationOperationId:operationId,outcome:'published',createdAt:now},publication:{documentId:targetId,revision:4,version:10},replayed:false}
      target={...target,version:10,publishedRevision:4,derivedPublication:{...target.derivedPublication,status:'superseded',errorCode:'publication_authority_superseded'}};return route.abort('failed')
     }
     assert.deepEqual(packet,original);return envelope({...receipt,replayed:true})
    }
    if(suffix==='/revisions')return envelope({documentId:state.documentId,items:[],nextBefore:null})
    if(/^\/revisions\/\d+$/.test(suffix))return envelope({documentId:state.documentId,revision:Number(suffix.split('/')[2]),document:state.local?.document??document(online[1]),canonicalMetadata:metadata,reviewIssues:[],createdBy:'synthetic',createdAt:now})
   }
   return json({data:null,error:{code:'not_found',message:'Synthetic unavailable'},meta:{}},404)
  })
  await page.goto(`${base}/content/bulletins/${issueId}`)
  const summary=page.getByRole('region',{name:'Publication status'})
  await summary.waitFor();await page.getByTestId('journey-simplified').getByText('Available · v3').waitFor()
  await page.getByTestId('journey-pdf').getByText(pdfStatus==='published'?'Available':'Unavailable',{exact:true}).waitFor()
  assert.equal(await summary.locator('.publication-journey-channels').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),width===390?1:2)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Cold Detail overflows viewport')
  await page.screenshot({path:`${output}/detail-${surface}-${pdfStatus}-${width}.png`,fullPage:true})
  await page.goto(`${base}/content/bulletins/${issueId}/online/general/${surface}`)
  await page.getByRole('heading',{name:metadata.title,exact:true}).waitFor()
  const advanced=page.locator(surface==='zh-Hans'?'.online-header-more > summary':'.online-conversion > details > summary');await advanced.click()
  await page.getByRole('button',{name:'Check current publication evidence'}).click()
  const dialog=page.getByRole('dialog');await dialog.waitFor()
  await page.keyboard.press('Escape');assert.equal(await dialog.count(),0)
  await page.getByRole('button',{name:'Check current publication evidence'}).focus();await page.keyboard.press('Enter');await dialog.waitFor()
  await page.getByRole('button',{name:'Publish this saved Simplified draft'}).focus();await page.keyboard.press('Enter')
  await page.getByRole('button',{name:'Confirm previous Simplified operation result'}).waitFor()
  assert.equal(requests.filter(r=>r.path.endsWith('/recover-publication')).length,1)
  const stored=await page.evaluate(()=>Object.values(sessionStorage).join(''));assert.ok(stored.includes(original.key));assert.ok(!stored.includes(metadata.title));assert.ok(!stored.includes('synthetic-not-a-real-token'))
  // Original lookup remains available after replacement, no Local, and capability off.
  source={...source,version:11,publishedRevision:8};target={...target,version:11,local:null,capabilities:{...target.capabilities,simplifiedPublicationRecovery:false},derivedPublication:{...target.derivedPublication,sourceCurrent:false}}
  await page.reload();await page.getByRole('button',{name:'Confirm previous Simplified operation result'}).click()
  await page.getByText('The original publication receipt is confirmed. Current availability is shown separately.').waitFor()
  assert.equal(requests.filter(r=>r.path.endsWith('/recover-publication')).length,2)
  assert.equal(requests.filter(r=>r.method!=='GET'&&!r.path.endsWith('/recover-publication')&&!r.path.includes('/account/')).length,0)
  assert.equal(await page.getByRole('button',{name:'Check current publication evidence'}).count(),0)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Receipt flow overflows viewport')
  await page.screenshot({path:`${output}/receipt-${surface}-${pdfStatus}-${width}.png`,fullPage:true})
  assert.deepEqual(errors,[])
  results.push({width,surface,sourcePDFStatus:pdfStatus,coldDetail:true,columns:width===390?1:2,keyboardEscape:true,keyboardConfirmation:true,reloadOriginalReplay:true,sourceReplacementNoLocalCapabilityOff:true,recoveryRequests:2,otherProductMutations:0,notificationMutations:0,errors})
  await context.close()
 }
 writeFileSync(`${output}/acceptance.json`,JSON.stringify({candidate:evidence,results},null,2)+'\n')
 console.log(JSON.stringify({output,results}))
}finally{await browser.close()}

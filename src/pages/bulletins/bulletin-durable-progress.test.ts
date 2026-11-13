import {describe,expect,it} from 'vitest'
import type {AssetStatus,OnlineBulletinState,OnlineBulletinProduction} from '@hallelujahhomechurch/hhc-web-client'
import {acceptBulletinSnapshot,bulletinDurableStages} from './bulletin-durable-progress'

const production:OnlineBulletinProduction={sourceIdentity:'source-a',jobId:'job-a',attemptId:'attempt-a',progressVersion:4,phase:'recognition',status:'running',totalPages:4,currentPage:2,verifiedPages:1,subphase:'recognition',startedAt:null,lastProgressAt:null,heartbeatAt:null,observedAt:'2026-11-13T12:00:00Z',verifiedReuseCount:0}
const state:OnlineBulletinState={issueId:'issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:5,canonicalMetadata:{title:'Weekly',subtitle:'',issueNumber:1743,date:'2026-11-13'},pdfStatus:'published',documentId:'document',version:3,draftStatus:'extracting',baseRevision:null,incomingRevision:null,publishedRevision:null,publishedMetadata:null,metadataSyncPending:false,confirmed:false,local:null,extraction:null,layout:null,production}
const published:OnlineBulletinState={...state,publishedRevision:7,local:{revision:7,reviewIssues:[],document:{issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:4,components:[],pages:[],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:'b'.repeat(64),assets:[],pages:[]}}}}

describe('acceptBulletinSnapshot',()=>{
 it('accepts initial state and preserves scope ownership',()=>{
  expect(acceptBulletinSnapshot(null,state)).toBe(state)
  expect(acceptBulletinSnapshot(state,{...state,issueId:'another'})).toBe(state)
 })
 it('rejects older canonical or document versions even with newer progress',()=>{
  for(const change of [{canonicalVersion:4},{version:2}])expect(acceptBulletinSnapshot(state,{...state,...change,production:{...production,progressVersion:5}})).toBe(state)
 })
 it('rejects regressing progress versions and server observation times',()=>{
  for(const change of [{progressVersion:3},{observedAt:'2026-11-13T11:59:59Z'},{observedAt:'invalid'}])expect(acceptBulletinSnapshot(state,{...state,production:{...production,...change}})).toBe(state)
 })
 it('accepts proof invalidation that lowers counts with a newer version',()=>{
  const next={...state,production:{...production,progressVersion:5,verifiedPages:0}}
  expect(acceptBulletinSnapshot(state,next)).toBe(next)
 })
 it('replaces source and job counts without merging and rejects delayed replaced jobs',()=>{
  const next={...state,production:{...production,sourceIdentity:'source-b',jobId:'job-b',progressVersion:1,verifiedPages:0,observedAt:'2026-11-13T12:00:01Z'}}
  expect(acceptBulletinSnapshot(state,next)).toBe(next)
  expect(acceptBulletinSnapshot(next,state)).toBe(next)
  expect(acceptBulletinSnapshot(state,{...next,production:{...next.production,observedAt:production.observedAt}})).toBe(state)
 })
 it('does not erase a modern progress snapshot with an unordered legacy response',()=>{
  expect(acceptBulletinSnapshot(state,{...state,production:undefined})).toBe(state)
  const changed={...state,canonicalVersion:6,production:undefined}
  expect(acceptBulletinSnapshot(state,changed)).toBe(changed)
 })
 it('rejects invalid ordering fields rather than treating NaN as a new version',()=>{
  expect(acceptBulletinSnapshot(state,{...state,version:NaN})).toBe(state)
  expect(acceptBulletinSnapshot(state,{...state,production:{...production,progressVersion:NaN}})).toBe(state)
 })
})

describe('bulletinDurableStages',()=>{
 it('keeps semantic reconciliation, layout and publication separate from completed extraction',()=>{
  const stages=bulletinDurableStages({...state,production:{...production,phase:'reconciliation',status:'completed',verifiedPages:4,currentPage:null}})
  expect(stages.map(stage=>stage.id)).toEqual(['scan','recognition','reconciliation','layout','publication'])
  expect(stages.map(stage=>stage.status)).toEqual(['unknown','completed','unknown','unknown','waiting'])
 })
 it('uses automation.update exclusively for semantic progress and layout separately',()=>{
  const next={...state,automation:{autoPublish:true,summary:'',changeKind:'' as const,update:{id:'update',status:'planning' as const,attempts:1,errorCode:'',resultRevision:null}},layout:{id:'layout',status:'failed' as const,attempts:1,errorCode:'layout_failed'}}
  expect(bulletinDurableStages(next)[2].status).toBe('running')
  expect(bulletinDurableStages(next)[3].status).toBe('failed')
 })
 it('does not trust reserved production layout/publication phases or completed status as publication proof',()=>{
  for(const phase of ['layout','publication'] as const){
   const stages=bulletinDurableStages({...state,production:{...production,phase,status:'completed'}})
   expect(stages[2].status).toBe('unknown')
   expect(stages[3].status).toBe('unknown')
   expect(stages[4].status).toBe('waiting')
  }
 })
 it('treats unknown totals and invalid counts conservatively',()=>{
  for(const change of [{totalPages:null},{verifiedPages:5},{totalPages:0}])expect(bulletinDurableStages({...state,production:{...production,...change}})[1].status).not.toBe('completed')
 })
 it('retains extraction failure on terminal re-entry',()=>{
  expect(bulletinDurableStages({...state,production:{...production,status:'failed'}})[1].status).toBe('failed')
 })
 it('keeps unknown future publication status unknown',()=>{
  const next:OnlineBulletinState=JSON.parse(JSON.stringify(state))
  Object.assign(next,{pdfStatus:'future-status'})
  expect(bulletinDurableStages(next)[4].status).toBe('unknown')
 })
 it('takes source scan authority from current Asset status rather than geometry totals',()=>{
  const asset:AssetStatus={id:'asset',uploadStatus:'completed',scanStatus:'clean',processingStatus:'ready',retryable:false}
  expect(bulletinDurableStages(state)[0].status).toBe('unknown')
  expect(bulletinDurableStages(state,asset)[0].status).toBe('completed')
  expect(bulletinDurableStages(state,{...asset,scanStatus:'pending'})[0].status).toBe('running')
  expect(bulletinDurableStages(state,{...asset,scanStatus:'failed'})[0].status).toBe('failed')
  expect(bulletinDurableStages(state,{...asset,scanStatus:'infected'})[0].status).toBe('failed')
  expect(bulletinDurableStages(state,{...asset,processingStatus:'pending'})[0].status).toBe('running')
 })
 it('does not call the current pipeline published while a replacement is active or awaiting review',()=>{
  expect(bulletinDurableStages({...published,production:{...production,verifiedPages:4},automation:{autoPublish:true,summary:'',changeKind:'',update:{id:'semantic',status:'planning',attempts:1,errorCode:'',resultRevision:null}}})[4].status).toBe('waiting')
  expect(bulletinDurableStages({...published,incomingRevision:8,production:{...production,phase:'reconciliation',status:'completed',verifiedPages:4}})[4].status).toBe('waiting')
  expect(bulletinDurableStages({...published,production:{...production,phase:'reconciliation',status:'completed',verifiedPages:4}})[4].status).toBe('completed')
 })
})

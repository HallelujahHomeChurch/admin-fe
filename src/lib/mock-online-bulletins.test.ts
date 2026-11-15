import {expect,it} from 'vitest'
import {createMockOnlineBulletins} from './mock-online-bulletins'
import type {BulletinIssue} from '@hallelujahhomechurch/hhc-web-client'

it('keeps Simplified content derived from Traditional and retains immutable history',async()=>{
  const api=createMockOnlineBulletins(()=>({id:'issue',version:1,issueNumber:1740,issueDate:'2026-09-27',versions:[{series:'general',locale:'zh-Hant',title:'信息',subtitle:'',status:'published'}]} as BulletinIssue),async()=>{})
  const source={issueId:'issue',series:'general',contentLocale:'zh-Hant'} as const
  const target={...source,contentLocale:'zh-Hans'} as const
  await api.startOnlineBulletinExtraction(source,0,{canonicalVersion:1,retry:false})
  let hant=await api.getOnlineBulletinState(source)
  await api.confirmOnlineBulletin(source,hant.version,{canonicalVersion:1,revision:hant.local!.revision,pageCount:6,layoutValidationHash:'b'.repeat(64),acceptedIssues:[]})
  hant=await api.getOnlineBulletinState(source)
  await api.startOnlineBulletinConversion(target,0,{canonicalVersion:1,sourceOnlineVersion:hant.version,sourceRevision:hant.local!.revision,retry:false})
  let hans=await api.getOnlineBulletinState(target)
  const components=structuredClone(hans.local!.document.components)
  if(components[0].type!=='cover')throw new Error('fixture')
  components[0].cover.welcome[0].sentences[0].spans[0].text='人工修改'
  await expect(api.saveOnlineBulletinDraft(target,hans.version,{canonicalVersion:1,components})).rejects.toMatchObject({status:409})
  const previousRevision=hans.local!.revision
  await api.saveOnlineBulletinDraft(source,hant.version,{canonicalVersion:1,components:hant.local!.document.components})
  hant=await api.getOnlineBulletinState(source)
  await api.confirmOnlineBulletin(source,hant.version,{canonicalVersion:1,revision:hant.local!.revision,pageCount:6,layoutValidationHash:'b'.repeat(64),acceptedIssues:[]})
  hant=await api.getOnlineBulletinState(source);hans=await api.getOnlineBulletinState(target)
  await api.startOnlineBulletinConversion(target,hans.version,{canonicalVersion:1,sourceOnlineVersion:hant.version,sourceRevision:hant.local!.revision,retry:false})
  const next=await api.getOnlineBulletinState(target)
  expect(next.local!.document.components).not.toEqual(components)
  expect(next.local!.revision).toBeGreaterThan(previousRevision)
  expect(next.incomingRevision).toBeNull()
  expect((await api.getOnlineBulletinRevision(target,previousRevision)).revision).toBe(previousRevision)
  expect((await api.getOnlineBulletinState(source)).local!.document.contentLocale).toBe('zh-Hant')
})

it('exercises source restoration, text saves and removal without erasing published content',async()=>{
 const api=createMockOnlineBulletins(()=>({id:'issue',version:1,issueNumber:1743,issueDate:'2026-10-18',versions:[{series:'general',locale:'zh-Hant',title:'信息',subtitle:'',status:'published'}]} as BulletinIssue),async()=>{})
 const edition={issueId:'issue',series:'general',contentLocale:'zh-Hant'} as const
 await api.startOnlineBulletinExtraction(edition,0,{canonicalVersion:1,retry:false})
 let state=await api.getOnlineBulletinState(edition),catalog=await api.getOnlineBulletinSourceParts(edition)
 await api.repairOnlineBulletinSource(edition,state.version,{canonicalVersion:1,revision:catalog.revision,sourceChecksum:catalog.sourceChecksum,partId:catalog.parts[0].id,componentId:'body',alt:'Synthetic image'})
 state=await api.getOnlineBulletinState(edition)
 expect(state.confirmed).toBe(false);expect(state.local!.document.layoutManifest.rendererVersion).toBe('v11')
 const components=state.local!.document.components.map(({illustrations:_pictures,...component})=>component)
 await api.saveOnlineBulletinDraft(edition,state.version,{canonicalVersion:1,components})
 state=await api.getOnlineBulletinState(edition);catalog=await api.getOnlineBulletinSourceParts(edition)
 expect(state.local!.document.components.find(component=>component.id==='body')?.illustrations).toHaveLength(1)
 await api.repairOnlineBulletinSource(edition,state.version,{canonicalVersion:1,revision:catalog.revision,sourceChecksum:catalog.sourceChecksum,partId:catalog.parts[0].id,componentId:'body',remove:true})
 expect((await api.getOnlineBulletinState(edition)).local!.document.components.find(component=>component.id==='body')?.illustrations).toEqual([])
})

it('models automatic publication and keeps saved corrections on a subsequent update',async()=>{
  const issue={id:'automatic',version:1,issueNumber:1746,issueDate:'2026-11-08',versions:[{series:'general',locale:'zh-Hant',title:'示範週報',subtitle:'',status:'draft'}]} as BulletinIssue
  const api=createMockOnlineBulletins(()=>structuredClone(issue),async()=>{issue.versions[0].status='published';issue.version++})
  const edition={issueId:issue.id,series:'general',contentLocale:'zh-Hant'} as const
  await api.startOnlineBulletinExtraction(edition,0,{canonicalVersion:1,autoPublish:true,retry:false})
  let current=await api.getOnlineBulletinState(edition)
  expect(current.automation?.autoPublish).toBe(true)
  expect(current.publishedRevision).toBe(current.local?.revision)
  expect(current.pdfStatus).toBe('published')
  const components=structuredClone(current.local!.document.components)
  if(components[0].type!=='cover')throw new Error('fixture')
  components[0].cover.welcome[0].sentences[0].spans[0].text='保留的管理員修訂'
  await api.saveOnlineBulletinDraft(edition,current.version,{canonicalVersion:current.canonicalVersion,components})
  current=await api.getOnlineBulletinState(edition)
  expect(current.automation?.autoPublish).toBe(false)
  await api.startOnlineBulletinExtraction(edition,current.version,{canonicalVersion:current.canonicalVersion,autoPublish:true,retry:false})
  current=await api.getOnlineBulletinState(edition)
  expect(current.local!.document.components[0]).toEqual(components[0])
  expect(current.publishedRevision).toBe(current.local?.revision)
  const hans=await api.getOnlineBulletinState({...edition,contentLocale:'zh-Hans'})
  expect(hans.publishedRevision).toBe(hans.local?.revision)
})

it('uses typed candidate recovery receipts for a synthetic saved draft and replays after withdrawal without publishing again',async()=>{
 const api=createMockOnlineBulletins(()=>({id:'issue',version:1,issueNumber:1747,issueDate:'2026-11-15',versions:[{series:'general',locale:'zh-Hant',title:'Synthetic',subtitle:'',status:'published'}]} as BulletinIssue),async()=>{})
 const selector={issueId:'issue',series:'general',contentLocale:'zh-Hant'} as const
 await api.startOnlineBulletinExtraction(selector,0,{canonicalVersion:1,retry:false})
 let state=await api.getOnlineBulletinState(selector)
 expect(state.capabilities?.qualifiedDraftRecovery).toBe(true)
 expect(state.production?.verifiedPages).toBe(6)
 const input={canonicalVersion:1,revision:state.local!.revision,layoutValidationHash:state.local!.document.layoutManifest.layoutValidationHash!},key=crypto.randomUUID()
 const first=await api.recoverOnlineBulletinPublication(selector,state.version,input,key)
 state=await api.getOnlineBulletinState(selector)
 await api.unpublishOnlineBulletin(selector,state.version,{canonicalVersion:1})
 const replay=await api.recoverOnlineBulletinPublication(selector,first.receipt.onlineVersion,input,key)
 expect(replay.replayed).toBe(true)
 expect(replay.receipt).toEqual(first.receipt)
 expect((await api.getOnlineBulletinState(selector)).publishedRevision).toBeNull()
})
it('keeps separate Simplified human receipts and initial submission across exact replay after source withdrawal',async()=>{
 const issue={id:'77777777-7777-4777-8777-777777777777',version:1,issueNumber:1900,issueDate:'2026-11-15',versions:[{series:'general',locale:'zh-Hant',title:'Synthetic',subtitle:'',status:'published'}]} as BulletinIssue
 const api=createMockOnlineBulletins(()=>structuredClone(issue),async()=>{})
 const hant={issueId:issue.id,series:'general',contentLocale:'zh-Hant'} as const,hans={...hant,contentLocale:'zh-Hans'} as const
 await api.startOnlineBulletinExtraction(hant,0,{canonicalVersion:1,retry:false,autoPublish:true,notifySubscribers:true})
 const originalSource=await api.getOnlineBulletinState(hant)
 let target=await api.getOnlineBulletinState(hans)
 expect(target.capabilities?.simplifiedPublicationRecovery).toBe(true)
 expect(target.derivedPublication?.status).toBe('completed')
 await api.unpublishOnlineBulletin(hans,target.version,{canonicalVersion:1})
 target=await api.getOnlineBulletinState(hans)
 const input={canonicalVersion:1,targetDocumentId:target.documentId,source:{documentId:originalSource.documentId,revision:originalSource.publishedRevision!,contentHash:target.derivedPublication!.source.contentHash!,onlineVersion:originalSource.version},publicationOperationId:target.derivedPublication!.operationId,revision:target.local!.revision,layoutValidationHash:target.local!.document.layoutManifest.layoutValidationHash!},key=crypto.randomUUID(),version=target.version
 const first=await api.recoverSimplifiedOnlineBulletinPublication(hans,version,input,key)
 const published=await api.getOnlineBulletinState(hans)
 expect(published.derivedPublication?.operationId).toBe(input.publicationOperationId)
 expect(published.derivedPublication?.recovery?.authorizationId).toBe(first.receipt.authorizationId)
 expect(published.derivedPublication?.status).toBe('completed')
 await api.unpublishOnlineBulletin(hant,originalSource.version,{canonicalVersion:1})
 const replay=await api.recoverSimplifiedOnlineBulletinPublication(hans,version,input,key)
 expect(replay.replayed).toBe(true);expect(replay.receipt).toEqual(first.receipt)
 expect((await api.getOnlineBulletinState(hans)).version).toBe(published.version)
 expect((await api.getOnlineBulletinState(hant)).notification).toEqual(originalSource.notification)
 await expect(api.recoverOnlineBulletinPublication(hant,originalSource.version,{canonicalVersion:1,revision:originalSource.local!.revision,layoutValidationHash:originalSource.local!.document.layoutManifest.layoutValidationHash!},key)).rejects.toMatchObject({status:409})
})

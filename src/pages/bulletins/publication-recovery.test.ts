import {expect,it} from 'vitest'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {readPublicationRecovery,recoveryBelongsToActorIssue,recoveryMatchesSource,recoveryStorageKey,type PendingPublicationRecovery} from './publication-recovery'

const hash='a'.repeat(64)
const pending:PendingPublicationRecovery={accountId:'actor',issueId:'issue',documentId:'document',sourceIdentity:hash,onlineVersion:7,canonicalVersion:4,revision:2,layoutValidationHash:hash,key:'original-key'}
const state:OnlineBulletinState={issueId:'issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:4,canonicalMetadata:{title:'Weekly',subtitle:'',issueNumber:1747,date:'2026-11-15'},pdfStatus:'published',documentId:'document',version:7,draftStatus:'ready',baseRevision:2,incomingRevision:null,publishedRevision:null,publishedMetadata:null,metadataSyncPending:false,confirmed:false,extraction:null,layout:null,local:{revision:2,reviewIssues:[],document:{issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:hash,sourcePageCount:4,components:[],pages:[],layoutManifest:{templateVersion:'v1',rendererVersion:'v11',rendererArtifactSha256:hash,layoutValidationHash:hash,assets:[],pages:[]}}}}

it('keeps original operation ownership actor-and-issue scoped independently of current source',()=>{
 expect(recoveryBelongsToActorIssue(pending,'actor','issue')).toBe(true)
 expect(recoveryBelongsToActorIssue(pending,'another','issue')).toBe(false)
 expect(recoveryBelongsToActorIssue(pending,'actor','another')).toBe(false)
})
it('requires the exact current online CAS when authorizing a new operation',()=>{
 expect(recoveryMatchesSource(pending,'actor',state)).toBe(true)
 expect(recoveryMatchesSource(pending,'actor',{...state,version:8})).toBe(false)
 expect(recoveryMatchesSource(pending,'actor',{...state,canonicalVersion:5})).toBe(false)
 expect(recoveryMatchesSource(pending,'actor',{...state,documentId:'new'})).toBe(false)
})
it('rejects another actor record even when copied under the current actor storage key',()=>{
 sessionStorage.setItem(recoveryStorageKey('another','issue'),JSON.stringify(pending))
 expect(readPublicationRecovery('another','issue')).toBe('invalid')
 sessionStorage.clear()
})
it('keeps an empty stored operation closed as invalid instead of treating it as absent',()=>{
 sessionStorage.setItem(recoveryStorageKey('actor','issue'),'')
 expect(readPublicationRecovery('actor','issue')).toBe('invalid')
 sessionStorage.clear()
})

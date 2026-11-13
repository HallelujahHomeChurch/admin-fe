import {describe,expect,it} from 'vitest'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {canOfferEarlyPDF,canChangePDFPlan} from './publication-plan'
const expected={issueId:'issue',canonicalVersion:3,assetId:'asset'}
const state={issueId:'issue',series:'general',contentLocale:'zh-Hant',canonicalVersion:3,version:4,pdfStatus:'draft',capabilities:{explicitOnlinePublication:true,qualifiedDraftRecovery:true},automation:{autoPublish:true,update:null},production:{status:'running'}} as OnlineBulletinState
describe('separate early PDF and plan-change actions',()=>{
 it('offers healthy current early publication only with explicit capability and clean source',()=>{
  expect(canOfferEarlyPDF(state,expected,true)).toBe(true)
  expect(canOfferEarlyPDF(state,expected,false)).toBe(false)
  for(const next of [{...state,capabilities:undefined},{...state,canonicalVersion:2},{...state,issueId:'other'},{...state,automation:{...state.automation!,autoPublish:false}},{...state,production:{...state.production!,status:'failed' as const}}])expect(canOfferEarlyPDF(next,expected,true)).toBe(false)
 })
 it('does not treat an earlier disposition as a current-source failure',()=>{
  const earlier={...state,automation:{...state.automation!,disposition:{status:'failed',canonicalVersion:2,sourceAssetId:'old'}}} as OnlineBulletinState
  expect(canOfferEarlyPDF(earlier,expected,true)).toBe(true)
  expect(canOfferEarlyPDF({...earlier,automation:{...earlier.automation!,disposition:{...earlier.automation!.disposition!,canonicalVersion:2,sourceAssetId:'asset'}}},expected,true)).toBe(false)
 })
 it('offers plan changes only for an active plan, including a published PDF',()=>{
  expect(canChangePDFPlan({...state,automation:{...state.automation!,autoPublish:false}},expected,true)).toBe(false)
  expect(canChangePDFPlan({...state,pdfStatus:'published'},expected,false)).toBe(true)
  expect(canChangePDFPlan({...state,pdfStatus:'unpublished'},expected,true)).toBe(true)
  expect(canOfferEarlyPDF({...state,pdfStatus:'unpublished'},expected,true)).toBe(false)
  expect(canChangePDFPlan({...state,capabilities:undefined},expected,true)).toBe(false)
 })
})

import { describe, expect, it } from 'vitest'
import type { DSRRequest } from '../lib/api'
import { hasDSRExceptions, hasUnverifiedDSRCoverage, dsrReplyDraft } from './dsr-guidance'

function caseWith(status: 'succeeded' | 'not_applicable', codes: string[]): DSRRequest {
 return { id: 'synthetic', request_type: 'restrict_processing', status: 'completed', version: 1, submitted_at: '2026-09-30T00:00:00Z', identity_verified_at: '2026-09-30T00:00:00Z', executions: [{ owner: 'notification', action: 'restrict_processing', status, attempt_count: 1, result_summary: { reason_codes: codes } }] }
}
describe('DSR coverage warnings', () => {
 it('does not infer a legal exception from not_applicable alone', () => {
  const request = caseWith('not_applicable', [])
  expect(hasDSRExceptions(request)).toBe(false)
  expect(hasUnverifiedDSRCoverage(request)).toBe(true)
 })
 it('keeps an unknown legacy result pending verification', () => {
  const request = caseWith('not_applicable', ['legacy_retained_unknown_reason'])
  expect(hasDSRExceptions(request)).toBe(false)
  expect(hasUnverifiedDSRCoverage(request)).toBe(true)
 })
 it('does not hide an unknown retention signal in a successful execution', () => {
  const request = caseWith('succeeded', ['legacy_retained_unknown_reason'])
  expect(hasDSRExceptions(request)).toBe(false)
  expect(hasUnverifiedDSRCoverage(request)).toBe(true)
 })
 it('keeps unknown coverage visible alongside a recognized retention result', () => {
  const request = caseWith('not_applicable', ['ordinary_receipt_retention', 'legacy_owner_reason'])
  expect(hasDSRExceptions(request)).toBe(true)
  expect(hasUnverifiedDSRCoverage(request)).toBe(true)
 })
 it('accepts complete evidence of no records only within an explicit scope', () => {
  const request = caseWith('not_applicable', [])
  request.executions![0].result_summary = { coverage_state: 'complete', review_outcome: 'no_records', review_scope: 'Account-bound avatar references only' }
  expect(hasDSRExceptions(request)).toBe(false)
  expect(hasUnverifiedDSRCoverage(request)).toBe(false)
  request.executions![0].result_summary.review_scope = ''
  expect(hasUnverifiedDSRCoverage(request)).toBe(true)
 })
 it('does not accept partial or contradictory no-records evidence', () => {
  const request = caseWith('succeeded', [])
  request.executions![0].result_summary = { coverage_state: 'partial', review_outcome: 'no_records', review_scope: 'A partial page' }
  expect(hasUnverifiedDSRCoverage(request)).toBe(true)
  request.executions![0].result_summary = { coverage_state: 'complete', review_outcome: 'no_records', review_scope: 'Account-bound avatars', record_count: 3 }
  expect(hasUnverifiedDSRCoverage(request)).toBe(true)
 })
 it('preserves actual retention evidence', () => {
  const request = caseWith('not_applicable', ['ordinary_receipt_retention'])
  expect(hasDSRExceptions(request)).toBe(true)
  expect(hasUnverifiedDSRCoverage(request)).toBe(false)
 })
 it('preserves an explicit reviewed exclusion', () => {
  const request = caseWith('not_applicable', ['DSR_REQUEST_OUT_OF_SCOPE'])
  expect(hasDSRExceptions(request)).toBe(true)
  expect(hasUnverifiedDSRCoverage(request)).toBe(false)
 })
})

describe('DSR public reply drafts',()=>{
 const request:DSRRequest={id:'synthetic',request_type:'access_export',status:'processing',version:3,submitted_at:'2026-09-30T00:00:00Z',identity_verified_at:'2026-09-30T00:00:00Z',review_requirements:[{key:'website-content',execution_owner:'website_manual'}],review_items:[{key:'website-content',execution_owner:'website_manual',coverage_state:'complete',outcome:'retained',evidence_ref:'PRIVATE SOURCE',reason:'PRIVATE REASON',public_response:'Explicit public exception',observed_at:'2026-09-30T00:00:00Z',recorded_at:'2026-09-30T01:00:00Z',recorded_version:2,reviewed_by:'reviewer'}]}
 it('uses only saved complete outcomes and leaves private proof out',()=>{
  const draft=dsrReplyDraft(request,'website_manual','en')!
  expect(draft).toContain('Website content')
  expect(draft).toContain('Records retained')
  expect(draft).toContain('support@alive.org.tw')
  expect(draft).not.toContain('PRIVATE')
  expect(draft).not.toContain('Explicit public exception') // Server appends saved public explanations once.
  expect(draft).not.toContain('reviewer')
  expect(dsrReplyDraft({...request,review_items:[{...request.review_items![0],public_response:'a'.repeat(3900)}]},'website_manual','en')).toBeUndefined()
  const unknown: DSRRequest = JSON.parse(JSON.stringify(request).replace('retained','unknown'))
  expect(dsrReplyDraft(unknown,'website_manual','en')).toBeUndefined()
 })
 it('does not fabricate results for partial, unknown or unsaved sources',()=>{
  expect(dsrReplyDraft({...request,review_items:[]},'website_manual','en')).toBeUndefined()
  expect(dsrReplyDraft({...request,review_items:[{...request.review_items![0],recorded_at:new Date(Date.now()+86400_000).toISOString()}]},'website_manual','en')).toBeUndefined()
  expect(dsrReplyDraft({...request,review_items:[{...request.review_items![0],coverage_state:'partial'}]},'website_manual','en')).toBeUndefined()
  expect(dsrReplyDraft({...request,review_requirements:[{key:'unknown',execution_owner:'website_manual'}]},'website_manual','en')).toBeUndefined()
 })
})

it('treats an explicitly superseded withdrawal as ended work, not a legal exception', () => {
 const request=caseWith('not_applicable',['DSR_WITHDRAWAL_SUPERSEDED_BY_ERASURE'])
 request.executions![0].action='withdraw_restriction'
 expect(hasUnverifiedDSRCoverage(request)).toBe(false)
 expect(hasDSRExceptions(request)).toBe(false)
 request.executions![0].action='restrict_processing'
 expect(hasUnverifiedDSRCoverage(request)).toBe(true)
})

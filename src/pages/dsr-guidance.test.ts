import { describe, expect, it } from 'vitest'
import type { DSRRequest } from '../lib/api'
import { hasDSRExceptions, hasUnverifiedDSRCoverage } from './dsr-guidance'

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

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { DSRRequest } from '../lib/api'
import { DSRReviewChecklist } from './DSRReviewChecklist'

const request: DSRRequest = {
 id: 'synthetic-case', request_type: 'correction', status: 'processing', version: 7,
 identity_verified_at: '2026-09-30T00:00:00Z', submitted_at: '2026-09-30T00:00:00Z',
 executions: [{ owner: 'website_manual', action: 'correct', status: 'manual', attempt_count: 0, result_summary: {} }],
 review_requirements: [{ key: 'website-content', execution_owner: 'website_manual', source_boundary: 'Synthetic exact source' }],
}

describe('manual review evidence form', () => {
 it('requires an explicit result and private evidence; does not pre-check new tasks', async () => {
  const save = vi.fn().mockResolvedValue(true)
  render(<DSRReviewChecklist request={request} owner="website_manual" locale="en" canManage onSave={save} />)
  expect(screen.getByLabelText('Coverage')).toHaveValue('')
  expect(screen.getByLabelText('Review result')).toHaveValue('')
  expect(screen.getByRole('button', { name: 'Save review draft' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Coverage'), { target: { value: 'complete' } })
  fireEvent.change(screen.getByLabelText('Review result'), { target: { value: 'no_records' } })
  fireEvent.change(screen.getByLabelText('Private evidence reference'), { target: { value: 'Restricted synthetic source proof' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save review draft' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith(7, [{ key: 'website-content', coverage_state: 'complete', outcome: 'no_records', evidence_ref: 'Restricted synthetic source proof', reason: '', public_response: '' }]))
  expect(save.mock.calls[0][1][0]).not.toHaveProperty('reviewed_by')
 })
 it('preserves a dirty draft on a newer case and requires reload', () => {
  const save = vi.fn()
  const props = { request, owner: 'website_manual' as const, locale: 'en', canManage: true, onSave: save }
  const { rerender } = render(<DSRReviewChecklist {...props} />)
  fireEvent.change(screen.getByLabelText('Private evidence reference'), { target: { value: 'Unsaved proof' } })
  rerender(<DSRReviewChecklist {...props} request={{ ...request, version: 8 }} />)
  expect(screen.getByLabelText('Private evidence reference')).toHaveValue('Unsaved proof')
  expect(screen.getByRole('button', { name: 'Save review draft' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Discard draft and load latest case' }))
  expect(screen.getByLabelText('Private evidence reference')).toHaveValue('')
 })
 it('fails closed for an unknown required scope', () => {
  render(<DSRReviewChecklist request={{ ...request, review_requirements: [{ key: 'unknown-future-scope', execution_owner: 'website_manual' }] }} owner="website_manual" locale="en" canManage onSave={vi.fn()} />)
  expect(screen.getByRole('alert')).toHaveTextContent('This review scope needs maintainer support')
  expect(screen.queryByRole('button', { name: 'Save review draft' })).not.toBeInTheDocument()
 })
})

it('requires saved complete evidence to enable completion, even with a retention decision', async () => {
 const { hasCompleteDSRChecklist } = await import('./dsr-guidance')
 const checked: DSRRequest = { ...request, review_items: [{ key: 'website-content', execution_owner: 'website_manual', coverage_state: 'complete', outcome: 'retained', evidence_ref: 'Private proof', reason: 'Reviewed decision reference', public_response: 'Explained retention purpose', observed_at: '2026-09-30T01:00:00Z', recorded_at: '2026-09-30T01:01:00Z', reviewed_by: 'reviewer', recorded_version: 6 }] }
 expect(hasCompleteDSRChecklist(request, 'website_manual')).toBe(false)
 expect(hasCompleteDSRChecklist(checked, 'website_manual')).toBe(true)
 expect(hasCompleteDSRChecklist({ ...checked, review_items: [{ ...checked.review_items![0], coverage_state: 'partial' }] }, 'website_manual')).toBe(false)
 expect(hasCompleteDSRChecklist({ ...checked, review_items: [{ ...checked.review_items![0], public_response: '' }] }, 'website_manual')).toBe(false)
})

it('requires reload when required scope changes without a case version change', () => {
 const save = vi.fn()
 const props = { request, owner: 'website_manual' as const, locale: 'en', canManage: true, onSave: save }
 const { rerender } = render(<DSRReviewChecklist {...props} />)
 fireEvent.change(screen.getByLabelText('Coverage'), { target: { value: 'complete' } })
 fireEvent.change(screen.getByLabelText('Review result'), { target: { value: 'no_records' } })
 fireEvent.change(screen.getByLabelText('Private evidence reference'), { target: { value: 'Unsaved proof' } })
 rerender(<DSRReviewChecklist {...props} request={{ ...request, review_requirements: [] }} />)
 expect(screen.getByRole('button', { name: 'Save review draft' })).toBeDisabled()
 fireEvent.click(screen.getByRole('button', { name: 'Discard draft and load latest case' }))
 expect(save).not.toHaveBeenCalled()
 expect(screen.queryByRole('button', { name: 'Save review draft' })).not.toBeInTheDocument()
})

it('copies only a checked current source reference and keeps outcome explicit',()=>{
 const observed={key:'provider-profile' as const,state:'checked' as const,case_version:7,observed_at:'2026-09-30T02:00:00Z',profile_count:2,additional_payload_count:0,source_boundary:'Account profile payloads only'}
 const fixture:DSRRequest={...request,request_type:'access_export',review_requirements:[{key:'provider-profile',execution_owner:'website_manual'}],review_source_observations:[observed]}
 render(<DSRReviewChecklist request={fixture} owner="website_manual" locale="en" canManage onSave={vi.fn()} />)
 fireEvent.click(screen.getByRole('button',{name:'Use source observation'}))
 expect((screen.getByLabelText('Private evidence reference') as HTMLTextAreaElement).value).toContain('synthetic-case')
 expect((screen.getByLabelText('Private evidence reference') as HTMLTextAreaElement).value).toContain('2026-09-30T02:00:00Z')
 expect(screen.getByLabelText('Coverage')).toHaveValue('')
 expect(screen.getByLabelText('Review result')).toHaveValue('')
 expect(screen.getByRole('button',{name:'Save review draft'})).toBeDisabled()
 expect(screen.getByRole('button',{name:'Use source observation'})).toBeDisabled()
})
it.each(['unavailable','stale','malformed'])('never adopts an unavailable or invalid source (%s)',kind=>{
 const source={key:'provider-profile' as const,state:kind==='unavailable'?'unavailable' as const:'checked' as const,case_version:kind==='stale'?6:7,observed_at:'2026-09-30T02:00:00Z',profile_count:2,additional_payload_count:kind==='malformed'?3:0,source_boundary:'Account profile payloads only'}
 const fixture:DSRRequest={...request,review_requirements:[{key:'provider-profile',execution_owner:'website_manual'}],review_source_observations:[source]}
 render(<DSRReviewChecklist request={fixture} owner="website_manual" locale="en" canManage onSave={vi.fn()} />)
 expect(screen.queryByRole('button',{name:'Use source observation'})).not.toBeInTheDocument()
 expect(screen.getByLabelText('Private evidence reference')).toHaveValue('')
})

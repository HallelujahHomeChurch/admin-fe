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

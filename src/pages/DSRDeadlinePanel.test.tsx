import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { DSRRequest, DSRDeadlinePreview } from '../lib/api'
import { DSRDeadlinePanel } from './DSRDeadlinePanel'
const request = {
  id: 'case-1',
  version: 2,
  status: 'processing',
  request_type: 'access_export',
  deadline_state: 'needs_review',
  deadline_policy_enabled: true,
  received_at: '2026-10-01T00:00:00Z',
  received_source: 'portal',
} as DSRRequest
const preview: DSRDeadlinePreview = {
  request_id: 'case-1',
  version: 2,
  received_at: request.received_at!,
  policy_version: 'fixture',
  policy_hash: 'a'.repeat(64),
  original_due_at: '2026-10-16T15:59:59.999999Z',
  maximum_due_at: '2026-10-31T15:59:59.999999Z',
}
it('keeps policy off without a confirmation control', () => {
  render(
    <DSRDeadlinePanel
      request={{ ...request, deadline_policy_enabled: false }}
      locale="en"
      canManage
      onPreview={vi.fn()}
      onConfirm={vi.fn()}
      onExtend={vi.fn()}
    />,
  )
  expect(screen.getByText(/Deadline automation is not enabled/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Preview deadline' })).not.toBeInTheDocument()
})
it('binds confirmation to a fresh preview and preserves private evidence on conflict', async () => {
  const onConfirm = vi.fn().mockResolvedValue(false),
    onPreview = vi.fn().mockResolvedValue(preview)
  const props = { request, locale: 'en', canManage: true, onPreview, onConfirm, onExtend: vi.fn() }
  const { rerender } = render(<DSRDeadlinePanel {...props} />)
  await userEvent.click(screen.getByText('Review receipt and deadline'))
  fireEvent.change(screen.getByLabelText('Private receipt evidence reference'), {
    target: { value: 'safe-ref' },
  })
  await userEvent.click(screen.getByRole('button', { name: 'Preview deadline' }))
  await screen.findByText(/fixture/)
  await userEvent.click(screen.getByLabelText('I verified the receipt evidence and preview.'))
  await userEvent.click(screen.getByRole('button', { name: 'Save verified deadline' }))
  await userEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Confirm deadline',
    }),
  )
  expect(onConfirm).toHaveBeenCalledWith({
    preview,
    received_source: 'portal',
    receipt_evidence_ref: 'safe-ref',
    confirmed: true,
  })
  expect(screen.getByLabelText('Private receipt evidence reference')).toHaveValue('safe-ref')
  expect(screen.getByRole('button', { name: 'Save verified deadline' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Preview deadline' }))
  await userEvent.click(screen.getByLabelText('I verified the receipt evidence and preview.'))
  rerender(<DSRDeadlinePanel {...props} request={{ ...request, version: 3 }} />)
  expect(screen.getByRole('button', { name: 'Save verified deadline' })).toBeDisabled()
})

it('requires a public reason and a fresh explicit extension confirmation', async () => {
  const onExtend = vi.fn().mockResolvedValue(false)
  const current = {
    ...request,
    deadline_state: 'confirmed',
    decision_due_at: '2030-10-16T15:59:59Z',
    deadline: {
      policy_hash: preview.policy_hash,
      original_due_at: '2030-10-16T15:59:59Z',
      maximum_due_at: '2030-10-31T15:59:59Z',
      confirmed_at: '2030-10-01T00:00:00Z',
    },
  } as DSRRequest
  const props = {
    request: current,
    locale: 'en',
    canManage: true,
    onPreview: vi.fn(),
    onConfirm: vi.fn(),
    onExtend,
  }
  const { rerender } = render(<DSRDeadlinePanel {...props} />)
  await userEvent.click(screen.getByText('Extend decision deadline', { selector: 'summary' }))
  expect(screen.getByRole('button', { name: 'Extend decision deadline' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Public extension reason'), {
    target: { value: 'Source review needs more time.' },
  })
  await userEvent.click(
    screen.getByLabelText('I reviewed the reason, deadline and notification consequences.'),
  )
  await userEvent.click(screen.getByRole('button', { name: 'Extend decision deadline' }))
  await userEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Confirm extension',
    }),
  )
  expect(onExtend).toHaveBeenCalledWith(
    expect.objectContaining({
      version: 2,
      public_reason: 'Source review needs more time.',
      confirmed: true,
    }),
  )
  expect(screen.getByLabelText('Public extension reason')).toHaveValue(
    'Source review needs more time.',
  )
  expect(screen.getByRole('button', { name: 'Extend decision deadline' })).toBeDisabled()
  rerender(
    <DSRDeadlinePanel
      {...props}
      request={{
        ...current,
        deadline: {
          ...current.deadline!,
          extension: {
            from_due_at: current.decision_due_at!,
            new_due_at: current.deadline!.maximum_due_at,
            public_reason: 'Recorded',
            recorded_at: '2030-10-02T00:00:00Z',
            recorded_by: 'actor',
          },
        },
      }}
    />,
  )
  expect(screen.queryByRole('button', { name: 'Extend decision deadline' })).not.toBeInTheDocument()
})

it('keeps a new server deadline clean and clears a saved extension draft', async()=>{
 const dirty=vi.fn(), onExtend=vi.fn().mockResolvedValue(true)
 const props={request,locale:'en',canManage:true,onPreview:vi.fn(),onConfirm:vi.fn(),onExtend,onDirtyChange:dirty}
 const {rerender}=render(<DSRDeadlinePanel {...props}/>)
 const current={...request,deadline_state:'confirmed',decision_due_at:'2030-10-16T15:59:59Z',deadline:{policy_hash:preview.policy_hash,original_due_at:'2030-10-16T15:59:59Z',maximum_due_at:'2030-10-31T15:59:59Z',confirmed_at:'2030-10-01T00:00:00Z'}} as DSRRequest
 rerender(<DSRDeadlinePanel {...props} request={current}/>)
 await waitFor(()=>expect(dirty).toHaveBeenLastCalledWith(false))
 await userEvent.click(screen.getByText('Extend decision deadline',{selector:'summary'}))
 fireEvent.change(screen.getByLabelText('New deadline (your local time)'),{target:{value:'2030-10-20T12:00'}})
 fireEvent.change(screen.getByLabelText('Public extension reason'),{target:{value:'Reviewed extension'}})
 await userEvent.click(screen.getByLabelText('I reviewed the reason, deadline and notification consequences.'))
 await userEvent.click(screen.getByRole('button',{name:'Extend decision deadline'}))
 await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Confirm extension'}))
 await waitFor(()=>expect(dirty).toHaveBeenLastCalledWith(false))
})

import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DSRExternalIntakeDialog } from './DSRExternalIntakeDialog'
import type { DSRRequest } from '../lib/api'

const result = { id: 'synthetic-case', request_type: 'access_export', status: 'submitted', submitted_at: '2026-09-01T01:00:00Z', version: 1 } as DSRRequest
async function fill() {
 await userEvent.click(screen.getByRole('button', { name: 'Register external request' }))
 fireEvent.change(screen.getByLabelText('Actual receipt time'), { target: { value: '2026-09-01T09:00' } })
 fireEvent.change(screen.getByLabelText('Requester label'), { target: { value: 'Synthetic requester' } })
 fireEvent.change(screen.getByLabelText('Restricted original source reference'), { target: { value: 'restricted synthetic source' } })
}
describe('External DSR intake', () => {
 it('omits hidden correction values after switching to another request type', async () => {
  const create = vi.fn().mockResolvedValue(result)
  render(<DSRExternalIntakeDialog locale="en" create={create} onCreated={vi.fn()} />)
  await fill()
  await userEvent.selectOptions(screen.getByLabelText('Request type'), 'correction')
  for (const label of ['Current value', 'Requested value']) fireEvent.change(screen.getByLabelText(label), { target: { value: 'private correction detail' } })
  await userEvent.selectOptions(screen.getByLabelText('Request type'), 'access_export')
  await userEvent.click(screen.getByRole('button', { name: 'Register case' }))
  expect(create.mock.calls[0][0]).not.toHaveProperty('current_value')
  expect(create.mock.calls[0][0]).not.toHaveProperty('requested_value')
 })
 it('keeps the same frozen creation key and payload after an unknown network result, including close and reopen', async () => {
  const create = vi.fn().mockRejectedValueOnce(new Error('network result unknown')).mockResolvedValueOnce(result), onCreated = vi.fn()
  render(<DSRExternalIntakeDialog locale="en" create={create} onCreated={onCreated} />)
  await fill()
  await userEvent.click(screen.getByRole('button', { name: 'Register case' }))
  await screen.findByRole('alert')
  expect(screen.getByLabelText('Requester label')).toBeDisabled()
  expect(onCreated).not.toHaveBeenCalled()
  const first = create.mock.calls[0][0]
  expect(first).toEqual(expect.objectContaining({ creation_key: expect.any(String), source: 'email', requester_kind: 'self', requester_label: 'Synthetic requester', evidence_ref: 'restricted synthetic source' }))
  expect(first).not.toHaveProperty('user_id'); expect(first).not.toHaveProperty('recipient')
  await userEvent.click(screen.getAllByRole('button', { name: 'Close' })[0])
  await userEvent.click(screen.getByRole('button', { name: 'Register external request' }))
  await userEvent.click(screen.getByRole('button', { name: 'Retry same registration' }))
  expect(create.mock.calls[1][0]).toEqual(first)
  expect(onCreated).toHaveBeenCalledWith(result)
 })
 it('requires all correction details and rejects a future receipt', async () => {
  const create = vi.fn()
  render(<DSRExternalIntakeDialog locale="en" create={create} onCreated={vi.fn()} />)
  await fill()
  await userEvent.selectOptions(screen.getByLabelText('Request type'), 'correction')
  expect(screen.getByRole('button', { name: 'Register case' })).toBeDisabled()
  for (const label of ['Request description', 'Current value', 'Requested value']) fireEvent.change(screen.getByLabelText(label), { target: { value: 'synthetic detail' } })
  expect(screen.getByRole('button', { name: 'Register case' })).toBeEnabled()
  fireEvent.change(screen.getByLabelText('Actual receipt time'), { target: { value: '2099-01-01T09:00' } })
  expect(screen.getByRole('button', { name: 'Register case' })).toBeDisabled()
  expect(create).not.toHaveBeenCalled()
  expect(within(screen.getByRole('dialog')).getByText(/does not verify identity/)).toBeInTheDocument()
 })
})

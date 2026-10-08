import { ToastProvider } from '@hallelujahhomechurch/ui'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, type DSRRequest } from '../lib/api'
import { MockAdminApi } from '../lib/mock-api'
import { LocaleProvider, useLocale } from '../preferences/locale-context'
import { DataRequestsPage } from './DataRequestsPage'

const api = {
  getDSRDeadlineSummary: vi.fn(),
  correctDSRAccountProfile: vi.fn(), fulfilExternalDSRRequest: vi.fn(), verifyExternalDSRRequest: vi.fn(), resendDSRNotification: vi.fn(), listDSRNotificationHistory: vi.fn(), listDSRRequests: vi.fn(), getDSRRequest: vi.fn(), listDSRAssignees: vi.fn(), assignDSRRequest: vi.fn(), approveDSRRequest: vi.fn(), rejectDSRRequest: vi.fn(),
  retryDSRExecution: vi.fn(), resolveDSRExecution: vi.fn(), reviewDSRRequest: vi.fn(), listDSRAttachments: vi.fn(), uploadDSRAttachment: vi.fn(), approveDSRAttachment: vi.fn(), discardDSRAttachment: vi.fn(),
}
let permissions = ['dsr:read', 'dsr:manage']
let dsrEnabled = true

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({ api, profile: { id: 'admin-1', email: 'admin@example.test', permissions }, capabilities: { dsr: { enabled: dsrEnabled } } }),
}))

const request: DSRRequest = {
  id: '019c-request-1', request_type: 'correction', status: 'in_review', identity_verified_at: '2026-09-02T01:00:00Z',
  submitted_at: '2026-09-02T01:00:00Z', version: 7,
  executions: [{ owner: 'website_manual', action: 'correct', status: 'manual', attempt_count: 0, result_summary: { reason_codes: ['DSR_WEBSITE_MANUAL_REVIEW_REQUIRED'] } }],
  events: [{ actor_type: 'subject', action: 'submitted', created_at: '2026-09-02T01:00:00Z' }],
}

const retryableRequest: DSRRequest = {
  ...request, id: '019c-request-retry', request_type: 'access_export', status: 'action_required',
  executions: [{ owner: 'engagement', action: 'export', status: 'failed', attempt_count: 2, result_summary: {}, last_error_code: 'DSR_OWNER_ACTION_REQUIRED' }],
}

const resolvableRequest: DSRRequest = {
  ...request, id: '019c-request-resolve', status: 'processing',
  review_requirements: [{ key: 'website-content', execution_owner: 'website_manual' }],
  review_items: [{ key: 'website-content', execution_owner: 'website_manual', coverage_state: 'complete', outcome: 'fulfilled', evidence_ref: 'Synthetic saved source proof', observed_at: '2026-09-02T01:00:00Z', recorded_at: '2026-09-02T01:01:00Z', reviewed_by: 'admin-1', recorded_version: 6 }],
}

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

beforeEach(() => {
  vi.clearAllMocks()
  permissions = ['dsr:read', 'dsr:manage']
  dsrEnabled = true
  api.listDSRNotificationHistory.mockResolvedValue({ notifications: [] })
  api.listDSRAssignees.mockResolvedValue([{id:"admin-1",name:"Current maintainer"},{id:"admin-2",name:"Other maintainer"}])
  api.assignDSRRequest.mockResolvedValue({...request,assigned_to:"admin-2",assignee:{id:"admin-2",name:"Other maintainer"},version:8})
  api.reviewDSRRequest.mockResolvedValue(request)
  api.listDSRAttachments.mockResolvedValue([])
  api.getDSRDeadlineSummary.mockResolvedValue({policy_enabled:false,observed_at:new Date().toISOString(),needs_review:1,due_soon:0,due_tomorrow:0,overdue:0})
  api.listDSRRequests.mockResolvedValue({ requests: [request], page: 1, per_page: 20 })
  api.getDSRRequest.mockResolvedValue(request)
  api.approveDSRRequest.mockResolvedValue({ ...request, status: 'processing', version: 8 })
  api.rejectDSRRequest.mockResolvedValue({ ...request, status: 'rejected', version: 8 })
  api.retryDSRExecution.mockResolvedValue({ ...request, status: 'processing', version: 8 })
  api.resolveDSRExecution.mockResolvedValue({ resolved: true, request_completed: false })
})

describe('DataRequestsPage', () => {
 it('explicitly acknowledges follow-up without saving a private note draft or resolving the case', async () => {
  const pending = { ...request, follow_up_required: true, internal_note: 'Saved note' }
  api.getDSRRequest.mockResolvedValue(pending)
  renderPage(); await openRequest()
  fireEvent.change(screen.getByLabelText('Internal note (not shared with requester)'), { target: { value: 'Unsent draft' } })
  await userEvent.click(screen.getByRole('button', { name: 'Acknowledge handoff or reply' }))
  await waitFor(() => expect(api.reviewDSRRequest).toHaveBeenCalledWith(request.id, { version: 7, acknowledge_follow_up: true, claim: false, internal_note: '', information_requested: '' }))
  expect(screen.getByLabelText('Internal note (not shared with requester)')).toHaveValue('Unsent draft')
  expect(api.resolveDSRExecution).not.toHaveBeenCalled()
  expect(api.approveDSRRequest).not.toHaveBeenCalled()
 })

 it('keeps a failed follow-up acknowledgement available', async () => {
  api.getDSRRequest.mockResolvedValue({ ...request, follow_up_required: true })
  api.reviewDSRRequest.mockRejectedValue(new ApiError(409, 'changed', 'ACC_DSR_CONFLICT'))
  renderPage(); await openRequest()
  await userEvent.click(screen.getByRole('button', { name: 'Acknowledge handoff or reply' }))
  await waitFor(() => expect(api.reviewDSRRequest).toHaveBeenCalledTimes(1))
  expect(screen.getByRole('button', { name: 'Acknowledge handoff or reply' })).toBeInTheDocument()
 })
 it('preserves a name correction draft through an omitted preview and refuses to discard it on another unavailable reload', async () => {
  const correction={...request,status:'processing' as const,account_correction_profile:{first_name:'Old',last_name:'Person',updated_at:'2026-09-01T00:00:00Z'},executions:[{owner:'account',action:'correct',status:'manual' as const,attempt_count:0,result_summary:{}}]}
  const unavailable={...correction,account_correction_profile:undefined}
  api.listDSRRequests.mockResolvedValue({requests:[correction],page:1,per_page:20});api.getDSRRequest.mockResolvedValueOnce(correction).mockResolvedValue(unavailable)
  renderPage();await openRequest()
  fireEvent.change(screen.getByLabelText('Requested first name'),{target:{value:'New'}});fireEvent.change(screen.getByLabelText('Requested last name'),{target:{value:'Person'}});await userEvent.click(screen.getByLabelText('This case explicitly requests this Account name change.'))
  await openRequest();await screen.findByText('Current Account profile is unavailable. Your draft is preserved; load the latest available case before applying a change.')
  expect(screen.getByLabelText('Requested first name')).toHaveValue('New');expect(screen.getByRole('button',{name:'Apply Account name correction'})).toBeDisabled()
  await userEvent.click(screen.getByRole('button',{name:'Discard draft and load latest case'}));await waitFor(()=>expect(api.getDSRRequest).toHaveBeenCalledTimes(3))
  expect(screen.getByLabelText('Requested first name')).toHaveValue('New')
  api.getDSRRequest.mockResolvedValue(correction);await openRequest();await waitFor(()=>expect(screen.getByRole('button',{name:'Apply Account name correction'})).toBeEnabled())
  expect(screen.getByLabelText('Requested first name')).toHaveValue('New');expect(api.correctDSRAccountProfile).not.toHaveBeenCalled()
 })

 it('applies a confirmed current Account name change without resolving manual execution', async () => {
  const correction={...request,status:'processing' as const,account_correction_profile:{first_name:'Old',last_name:'Person',updated_at:'2026-09-01T00:00:00Z'},executions:[{owner:'account',action:'correct',status:'manual' as const,attempt_count:0,result_summary:{}}]}
  api.listDSRRequests.mockResolvedValue({requests:[correction],page:1,per_page:20});api.getDSRRequest.mockResolvedValue(correction);api.correctDSRAccountProfile.mockResolvedValue(correction)
  renderPage();await openRequest()
  fireEvent.change(screen.getByLabelText('Requested first name'),{target:{value:'New'}});fireEvent.change(screen.getByLabelText('Requested last name'),{target:{value:'Person'}})
  await userEvent.click(screen.getByLabelText('This case explicitly requests this Account name change.'))
  await userEvent.click(screen.getByRole('button',{name:'Apply Account name correction'}));await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Apply name change'}))
  expect(api.correctDSRAccountProfile).toHaveBeenCalledWith(request.id,{version:7,expected_first_name:'Old',expected_last_name:'Person',expected_updated_at:'2026-09-01T00:00:00Z',first_name:'New',last_name:'Person',purpose_confirmed:true})
  expect(api.resolveDSRExecution).not.toHaveBeenCalled();expect(api.approveDSRRequest).not.toHaveBeenCalled()
 })

  it.each(['retained','out_of_scope'])('requires a decision reference for external %s results',async(outcome)=>{
    const external={...request,requester:null,executions:[],external_intake:{requester_kind:'self',requester_label:'Synthetic verified self',evidence_ref:'Restricted source',identity_state:'verified',authority_state:'not_required',created_by:'staff-1'}}
    api.listDSRRequests.mockResolvedValue({requests:[external],page:1,per_page:20});api.getDSRRequest.mockResolvedValue(external)
    renderPage();await openRequest();await fillExternalManual(outcome)
    expect(screen.getByRole('button',{name:'Record manual fulfilment'})).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Decision or retention evidence reference'),{target:{value:'reviewed decision source'}})
    expect(screen.getByRole('button',{name:'Record manual fulfilment'})).toBeEnabled()
  })
  it('keeps manual completion blocked when conflict refresh and explicit reload fail',async()=>{
    const external={...request,requester:null,executions:[],external_intake:{requester_kind:'self',requester_label:'Synthetic verified self',evidence_ref:'Restricted source',identity_state:'verified',authority_state:'not_required',created_by:'staff-1'}}
    api.listDSRRequests.mockResolvedValue({requests:[external],page:1,per_page:20});api.getDSRRequest.mockResolvedValueOnce(external).mockRejectedValue(new Error('unavailable'));api.fulfilExternalDSRRequest.mockRejectedValue(new ApiError(409,'changed','ACC_DSR_CONFLICT'))
    renderPage();await openRequest();await fillExternalManual('fulfilled')
    await userEvent.click(screen.getByRole('button',{name:'Record manual fulfilment'}));await userEvent.click(within(await screen.findByRole('alertdialog',{name:'Record completed manual work and delivery?'})).getByRole('button',{name:'Record completion'}))
    await screen.findByRole('alert');expect(screen.getByRole('button',{name:'Record manual fulfilment'})).toBeDisabled()
    await userEvent.click(screen.getByRole('button',{name:'Discard draft and load latest case'}))
    expect(screen.getByLabelText('Action evidence reference')).toHaveValue('action proof')
    expect(screen.getByRole('button',{name:'Record manual fulfilment'})).toBeDisabled()
    expect(api.fulfilExternalDSRRequest).toHaveBeenCalledTimes(1)
  })
  it('keeps external cases with outstanding information out of manual completion',async()=>{
    const external={...request,requester:null,information_requested:'Clarify the exact source',executions:[],external_intake:{requester_kind:'self',requester_label:'Synthetic verified self',evidence_ref:'Restricted source',identity_state:'verified',authority_state:'not_required',created_by:'staff-1'}}
    api.listDSRRequests.mockResolvedValue({requests:[external],page:1,per_page:20});api.getDSRRequest.mockResolvedValue(external)
    renderPage();await openRequest()
    expect(screen.queryByRole('button',{name:'Record manual fulfilment'})).not.toBeInTheDocument()
    expect(screen.getAllByText('Waiting for the requester to supply information.').length).toBeGreaterThan(0)
  })

  it('requires checked scope and actual safe manual delivery before external completion',async()=>{
    const external={...request,requester:null,executions:[],external_intake:{requester_kind:'self',requester_label:'Synthetic verified self',evidence_ref:'Restricted source',identity_state:'verified',authority_state:'not_required',created_by:'staff-1',verification:{identity_evidence_ref:'identity proof',subject_evidence_ref:'subject proof',verified_by:'staff-1',verified_at:request.identity_verified_at}}}
    api.listDSRRequests.mockResolvedValue({requests:[external],page:1,per_page:20});api.getDSRRequest.mockResolvedValue(external);api.fulfilExternalDSRRequest.mockResolvedValue(external)
    renderPage();await openRequest()
    const trigger=screen.getByRole('button',{name:'Record manual fulfilment'})
    expect(trigger).toBeDisabled()
    await userEvent.selectOptions(screen.getByLabelText('Manual review result'),'fulfilled')
    fireEvent.change(screen.getByLabelText('Checked external scope'),{target:{value:'exact synthetic source'}})
    fireEvent.change(screen.getByLabelText('Action evidence reference'),{target:{value:'action proof'}})
    fireEvent.change(screen.getByLabelText('Delivered public reply'),{target:{value:'Requested correction was applied.'}})
    fireEvent.change(screen.getByLabelText('Safe delivery receipt reference'),{target:{value:'verified correspondence receipt'}})
    expect(trigger).toBeDisabled()
    await userEvent.click(screen.getByLabelText('I fully checked the declared scope.'))
    await userEvent.click(screen.getByLabelText('I already completed safe delivery to the verified requester or authorized proxy.'))
    await userEvent.click(trigger)
    expect(api.fulfilExternalDSRRequest).not.toHaveBeenCalled()
    await userEvent.click(within(await screen.findByRole('alertdialog',{name:'Record completed manual work and delivery?'})).getByRole('button',{name:'Record completion'}))
    expect(api.fulfilExternalDSRRequest).toHaveBeenCalledWith(request.id,{version:7,coverage_state:'complete',outcome:'fulfilled',review_scope:'exact synthetic source',action_evidence_ref:'action proof',public_response:'Requested correction was applied.',delivery_evidence_ref:'verified correspondence receipt',safe_delivery_confirmed:true})
    expect(api.approveDSRRequest).not.toHaveBeenCalled()
  })

  it('blocks verification after conflict when refresh fails until a successful explicit reload',async()=>{
    const external={...request,requester:null,identity_verified_at:undefined,executions:[],external_intake:{requester_kind:'self',requester_label:'Synthetic external self',evidence_ref:'Restricted source',identity_state:'pending',authority_state:'not_required',created_by:'staff-1'}}
    api.listDSRRequests.mockResolvedValue({requests:[external],page:1,per_page:20});api.getDSRRequest.mockResolvedValueOnce(external).mockRejectedValue(new Error('unavailable'))
    api.verifyExternalDSRRequest.mockRejectedValue(new ApiError(409,'changed','ACC_DSR_CONFLICT'))
    renderPage();await openRequest()
    fireEvent.change(screen.getByLabelText('Identity evidence reference'),{target:{value:'identity proof'}});fireEvent.change(screen.getByLabelText('Data subject evidence reference'),{target:{value:'subject proof'}})
    await userEvent.click(screen.getByRole('button',{name:'Record identity verification'}));await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Record verification'}))
    await screen.findByRole('alert')
    expect(screen.getByRole('button',{name:'Record identity verification'})).toBeDisabled()
    await userEvent.click(screen.getByRole('button',{name:'Discard draft and load latest case'}))
    expect(screen.getByLabelText('Identity evidence reference')).toHaveValue('identity proof')
    expect(screen.getByRole('button',{name:'Record identity verification'})).toBeDisabled()
    api.getDSRRequest.mockResolvedValue(external)
    await userEvent.click(screen.getByRole('button',{name:'Discard draft and load latest case'}))
    await waitFor(()=>expect(screen.getByLabelText('Identity evidence reference')).toHaveValue(''))
    expect(api.verifyExternalDSRRequest).toHaveBeenCalledTimes(1)
  })

  it('preserves external verification evidence after a version conflict',async()=>{
    const external={...request,requester:null,identity_verified_at:undefined,executions:[],external_intake:{requester_kind:'self',requester_label:'Synthetic external self',evidence_ref:'Restricted source',identity_state:'pending',authority_state:'not_required',created_by:'staff-1'}}
    api.listDSRRequests.mockResolvedValue({requests:[external],page:1,per_page:20});api.getDSRRequest.mockResolvedValueOnce(external).mockResolvedValue({...external,version:8})
    api.verifyExternalDSRRequest.mockRejectedValue(new ApiError(409,'changed','ACC_DSR_CONFLICT'))
    renderPage();await openRequest()
    fireEvent.change(screen.getByLabelText('Identity evidence reference'),{target:{value:'private identity proof'}})
    fireEvent.change(screen.getByLabelText('Data subject evidence reference'),{target:{value:'private subject proof'}})
    expect(screen.queryByLabelText('Proxy mandate evidence reference')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button',{name:'Record identity verification'}))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Record verification'}))
    expect(await screen.findByRole('alert')).toHaveTextContent('This request changed.')
    expect(screen.getByLabelText('Identity evidence reference')).toHaveValue('private identity proof')
    expect(screen.getByLabelText('Data subject evidence reference')).toHaveValue('private subject proof')
    expect(screen.getByRole('button',{name:'Record identity verification'})).toBeDisabled()
    expect(api.verifyExternalDSRRequest).toHaveBeenCalledTimes(1)
  })
  it('keeps external verification read-only without manage permission',async()=>{
    permissions=['dsr:read']
    const external={...request,requester:null,identity_verified_at:undefined,executions:[],external_intake:{requester_kind:'self',requester_label:'Synthetic external self',evidence_ref:'Restricted source',identity_state:'pending',authority_state:'not_required',created_by:'staff-1'}}
    api.listDSRRequests.mockResolvedValue({requests:[external],page:1,per_page:20});api.getDSRRequest.mockResolvedValue(external)
    renderPage();await openRequest()
    expect(screen.queryByRole('button',{name:'Record identity verification'})).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Identity evidence reference')).not.toBeInTheDocument()
    expect(screen.getByText('Identity verification pending')).toBeInTheDocument()
  })

  it('records separate external identity, subject and proxy proof only after confirmation',async()=>{
    const external={...request,requester:null,identity_verified_at:undefined,executions:[],external_intake:{requester_kind:'proxy',requester_label:'Synthetic external proxy',evidence_ref:'Restricted source',identity_state:'pending',authority_state:'pending',created_by:'staff-1'}}
    api.listDSRRequests.mockResolvedValue({requests:[external],page:1,per_page:20});api.getDSRRequest.mockResolvedValue(external)
    api.verifyExternalDSRRequest.mockResolvedValue(external)
    renderPage();await openRequest()
    const trigger=screen.getByRole('button',{name:'Record identity verification'})
    expect(trigger).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Identity evidence reference'),'identity proof')
    await userEvent.type(screen.getByLabelText('Data subject evidence reference'),'subject proof')
    expect(trigger).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Proxy mandate evidence reference'),'mandate proof')
    await userEvent.click(trigger)
    expect(api.verifyExternalDSRRequest).not.toHaveBeenCalled()
    const dialog=await screen.findByRole('alertdialog',{name:'Record external identity verification?'})
    await userEvent.click(within(dialog).getByRole('button',{name:'Record verification'}))
    expect(api.verifyExternalDSRRequest).toHaveBeenCalledWith(request.id,{version:7,identity_evidence_ref:'identity proof',subject_evidence_ref:'subject proof',authority_evidence_ref:'mandate proof'})
    expect(api.approveDSRRequest).not.toHaveBeenCalled()
  })

  it('shows unbound external requester and manual contact without false verification or approval',async()=>{
    const external={...request,requester:null,identity_verified_at:undefined,executions:[],external_intake:{requester_kind:'proxy',requester_label:'Synthetic external proxy',evidence_ref:'Shared mailbox reference 123',identity_state:'pending',authority_state:'pending',created_by:'staff-1'}}
    api.listDSRRequests.mockResolvedValue({requests:[external],page:1,per_page:20})
    api.getDSRRequest.mockResolvedValue(external)
    renderPage();await openRequest()
    expect(screen.getAllByText('Synthetic external proxy').length).toBeGreaterThan(0)
    expect(screen.getByText('Shared mailbox reference 123')).toBeInTheDocument()
    expect(screen.getByText('Identity verification pending')).toBeInTheDocument()
    expect(screen.getByText('Proxy authority verification pending')).toBeInTheDocument()
    expect(screen.getByText('Contact and deliver replies manually through the restricted source reference. This case does not send automatic mail.')).toBeInTheDocument()
    expect(screen.queryByText('Invalid Date')).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Approve'})).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Reject'})).toBeInTheDocument()
  })
  it('builds a saved-outcome draft while preserving operator edits',async()=>{
    api.getDSRRequest.mockResolvedValue(resolvableRequest)
    renderPage();await openRequest();await userEvent.click(screen.getByRole('button',{name:'Resolve'}))
    const dialog=await screen.findByRole('dialog',{name:'Resolve owner execution'})
    await userEvent.click(within(dialog).getByRole('button',{name:'Draft from saved review results'}))
    const response=within(dialog).getByLabelText('Result for requester')
    expect((response as HTMLTextAreaElement).value).toContain('Requested action fulfilled')
    await userEvent.clear(response);await userEvent.type(response,'My reviewed response')
    expect(within(dialog).getByRole('button',{name:'Draft from saved review results'})).toBeDisabled()
    expect(response).toHaveValue('My reviewed response')
  })
  it('provides an exact-subject account link only with account read permission',async()=>{
    permissions=['dsr:read','users:read']
    api.getDSRRequest.mockResolvedValue({...request,requester:{id:'subject/uuid',name:'Same Name',email:'subject@example.test'}})
    renderPage();await openRequest()
    const link=screen.getByRole('link',{name:'View the exact account'})
    expect(link).toHaveAttribute('href','/users/subject%2Fuuid')
    expect(link).toHaveAttribute('target','_blank')
    expect(link).toHaveAttribute('rel','noopener noreferrer')
  })
  it('does not infer an account link from email or without permission',async()=>{
    api.getDSRRequest.mockResolvedValue({...request,requester:{id:'subject/uuid',name:'Same Name',email:'subject@example.test'}})
    renderPage();await openRequest()
    expect(screen.queryByRole('link',{name:'View the exact account'})).not.toBeInTheDocument()
  })
  it('filters notification follow-up and confirms a version-bound resend without retrying data', async () => {
    const failed = {...request, status: 'completed' as const, notifications: [{event:'completed',state:'queued' as const,delivery_state:'failed' as const,can_resend:true}]}
    api.getDSRRequest.mockResolvedValue(failed)
    api.resendDSRNotification.mockResolvedValue({...failed,version:8})
    renderPage()
    await userEvent.click(await screen.findByLabelText('Work queue'))
    await userEvent.click(await screen.findByRole('option',{name:'Notification follow-up'}))
    await waitFor(()=>expect(api.listDSRRequests).toHaveBeenLastCalledWith(expect.objectContaining({workState:'notification'})))
    await openRequest()
    await userEvent.click(screen.getByRole('button',{name:'Resend notice'}))
    const dialog=await screen.findByRole('dialog',{name:'Resend notice'})
    expect(within(dialog).getByText(/duplicate email/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button',{name:'Resend notice'}))
    await waitFor(()=>expect(api.resendDSRNotification).toHaveBeenCalledWith(failed.id,'completed',7))
    expect(api.retryDSRExecution).not.toHaveBeenCalled()
  })
  it.each([false,true])('does not expose resend without capability and permission (%s)',async readOnly=>{
    if(readOnly) permissions=['dsr:read']
    api.getDSRRequest.mockResolvedValue({...request,notifications:[{event:'received',state:'queued',delivery_state:'failed',can_resend:readOnly}]})
    renderPage();await openRequest()
    expect(screen.queryByRole('button',{name:'Resend notice'})).not.toBeInTheDocument()
  })
  it('blocks a conflicted resend instead of silently adopting the newer version',async()=>{
    const failed={...request,notifications:[{event:'received',state:'queued' as const,delivery_state:'failed' as const,can_resend:true}]}
    api.getDSRRequest.mockResolvedValueOnce(failed).mockResolvedValue({...failed,version:8})
    api.resendDSRNotification.mockRejectedValue(new ApiError(409,'ACC_DSR_CONFLICT','Conflict'))
    renderPage();await openRequest();await userEvent.click(screen.getByRole('button',{name:'Resend notice'}))
    const dialog=await screen.findByRole('dialog',{name:'Resend notice'})
    await userEvent.click(within(dialog).getByRole('button',{name:'Resend notice'}))
    await waitFor(()=>expect(within(dialog).getByRole('button',{name:'Resend notice'})).toBeDisabled())
    expect(api.resendDSRNotification).toHaveBeenCalledTimes(1)
  })

  it('hides DSR when capability is false even with permission', () => {
    dsrEnabled = false
    renderPage()
    expect(screen.queryByRole('heading', { name: 'Data requests' })).not.toBeInTheDocument()
    expect(api.listDSRRequests).not.toHaveBeenCalled()
  })

  it('allows dsr read users to filter and inspect but not mutate', async () => {
    permissions = ['dsr:read']
    renderPage()
    await userEvent.click(await screen.findByLabelText('Request status'))
    await userEvent.click(await screen.findByRole('option', { name: 'In review' }))
    await waitFor(() => expect(api.listDSRRequests).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'in_review' })))
    await userEvent.click(screen.getByRole('button', { name: /019c-request-1/ }))
    expect(await screen.findByRole('heading', { name: 'Request details' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('uses shared selectors for filters and request decisions', async () => {
    renderPage()
    const statusFilter = await screen.findByLabelText('Request status')
    expect(statusFilter).toHaveClass('hhc-select__trigger')
    expect(screen.getByLabelText('Request type')).toHaveClass('hhc-select__trigger')

    await openRequest()
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }))
    const dialog = await screen.findByRole('dialog', { name: 'Reject request' })
    expect(within(dialog).getByLabelText('Reason')).toHaveClass('hhc-select__trigger')
  })

  it.each([
    [{ ...request, request_type: 'correction' as const, status: 'submitted' as const }, true, true],
    [request, true, true],
    [{ ...request, request_type: 'erasure' as const }, true, true],
    [{ ...request, request_type: 'erasure' as const, status: 'submitted' as const }, false, true],
    [{ ...request, request_type: 'access_export' as const, status: 'submitted' as const }, false, true],
    [{ ...request, status: 'processing' as const }, false, false],
  ])('derives approve and reject controls from request type and state', async (fixture, approve, reject) => {
    api.getDSRRequest.mockResolvedValue(fixture)
    renderPage()
    await openRequest()
    expect(screen.queryByRole('button', { name: 'Approve' }) !== null).toBe(approve)
    expect(screen.queryByRole('button', { name: 'Reject' }) !== null).toBe(reject)
  })

  it.each([
    [retryableRequest, true],
    [{ ...retryableRequest, status: 'processing' as const }, false],
    [{ ...retryableRequest, executions: [{ ...retryableRequest.executions![0], status: 'running' as const }] }, false],
  ])('shows retry only for a failed execution on an action-required request', async (fixture, visible) => {
    api.getDSRRequest.mockResolvedValue(fixture)
    renderPage()
    await openRequest()
    expect(screen.queryByRole('button', { name: 'Retry' }) !== null).toBe(visible)
  })

  it.each([
    [resolvableRequest, true],
    [{ ...resolvableRequest, status: 'action_required' as const }, false],
    [{ ...resolvableRequest, executions: [{ ...resolvableRequest.executions![0], status: 'running' as const }] }, false],
  ])('shows resolve only for a manual execution on a processing request', async (fixture, visible) => {
    api.getDSRRequest.mockResolvedValue(fixture)
    renderPage()
    await openRequest()
    expect(screen.queryByRole('button', { name: 'Resolve' }) !== null).toBe(visible)
  })

  it('targets one owner with its action and expected attempt', async () => {
    api.getDSRRequest.mockResolvedValueOnce(retryableRequest)
    renderPage()
    await openRequest()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(api.retryDSRExecution).toHaveBeenCalledWith('019c-request-retry', 'engagement', 7)

    api.getDSRRequest.mockResolvedValueOnce(resolvableRequest)
    await userEvent.click(screen.getByRole('button', { name: /019c-request-1/ }))
    await screen.findByRole('button', { name: 'Resolve' })
    await userEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    const dialog = await screen.findByRole('dialog', { name: 'Resolve owner execution' })
    await userEvent.click(within(dialog).getByLabelText('Outcome'))
    await userEvent.click(await screen.findByRole('option', { name: 'Not applicable' }))
    await userEvent.click(within(dialog).getByLabelText('Reason'))
    await userEvent.click(await screen.findByRole('option', { name: 'Out of scope' }))
    await userEvent.type(within(dialog).getByLabelText('Records and scope checked'), 'Checked linked records')
    expect(within(dialog).getByRole('button', { name: 'Resolve owner execution' })).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText('Result for requester'), 'This record belongs to a different account.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Resolve owner execution' }))

    expect(api.resolveDSRExecution).toHaveBeenCalledWith('019c-request-resolve', 'website_manual', {
      reviewScope: 'Checked linked records', publicResponse: 'This record belongs to a different account.', supplement: '', version: 7, action: 'correct', expectedAttempt: 0, status: 'not_applicable', reasonCodes: ['DSR_REQUEST_OUT_OF_SCOPE'],
    })
  })

  it('records a completed website export review with its exact reason code', async () => {
    const exportRequest: DSRRequest = {
      ...resolvableRequest,
      request_type: 'access_export',
      executions: [{ ...resolvableRequest.executions![0], action: 'export' }],
    }
    api.listDSRRequests.mockResolvedValue({ requests: [exportRequest], page: 1, per_page: 20 })
    api.getDSRRequest.mockResolvedValue(exportRequest)
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /019c-request-resolve/ }))
    await screen.findByRole('heading', { name: 'Request details' })
    await userEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    const dialog = await screen.findByRole('dialog', { name: 'Resolve owner execution' })
    expect(within(dialog).getByRole('button', { name: 'Resolve owner execution' })).toBeDisabled()
    await userEvent.click(within(dialog).getByLabelText('Outcome'))
    await userEvent.click(await screen.findByRole('option', { name: 'Checked; no additional records' }))
    expect(within(dialog).getByLabelText('Reason')).toHaveTextContent('Website data review completed')
    await userEvent.type(within(dialog).getByLabelText('Records and scope checked'), 'Checked linked records')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Resolve owner execution' }))

    expect(api.resolveDSRExecution).toHaveBeenCalledWith('019c-request-resolve', 'website_manual', {
      reviewScope: 'Checked linked records', publicResponse: '', supplement: '', version: 7, action: 'export', expectedAttempt: 0, status: 'succeeded', reasonCodes: ['DSR_WEBSITE_MANUAL_CHECK_COMPLETED'],
    })
  })

  it('sends optimistic version and structured reason code', async () => {
    renderPage()
    await openRequest()
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }))
    const dialog = await screen.findByRole('dialog', { name: 'Reject request' })
    await userEvent.click(within(dialog).getByLabelText('Reason'))
    await userEvent.click(await screen.findByRole('option', { name: 'Invalid request' }))
    expect(within(dialog).getByRole('button', { name: 'Reject request' })).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText('Result for requester'), 'The requested record needs a reliable source. Contact support to clarify the exact record.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reject request' }))
    expect(api.rejectDSRRequest).toHaveBeenCalledWith('019c-request-1', 7, 'DSR_REQUEST_INVALID', 'The requested record needs a reliable source. Contact support to clarify the exact record.')
  })

  it('requires destructive confirmation before erasure approval', async () => {
    api.getDSRRequest.mockResolvedValue({ ...request, request_type: 'erasure' })
    renderPage()
    await openRequest()
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(api.approveDSRRequest).not.toHaveBeenCalled()
    const dialog = await screen.findByRole('alertdialog', { name: 'Approve erasure request?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve erasure' }))
    expect(api.approveDSRRequest).toHaveBeenCalledWith('019c-request-1', 7)
  })

  it('does not let read-only maintainers edit case notes', async () => {
    permissions = ['dsr:read']
    renderPage()
    await openRequest()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByText(/notes/i)).not.toBeInTheDocument()
  })

  it('reloads persisted mock state after an action', async () => {
    const mock = new MockAdminApi()
    api.listDSRRequests.mockImplementation((params) => mock.listDSRRequests(params))
    api.getDSRRequest.mockImplementation((id) => mock.getDSRRequest(id))
    api.approveDSRRequest.mockImplementation((id, version) => mock.approveDSRRequest(id, version))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /019c0000-0000-7000-8000-000000000001/ }))
    await screen.findByRole('heading', { name: 'Request details' })

    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Approve this request?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve request' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resolve' })).toBeInTheDocument()
  })

  it('reloads the request after an optimistic conflict', async () => {
    api.approveDSRRequest.mockRejectedValue(new ApiError(409, 'changed', 'ACC_DSR_CONFLICT'))
    renderPage()
    await openRequest()
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Approve this request?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve request' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This request changed. The latest details were loaded.')
    expect(api.getDSRRequest).toHaveBeenCalledTimes(2)
    expect(api.listDSRRequests).toHaveBeenCalledTimes(2)
  })

  it('returns to the prior page when an inferred next page is empty', async () => {
    api.listDSRRequests
      .mockResolvedValueOnce({ requests: [], page: 2, per_page: 20 })
      .mockResolvedValueOnce({ requests: [request], page: 1, per_page: 20 })
    renderPage('/data-requests?page=2')

    expect(await screen.findByRole('button', { name: /019c-request-1/ })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/data-requests')
  })

  it('labels queue cells for the mobile card fallback', async () => {
    renderPage()
    const row = (await screen.findByRole('button', { name: /019c-request-1/ })).closest('tr')!
    expect(within(row).getAllByRole('cell').map((cell) => cell.getAttribute('data-label'))).toEqual([
      'Request type', 'Status', 'Submitted',
    ])
  })
})

let setTestLocale: ReturnType<typeof useLocale>['setLocale']
function LocaleProbe() { setTestLocale = useLocale().setLocale; return null }

function renderPage(entry = '/data-requests') {
  const router = createMemoryRouter([{path:'/data-requests', element:<LocaleProvider><ToastProvider dismissLabel="Close"><DataRequestsPage /><LocationProbe /><LocaleProbe /></ToastProvider></LocaleProvider>}], {initialEntries:[entry]})
  return render(<RouterProvider router={router} />)
}

function LocationProbe() { const location = useLocation(); return <span data-testid="location">{location.pathname}{location.search}</span> }

async function openRequest() {
  await userEvent.click(await screen.findByRole('button', { name: /019c-request-1/ }))
  await screen.findByRole('heading', { name: 'Request details' })
}

it('shows the requester and the next human action', async () => {
 const identified = { ...resolvableRequest, requester: { id: 'subject', name: 'Example Member', email: 'member@example.test' } }
 api.listDSRRequests.mockResolvedValue({ requests: [identified], page: 1, per_page: 20 })
 api.getDSRRequest.mockResolvedValue(identified)
 renderPage()
 expect(await screen.findByText('member@example.test')).toBeInTheDocument()
 await userEvent.click(screen.getByRole('button', { name: /019c-request-resolve/ }))
 expect(await screen.findByRole('heading', { name: 'Request details' })).toBeInTheDocument()
 expect(screen.getAllByText('Complete the manual checks below.')).toHaveLength(2)
})

it('filters manual and information work on the server and resets pagination', async () => {
  renderPage('/data-requests?page=2')
  await userEvent.click(await screen.findByLabelText('Work queue'))
  await userEvent.click(screen.getByRole('option', { name: 'Waiting for information' }))
  await waitFor(() => expect(api.listDSRRequests).toHaveBeenLastCalledWith(expect.objectContaining({ workState: 'information', page: 1 })))
  expect(screen.getByTestId('location')).toHaveTextContent('work_state=information')
  await userEvent.click(screen.getByLabelText('Work queue'))
  await userEvent.click(screen.getByRole('option', { name: 'Manual review' }))
  await waitFor(() => expect(api.listDSRRequests).toHaveBeenLastCalledWith(expect.objectContaining({ workState: 'manual' })))
})

it('shows queue next step, waiting time and assignee fallback', async () => {
  api.listDSRRequests.mockResolvedValue({ requests: [{ ...resolvableRequest, assigned_to: 'maintainer-42' }], page: 1, per_page: 20 })
  renderPage()
  const row = (await screen.findByRole('button', { name: /019c-request-resolve/ })).closest('tr')!
  expect(within(row).getByText('Complete the manual checks below.')).toBeInTheDocument()
  expect(within(row).getByText('Assignee: Account no longer available')).toBeInTheDocument()
  expect(within(row).getByText(/Waiting:/)).toBeInTheDocument()
})

it('shows required reader datasets and distinguishes unconfirmed coverage', async () => {
  api.getDSRRequest.mockResolvedValue({ ...request, status: 'action_required', executions: [{ owner: 'website_watermark', action: 'erase', status: 'failed', attempt_count: 1, last_error_code: 'DSR_READER_COVERAGE_REQUIRED', result_summary: { required_datasets: ['bulletin_reader_note', 'bulletin_reader_progress'], covered_datasets: ['bulletin_reader_note'] } }] })
  renderPage()
  await openRequest()
  expect(screen.getByText('Private notes: Confirmed')).toBeInTheDocument()
  expect(screen.getByText('Reading progress: Not confirmed')).toBeInTheDocument()
  expect(screen.getByText('Reader dataset coverage needs verification')).toBeInTheDocument()
})

it('shows checked scope, public reply and exceptions while keeping raw codes in diagnostics', async () => {
  api.getDSRRequest.mockResolvedValue({ ...request, status: 'completed', executions: [{ owner: 'website_manual', action: 'erase', status: 'not_applicable', attempt_count: 1, result_summary: { review_scope: 'Archived website records', public_response: 'Legal retention applies to the listed records.', reason_codes: ['DSR_REQUEST_OUT_OF_SCOPE'] } }], events: [{ actor_type: 'administrator', action: 'execution_resolved', reason_code: 'DSR_WEBSITE_ERASURE_APPLIED', created_at: request.submitted_at }] })
  renderPage()
  await openRequest()
  expect(screen.getByText('Archived website records')).toBeInTheDocument()
  expect(screen.getByText('Legal retention applies to the listed records.')).toBeInTheDocument()
  expect(screen.getByText(/Exclusions or retention exceptions/)).toBeInTheDocument()
  expect(screen.getByText('Erase records')).toBeInTheDocument()
  expect(screen.getByText('Manual review recorded')).toBeInTheDocument()
  const diagnostics = screen.getByText('Technical diagnostics').closest('details')!
  expect(diagnostics).not.toHaveAttribute('open')
  expect(diagnostics.textContent).toContain('DSR_WEBSITE_ERASURE_APPLIED')
})

it('labels notification acceptance without claiming delivery and explains retries', async () => {
  api.getDSRRequest.mockResolvedValue({ ...request, notifications: [{ event: 'completed', state: 'queued' }, { event: 'submitted', state: 'retrying', retry_at: '2026-10-01T02:00:00Z' }] })
  renderPage()
  await openRequest()
  expect(screen.getByText('Accepted by delivery service; delivery is not confirmed.')).toBeInTheDocument()
  expect(screen.getByText(/Automatic retry:/)).toBeInTheDocument()
  expect(screen.queryByText('Delivered')).not.toBeInTheDocument()
})

it('polls only while visible and preserves the maintainer draft across version changes', async () => {
  vi.useFakeTimers()
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  api.getDSRRequest.mockResolvedValueOnce(request).mockResolvedValue({ ...request, version: 8, internal_note: 'Server note', information_requested: 'Please provide the record ID.' })
  const view = renderPage()
  await act(async () => {})
  fireEvent.click(screen.getByRole('button', { name: /019c-request-1/ }))
  await act(async () => {})
  fireEvent.change(screen.getByLabelText('Internal note (not shared with requester)'), { target: { value: 'Unsent review notes' } })
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000) })
  expect(api.getDSRRequest).toHaveBeenCalledTimes(2)
  expect(screen.getByLabelText('Internal note (not shared with requester)')).toHaveValue('Unsent review notes')
  expect(screen.getByLabelText('Information needed from requester')).toHaveValue('Please provide the record ID.')
  expect(screen.getByText(/This case changed while you were editing/)).toBeInTheDocument()
  api.reviewDSRRequest.mockRejectedValue(new ApiError(409, 'changed', 'ACC_DSR_CONFLICT'))
  fireEvent.click(screen.getByRole('button', { name: 'Save notes and information request' }))
  await act(async () => {})
  expect(api.reviewDSRRequest).toHaveBeenCalledWith(request.id, { version: 7, internal_note: 'Unsent review notes', information_requested: 'Please provide the record ID.', claim: false })
  expect(screen.getByLabelText('Internal note (not shared with requester)')).toHaveValue('Unsent review notes')
  visibility.mockReturnValue('hidden')
  fireEvent(document, new Event('visibilitychange'))
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
  expect(api.getDSRRequest).toHaveBeenCalledTimes(3)
  view.unmount()
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
  expect(api.getDSRRequest).toHaveBeenCalledTimes(3)
})

it('requests missing information from the resolution dialog without marking the execution complete', async () => {
  api.getDSRRequest.mockResolvedValue(resolvableRequest)
  api.reviewDSRRequest.mockResolvedValue({ ...resolvableRequest, version: 8, information_requested: 'Which record should change?' })
  renderPage()
  await openRequest()
  await userEvent.click(screen.getByRole('button', { name: 'Resolve' }))
  const dialog = screen.getByRole('dialog', { name: 'Resolve owner execution' })
  await userEvent.click(within(dialog).getByLabelText('Outcome'))
  await userEvent.click(screen.getByRole('option', { name: 'Need information from requester' }))
  await userEvent.type(within(dialog).getByLabelText('Information needed from requester'), 'Which record should change?')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Request information' }))
  expect(api.reviewDSRRequest).toHaveBeenCalledWith('019c-request-resolve', { version: 7, internal_note: '', information_requested: 'Which record should change?', claim: false })
  expect(api.resolveDSRExecution).not.toHaveBeenCalled()
})


it('does not request information from a deactivated erasure account', async () => {
  api.getDSRRequest.mockResolvedValue({ ...resolvableRequest, request_type: 'erasure', executions: [{ ...resolvableRequest.executions![0], action: 'erase' }] })
  renderPage()
  await openRequest()
  expect(screen.queryByLabelText('Information needed from requester')).not.toBeInTheDocument()
  expect(screen.getByText(/The account is deactivated/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Resolve' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByLabelText('Outcome'))
  expect(screen.queryByRole('option', { name: 'Need information from requester' })).not.toBeInTheDocument()
})

it('shows frozen restriction purposes and flags legacy scope for review', async () => {
 api.getDSRRequest.mockResolvedValue({...request,request_type:'restrict_processing',plan_version:1,scope_targets:['subscriptions']})
 renderPage()
 await userEvent.click(await screen.findByRole('button',{name:/019c-request-1/}))
 expect(await screen.findByText('Newsletter subscriptions only; Web Push remains active')).toBeInTheDocument()
})
it('assigns explicitly and preserves a case deep link',async()=>{
 renderPage()
 await userEvent.click(await screen.findByRole('button',{name:/019c-request-1/}))
 expect(screen.getByTestId('location')).toHaveTextContent('case=019c-request-1')
 const select=await screen.findByLabelText('Assign or transfer to')
 await userEvent.selectOptions(select,'admin-2')
 await userEvent.click(screen.getByRole('button',{name:'Update assignment'}))
 expect(api.assignDSRRequest).toHaveBeenCalledWith(request.id,request.version,'admin-2')
 expect(api.reviewDSRRequest).not.toHaveBeenCalled()
})

 it('opens a deep link directly and defaults to open cases', async () => {
  renderPage('/data-requests?case=019c-request-1')
  expect(await screen.findByRole('heading', { name: 'Request details' })).toBeInTheDocument()
  expect(api.getDSRRequest).toHaveBeenCalledWith('019c-request-1', expect.any(AbortSignal))
  expect(api.listDSRRequests).toHaveBeenCalledWith(expect.objectContaining({ workState: 'active' }))
 })

 it('filters my cases and searches only on submit', async () => {
  renderPage()
  await screen.findByRole('button', { name: /019c-request-1/ })
  await userEvent.click(screen.getByLabelText('Assignee'))
  await userEvent.click(screen.getByRole('option', { name: 'My cases' }))
  await waitFor(() => expect(api.listDSRRequests).toHaveBeenLastCalledWith(expect.objectContaining({ assignee: 'me' })))
  const count = api.listDSRRequests.mock.calls.length
  await userEvent.type(screen.getByLabelText('Name, email or case reference'), 'member@example.test')
  expect(api.listDSRRequests).toHaveBeenCalledTimes(count)
  await userEvent.click(screen.getByRole('button', { name: 'Search' }))
  await waitFor(() => expect(api.listDSRRequests).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'member@example.test', assignee: 'me' })))
 })

 it('batch assignment uses each selected case version and never saves notes', async () => {
  api.listDSRRequests.mockResolvedValue({ requests: [request, {...resolvableRequest,version:12}], page:1, per_page:20 })
  renderPage()
  await userEvent.click(await screen.findByRole('checkbox', {name: 'Select case 019c-request-1'}))
  await userEvent.click(screen.getByRole('checkbox', {name: 'Select case 019c-request-resolve'}))
  await userEvent.selectOptions(screen.getByLabelText('Assign or transfer to'), 'admin-2')
  await userEvent.click(screen.getByRole('button', {name: 'Update selected assignments (2)'}))
  await waitFor(() => expect(api.assignDSRRequest).toHaveBeenCalledTimes(2))
  expect(api.assignDSRRequest).toHaveBeenCalledWith(request.id,7,'admin-2')
  expect(api.assignDSRRequest).toHaveBeenCalledWith(resolvableRequest.id,12,'admin-2')
  expect(api.reviewDSRRequest).not.toHaveBeenCalled()
 })

 it('drops selected cases that leave the page during polling while keeping captured versions', async () => {
  api.listDSRRequests.mockResolvedValue({requests:[request,resolvableRequest],page:1,per_page:20})
  renderPage()
  await userEvent.click(await screen.findByRole('checkbox',{name:'Select case 019c-request-1'}))
  await userEvent.click(screen.getByRole('checkbox',{name:'Select case 019c-request-resolve'}))
  api.listDSRRequests.mockResolvedValue({requests:[{...resolvableRequest,version:99}],page:1,per_page:20})
  fireEvent(document,new Event('visibilitychange'))
  await waitFor(()=>expect(screen.queryByRole('checkbox',{name:'Select case 019c-request-1'})).not.toBeInTheDocument())
  await userEvent.selectOptions(screen.getByLabelText('Assign or transfer to'),'admin-2')
  await userEvent.click(screen.getByRole('button',{name:'Update selected assignments (1)'}))
  await waitFor(()=>expect(api.assignDSRRequest).toHaveBeenCalledTimes(1))
  expect(api.assignDSRRequest).toHaveBeenCalledWith(resolvableRequest.id,7,'admin-2')
 })

it('does not infer a deadline or decision from a legacy processing case',async()=>{
 api.getDSRRequest.mockResolvedValue({...request,status:'processing',started_at:request.submitted_at})
 renderPage()
 await userEvent.click(await screen.findByRole('button',{name:/019c-request-1/}))
 expect(await screen.findByText('Decision deadline needs verification')).toBeInTheDocument()
 expect(screen.getByText('Receipt time needs verification')).toBeInTheDocument()
})

it('shows an unverified non-applicable result without inventing a retention exception', async () => {
 api.getDSRRequest.mockResolvedValue({ ...request, status: 'completed', executions: [{ owner: 'notification', action: 'restrict_processing', status: 'not_applicable', attempt_count: 1, result_summary: { reason_codes: ['legacy_retained_unknown_reason'] } }] })
 renderPage()
 await openRequest()
 expect(await screen.findByText('Some coverage results need verification. Check the scope and evidence before treating this case as complete.')).toBeInTheDocument()
 expect(screen.queryByText(/Exclusions or retention exceptions are recorded/)).not.toBeInTheDocument()
})

it.each(['succeeded', 'not_applicable'] as const)('keeps unknown coverage visible for %s despite a recognized result', async status => {
 api.getDSRRequest.mockResolvedValue({ ...request, status: 'completed', executions: [{ owner: 'notification', action: 'restrict_processing', status, attempt_count: 1, result_summary: { reason_codes: ['ordinary_receipt_retention', 'legacy_retained_unknown_reason'] } }] })
 renderPage()
 await openRequest()
 expect(await screen.findByText('Some coverage results need verification. Check the scope and evidence before treating this case as complete.')).toBeInTheDocument()
 expect(screen.getByText(/Exclusions or retention exceptions are recorded/)).toBeInTheDocument()
})

it('preserves a refusal draft after a version conflict and requires explicit reload', async () => {
 api.rejectDSRRequest.mockImplementationOnce(async () => {
  api.getDSRRequest.mockResolvedValue({ ...request, version: 8 })
  throw new ApiError(409, 'changed', 'ACC_DSR_CONFLICT')
 })
 renderPage()
 await openRequest()
 await userEvent.click(screen.getByRole('button', { name: 'Reject' }))
 const dialog = await screen.findByRole('dialog', { name: 'Reject request' })
 await userEvent.click(within(dialog).getByLabelText('Reason'))
 await userEvent.click(await screen.findByRole('option', { name: 'Invalid request' }))
 await userEvent.type(within(dialog).getByLabelText('Result for requester'), 'Original public draft')
 await userEvent.click(within(dialog).getByRole('button', { name: 'Reject request' }))
 const reload = await within(dialog).findByRole('button', { name: 'Discard draft and load latest case' })
 expect(within(dialog).getByLabelText('Result for requester')).toHaveValue('Original public draft')
 expect(within(dialog).getByRole('button', { name: 'Reject request' })).toBeDisabled()
 expect(api.rejectDSRRequest).toHaveBeenCalledWith(request.id, 7, 'DSR_REQUEST_INVALID', 'Original public draft')
 await userEvent.click(reload)
 expect(within(dialog).getByLabelText('Result for requester')).toHaveValue('')
 expect(within(dialog).getByRole('button', { name: 'Reject request' })).toBeDisabled()
})

it('separates observed provider status, check attempts and legacy uncertainty', async () => {
 api.getDSRRequest.mockResolvedValue({ ...request, notifications: [
  {event:'rejected',state:'queued',delivery_state:'sent',last_checked_at:'2026-09-30T01:00:00Z'},
  {event:'information-required',state:'queued',delivery_state:'failed',check_failed:true,last_checked_at:'2026-09-30T02:00:00Z'},
  {event:'received',state:'queued'},
 ] })
 renderPage()
 await openRequest()
 expect(screen.getByText('Mail provider accepted the message; recipient receipt/read is not confirmed.')).toBeInTheDocument()
 expect(screen.getByText('Delivery failed. Follow up without rerunning data processing.')).toBeInTheDocument()
 expect(screen.getByText('The latest status check failed or its observation window ended; the recorded status may be stale.')).toBeInTheDocument()
 expect(screen.getByText('Delivery status is unverified; no job receipt was recorded for this notice.')).toBeInTheDocument()
 expect(screen.getAllByText(/Last status check attempt:/)).toHaveLength(2)
})

it('loads archived notifications only on demand and preserves pages on retry', async () => {
 api.listDSRNotificationHistory.mockResolvedValueOnce({ notifications: [{ id:'old-1', event:'information-required', created_at:'2026-09-01T00:00:00Z', archived_at:'2026-09-02T00:00:00Z', delivery_state:'sent', check_failed:true }], next_cursor:'old-1' }).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ notifications: [], next_cursor:'' })
 renderPage()
 await openRequest()
 expect(api.listDSRNotificationHistory).not.toHaveBeenCalled()
 await userEvent.click(screen.getByText('Previous notification rounds'))
 const history = screen.getByText('Previous notification rounds').closest('details')!
 history.open = true
 fireEvent(history, new Event('toggle'))
 await screen.findByText('Replaced by a newer notification; this is the last recorded state.')
 expect(screen.getByText('Round timing needs verification')).toBeInTheDocument()
 await userEvent.click(screen.getByRole('button', {name:'Load more'}))
 await screen.findByRole('alert')
 expect(screen.getByText('Round timing needs verification')).toBeInTheDocument()
 await userEvent.click(screen.getByRole('button', {name:'Retry'}))
 await waitFor(() => expect(api.listDSRNotificationHistory).toHaveBeenLastCalledWith(request.id, 'old-1'))
})

async function fillExternalManual(outcome:string){
 await userEvent.selectOptions(screen.getByLabelText('Manual review result'),outcome)
 for(const [label,value] of [['Checked external scope','exact synthetic source'],['Action evidence reference','action proof'],['Delivered public reply','Reviewed public result'],['Safe delivery receipt reference','verified receipt']])fireEvent.change(screen.getByLabelText(label),{target:{value}})
 await userEvent.click(screen.getByLabelText('I fully checked the declared scope.'))
 await userEvent.click(screen.getByLabelText('I already completed safe delivery to the verified requester or authorized proxy.'))
}

it('never commits an aborted old queue while its deadline summary is pending',async()=>{
 let releaseSummary!:(value:unknown)=>void
 api.getDSRDeadlineSummary.mockImplementationOnce(()=>new Promise(resolve=>{releaseSummary=resolve}))
 api.listDSRRequests.mockResolvedValueOnce({requests:[request],page:1,per_page:20}).mockResolvedValue({requests:[retryableRequest],page:1,per_page:20})
 renderPage()
 await waitFor(()=>expect(api.listDSRRequests).toHaveBeenCalledTimes(1))
 await userEvent.type(screen.getByLabelText('Name, email or case reference'),'new-filter')
 await userEvent.click(screen.getByRole('button',{name:'Search'}))
 await screen.findByRole('button',{name:/019c-request-retry/})
 await act(async()=>{releaseSummary({policy_enabled:false,observed_at:new Date().toISOString(),needs_review:1,due_soon:0,due_tomorrow:0,overdue:0})})
 expect(screen.queryByRole('button',{name:/019c-request-1/})).not.toBeInTheDocument()
 expect(screen.getByRole('button',{name:/019c-request-retry/})).toBeInTheDocument()
})

it('keeps unsaved case notes when queue navigation is cancelled and clears them only after discard', async()=>{
 renderPage('/data-requests?case='+request.id)
 const note=await screen.findByLabelText('Internal note (not shared with requester)')
 await userEvent.type(note,'Draft retained')
 await userEvent.type(screen.getByLabelText('Name, email or case reference'),'next')
 await userEvent.click(screen.getByRole('button',{name:'Search'}))
 const warning=await screen.findByRole('alertdialog')
 await userEvent.click(within(warning).getByRole('button',{name:'Keep editing'}))
 expect(note).toHaveValue('Draft retained')
 await userEvent.click(screen.getByRole('button',{name:'Search'}))
 await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Discard changes'}))
 await waitFor(()=>expect(screen.queryByLabelText('Internal note (not shared with requester)')).not.toBeInTheDocument())
})

it('retains rejection response on cancelled Escape dismissal, then discards it explicitly', async()=>{
 renderPage('/data-requests?case='+request.id)
 await userEvent.click(await screen.findByRole('button',{name:'Reject'}))
 const modal=await screen.findByRole('dialog',{name:'Reject request'})
 const response=within(modal).getByLabelText('Result for requester')
 await userEvent.type(response,'Reviewed draft response')
 await userEvent.keyboard('{Escape}')
 await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Keep editing'}))
 expect(response).toHaveValue('Reviewed draft response')
 await userEvent.click(within(modal).getByRole('button',{name:'Cancel'}))
 await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Discard changes'}))
 expect(screen.queryByRole('dialog',{name:'Reject request'})).not.toBeInTheDocument()
 await userEvent.click(screen.getByRole('button',{name:'Reject'}))
 expect(within(await screen.findByRole('dialog',{name:'Reject request'})).getByLabelText('Result for requester')).toHaveValue('')
})

it('preserves an unsaved case draft through a locale change', async()=>{
 renderPage('/data-requests?case='+request.id)
 const note=await screen.findByLabelText('Internal note (not shared with requester)')
 await userEvent.type(note,'Locale-safe note')
 const loads=api.getDSRRequest.mock.calls.length
 act(()=>setTestLocale('zh-Hant'))
 expect(screen.getByLabelText('內部備註（不向申請人公開）')).toHaveValue('Locale-safe note')
 expect(api.getDSRRequest).toHaveBeenCalledTimes(loads)
 act(()=>setTestLocale('en'))
})

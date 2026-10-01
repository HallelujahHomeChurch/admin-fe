import {fireEvent, render, screen, within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {describe,it,expect,vi} from 'vitest'
import {DSRRestrictionWithdrawal} from './DSRRestrictionWithdrawal'
import type {DSRRequest,DSRWithdrawalPreview} from '../lib/api'
const request={id:'synthetic',request_type:'restrict_processing',status:'completed',version:7,plan_version:1,scope_targets:['membership'],executions:[{owner:'operations',action:'restrict_processing',status:'succeeded',attempt_count:1,result_summary:{}}]} as DSRRequest
const preview:DSRWithdrawalPreview={version:7,owner:'operations',can_submit:true,retry_original:false,state:{canWithdraw:true,activeRestrictions:2,fencePresent:true,stateToken:'a'.repeat(64),reasonCodes:[]}}
describe('restriction withdrawal',()=>{
 it('requires preview, private authority evidence and explicit confirmation',async()=>{
 const onQueue=vi.fn().mockResolvedValue(true),onPreview=vi.fn().mockResolvedValue(preview)
 render(<DSRRestrictionWithdrawal request={request} locale="en" onQueue={onQueue} onPreview={onPreview}/> )
 await userEvent.click(screen.getByRole('button',{name:'Preview withdrawal'}));expect(await screen.findByText('Active restrictions: 2')).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Queue withdrawal'})).toBeDisabled()
 fireEvent.change(screen.getByLabelText('Private requester-authority evidence reference'),{target:{value:'safe-ref'}})
 await userEvent.click(screen.getByLabelText('I verified the requester’s withdrawal and authority for this purpose.'))
 await userEvent.click(screen.getByRole('button',{name:'Queue withdrawal'}));expect(onQueue).not.toHaveBeenCalled()
 await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Confirm withdrawal'}))
 expect(onQueue).toHaveBeenCalledWith({version:7,owner:'operations',expected_state:'a'.repeat(64),evidence_ref:'safe-ref',confirmed:true})
 })
 it('blocks a stale case and preserves the evidence draft',async()=>{
 const props={request,locale:'en',onPreview:vi.fn().mockResolvedValue(preview),onQueue:vi.fn().mockResolvedValue(false)}
 const view=render(<DSRRestrictionWithdrawal {...props}/>);await userEvent.click(screen.getByRole('button',{name:'Preview withdrawal'}));await screen.findByText('Active restrictions: 2')
 fireEvent.change(screen.getByLabelText('Private requester-authority evidence reference'),{target:{value:'safe-ref'}});await userEvent.click(screen.getByLabelText('I verified the requester’s withdrawal and authority for this purpose.'))
 view.rerender(<DSRRestrictionWithdrawal {...props} request={{...request,version:8}}/>);expect(screen.getByRole('button',{name:'Queue withdrawal'})).toBeDisabled();expect(screen.getByLabelText('Private requester-authority evidence reference')).toHaveValue('safe-ref')
 })
 it('preserves evidence and requires a new preview after rejected submission',async()=>{
 const onQueue=vi.fn().mockResolvedValue(false)
 render(<DSRRestrictionWithdrawal request={request} locale="en" onPreview={vi.fn().mockResolvedValue(preview)} onQueue={onQueue}/> )
 await userEvent.click(screen.getByRole('button',{name:'Preview withdrawal'}));await screen.findByText('Active restrictions: 2')
 fireEvent.change(screen.getByLabelText('Private requester-authority evidence reference'),{target:{value:'safe-ref'}})
 await userEvent.click(screen.getByLabelText('I verified the requester’s withdrawal and authority for this purpose.'))
 await userEvent.click(screen.getByRole('button',{name:'Queue withdrawal'}))
 await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Confirm withdrawal'}))
 expect(onQueue).toHaveBeenCalledTimes(1)
 expect(screen.getByLabelText('Private requester-authority evidence reference')).toHaveValue('safe-ref')
 expect(screen.getByRole('button',{name:'Queue withdrawal'})).toBeDisabled()
 })
 it('shows unavailable evidence without an enabled withdrawal',async()=>{
 render(<DSRRestrictionWithdrawal request={request} locale="en" onPreview={vi.fn().mockResolvedValue({...preview,can_submit:false,state:{...preview.state,canWithdraw:false,reasonCodes:['restriction_origin_unverified']}})} onQueue={vi.fn()}/> )
 await userEvent.click(screen.getByRole('button',{name:'Preview withdrawal'}));expect(await screen.findByText('Withdrawal is unavailable for the current restriction state; owner review is required.')).toBeInTheDocument();expect(screen.getByRole('button',{name:'Queue withdrawal'})).toBeDisabled()
 })
})

it('shows saved authority and reuses it on uncertain delivery retry',async()=>{
 const saved={command_id:'command-1',actor_id:'reviewer-1',recorded_at:'2026-10-01T00:00:00Z',evidence_ref:'saved-authority'}
 const req={...request,withdrawal_evidence:[{owner:'operations',current:saved,previous:[]}],executions:[...request.executions!,{owner:'operations',action:'withdraw_restriction',status:'failed',attempt_count:1,result_summary:{}}]} as DSRRequest
 const onQueue=vi.fn().mockResolvedValue(true)
 render(<DSRRestrictionWithdrawal request={req} locale="en" onPreview={vi.fn().mockResolvedValue({...preview,retry_original:true})} onQueue={onQueue}/> )
 expect(screen.getByText('saved-authority')).toBeInTheDocument()
 await userEvent.click(screen.getByRole('button',{name:'Preview withdrawal'}))
 expect(await screen.findByLabelText('Private requester-authority evidence reference')).toHaveValue('saved-authority')
 expect(screen.getByLabelText('Private requester-authority evidence reference')).toBeDisabled()
 await userEvent.click(screen.getByLabelText('I verified the requester’s withdrawal and authority for this purpose.'))
 await userEvent.click(screen.getByRole('button',{name:'Queue withdrawal'}))
 await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Confirm withdrawal'}))
 expect(onQueue).toHaveBeenCalledWith(expect.objectContaining({evidence_ref:'saved-authority'}))
})

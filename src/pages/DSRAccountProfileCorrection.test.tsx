import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DSRAccountProfileCorrection } from './DSRAccountProfileCorrection'
import type { DSRRequest } from '../lib/api'
const request={id:'synthetic',request_type:'correction',status:'processing',submitted_at:'2026-09-01T00:00:00Z',version:7,account_correction_profile:{first_name:'Old',last_name:'Person',updated_at:'2026-09-01T00:00:00Z'}} as DSRRequest
async function fill(){fireEvent.change(screen.getByLabelText('Requested first name'),{target:{value:'New'}});fireEvent.change(screen.getByLabelText('Requested last name'),{target:{value:'Person'}});await userEvent.click(screen.getByLabelText('This case explicitly requests this Account name change.'))}
describe('DSR Account profile correction',()=>{
 it('captures the current profile and requires explicit purpose and confirmation',async()=>{
  const onCorrect=vi.fn().mockResolvedValue(true)
  render(<DSRAccountProfileCorrection request={request} locale="en" onCorrect={onCorrect} onReload={vi.fn()} />)
  expect(screen.getByRole('button',{name:'Apply Account name correction'})).toBeDisabled();await fill()
  await userEvent.click(screen.getByRole('button',{name:'Apply Account name correction'}));expect(onCorrect).not.toHaveBeenCalled()
  const dialog=await screen.findByRole('alertdialog');expect(dialog).toHaveTextContent('New Person')
  await userEvent.click(within(dialog).getByRole('button',{name:'Apply name change'}))
  expect(onCorrect).toHaveBeenCalledWith({version:7,expected_first_name:'Old',expected_last_name:'Person',expected_updated_at:'2026-09-01T00:00:00Z',first_name:'New',last_name:'Person',purpose_confirmed:true})
 })
 it('blocks a changed profile even when the case version is unchanged',async()=>{
  const props={request,locale:'en',onCorrect:vi.fn(),onReload:vi.fn()}
  const view=render(<DSRAccountProfileCorrection {...props} />);await fill()
  view.rerender(<DSRAccountProfileCorrection {...props} request={{...request,account_correction_profile:{...request.account_correction_profile!,updated_at:'2026-09-02T00:00:00Z'}}} />)
  expect(screen.getByRole('button',{name:'Apply Account name correction'})).toBeDisabled();expect(screen.getByLabelText('Requested first name')).toHaveValue('New')
 })
 it('preserves and blocks the draft after a rejected write and failed reload',async()=>{
  const onCorrect=vi.fn().mockResolvedValue(false),onReload=vi.fn().mockResolvedValue(false)
  render(<DSRAccountProfileCorrection request={request} locale="en" onCorrect={onCorrect} onReload={onReload} />);await fill()
  await userEvent.click(screen.getByRole('button',{name:'Apply Account name correction'}));await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Apply name change'}))
  expect(screen.getByRole('button',{name:'Apply Account name correction'})).toBeDisabled();await userEvent.click(screen.getByRole('button',{name:'Discard draft and load latest case'}))
  expect(screen.getByLabelText('Requested first name')).toHaveValue('New');expect(onCorrect).toHaveBeenCalledTimes(1)
 })
})

import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ItineraryForm } from './ItineraryForm'
import type { Leg, Traveler } from './itinerary'

const leg:Leg={direction:'back',date:'2027-04-05',time:'11:30',zone:'Asia/Kuala_Lumpur',route:'KUL-TPE',flight:'CI722',ticketNumber:'00123'}
const person:Traveler={entryId:'one',subjectId:'a',revision:'v1',code:'A',name:'Ann',out:false,back:true,mode:'overseas',editable:true,legs:[leg]}

it('edits the selected direction without sending the other one or a payment',()=>{
  const save=vi.fn()
  render(<ItineraryForm people={[person]} groups={[]} busy={false} cancel={vi.fn()} save={save}/>)
  fireEvent.click(screen.getByLabelText('去程'))
  fireEvent.click(screen.getByLabelText('回程'))
  fireEvent.change(screen.getByDisplayValue('00123'),{target:{value:'00234'}})
  fireEvent.click(screen.getByText('儲存'))
  expect(save).toHaveBeenCalledWith([{entryId:'one',subjectId:'a',revision:'v1',legs:[{...leg,ticketNumber:'00234'}]}])
})

it('only shares the common missing direction and keeps each passenger ticket separate',()=>{
  const save=vi.fn()
  const groups=[{id:'g',name:'團體',default:true,version:'v1',flight:{outFlight:'ZZ202'}}]
  const {container}=render(<ItineraryForm people={[{...person,mode:'special'},{...person,entryId:'two',subjectId:'b',name:'Ben',code:'B',back:false,legs:[]}]} groups={groups} busy={false} cancel={vi.fn()} save={save}/>)
  expect(screen.queryByText(/套用既有航班/)).toBeNull()
  expect(screen.queryByLabelText('回程')).toBeNull()
  for(const [k,value] of Object.entries({Date:'2027-04-01',Time:'10:00',Route:'　',Flight:' CI721 ',ticket0:' 001 ',ticket1:'002'}))
    fireEvent.change(container.querySelector('[name="out'+k+'"]')!,{target:{value}})
  expect(screen.queryByLabelText('已核對所有乘客與航班')).toBeNull()
  fireEvent.click(screen.getByText('儲存'))
  expect(save).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent(/去程.*航線/)
  expect(container.querySelector('[name="outRoute"]')).toHaveFocus()
  fireEvent.change(container.querySelector('[name="outRoute"]')!,{target:{value:' TPE-KUL '}})
  fireEvent.click(screen.getByText('儲存'))
  expect(save).toHaveBeenCalledTimes(1)
  expect(save.mock.calls[0][0][0].legs[0]).toMatchObject({route:'TPE-KUL',flight:'CI721'})
  expect(save.mock.calls[0][0].map((p:Traveler)=>[p.subjectId,p.legs?.[0].ticketNumber])).toEqual([['a','001'],['b','002']])
})

it.each([true,false])('requires matching purchase fields only for annual ticket batches (%s)', async samePurchase=>{
  const save=vi.fn()
  const people=[{...person,back:false,legs:[]},{...person,entryId:'two',subjectId:'b',code:'B',back:false,legs:[]}]
  const {container}=render(<ItineraryForm people={people} groups={[]} samePurchase={samePurchase} busy={false} cancel={vi.fn()} save={save}/>)
  fireEvent.click(screen.getByLabelText('回程'))
  for(const [key,value] of Object.entries({outDate:'2027-06-01',outTime:'08:30',outFlight:'XX111',outRoute:'HKG-KUL',
    backDate:'2027-06-08',backTime:'12:00',backFlight:'XX112',backRoute:'SIN-HKG'}))
    fireEvent.change(container.querySelector(`[name="${key}"]`)!,{target:{value}})
  const [out,back]=screen.getAllByLabelText('購票日期')
  fireEvent.change(out,{target:{value:'2025-01-01'}})
  fireEvent.click(screen.getByText('儲存'))
  if(samePurchase){
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/購票日期/)
    fireEvent.change(back,{target:{value:'2025-01-01'}})
    fireEvent.click(screen.getAllByRole('button',{name:/購票平台/})[0])
    fireEvent.click(await screen.findByRole('option',{name:'Trip.com'}))
    fireEvent.click(screen.getByText('儲存'))
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/購票平台/)
    fireEvent.click(screen.getAllByRole('button',{name:/購票平台/})[1])
    fireEvent.click(await screen.findByRole('option',{name:'Trip.com'}))
    fireEvent.click(screen.getByText('儲存'))
  }
  expect(save).toHaveBeenCalledOnce()
})

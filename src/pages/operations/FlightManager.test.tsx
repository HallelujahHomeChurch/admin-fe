import {fireEvent, render, screen} from '@testing-library/react'
import {expect,it,vi} from 'vitest'
import {FlightManager} from './FlightManager'
import {Airline} from './TicketFlights'
import type {SegmentOption} from './ticket-flight'

it('recognizes pasted long names and arbitrary valid carrier numbers, and clears ambiguous inferred names',()=>{
  render(<FlightManager segments={[]} used={[]} rows={[]} save={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'新增去程'}))
  const number=screen.getByLabelText('航班號碼'), airline=screen.getByLabelText('航空公司')
  for(const [value,name] of [['STARLUX Airlines JX725','星宇航空'],['AirAsia AK122','亞洲航空'],['Batik Air OD699','峇迪航空'],['JX725 / AK122','']]){
    fireEvent.change(number,{target:{value}})
    expect(number).toHaveValue(value)
    expect(airline).toHaveValue(name)
  }
  fireEvent.change(airline,{target:{value:'Synthetic manual airline'}})
  fireEvent.change(number,{target:{value:'JX725 / OD699'}})
  expect(airline).toHaveValue('Synthetic manual airline')
})

it('only shows a recognized logo for an unambiguous number and keeps the stored airline label',()=>{
  const {container,rerender}=render(<Airline number="STARLUX Airlines JX725" name="Synthetic legacy label"/>)
  expect(container.querySelector('img')?.src).toContain('JX.png')
  expect(screen.getByText('Synthetic legacy label')).toBeVisible()
  rerender(<Airline number="JX725 / AK122"/>)
  expect(container.querySelector('img')).toBeNull()
})

it('retains an existing long written number when editing another segment field and protects used segments',async()=>{
  const option:SegmentOption={id:crypto.randomUUID(),direction:'out',airline:'星宇航空',flight:'STARLUX Airlines JX725',route:'TPE-KUL',date:'2027-05-01',time:'12:00',zone:'Asia/Taipei',default:true}
  const save=vi.fn()
  const {rerender}=render(<FlightManager segments={[option]} used={[]} rows={[]} save={save}/>)
  fireEvent.click(screen.getByRole('button',{name:'管理 '+option.flight}))
  fireEvent.click(await screen.findByRole('menuitem',{name:'編輯'}))
  expect(screen.getByLabelText('航班號碼')).toHaveValue(option.flight)
  fireEvent.change(screen.getByLabelText('去程時間'),{target:{value:'13:00'}})
  fireEvent.click(screen.getByRole('button',{name:'儲存航班'}))
  expect(save).toHaveBeenCalledWith({kind:'saveSegment',id:option.id,segment:{direction:option.direction,airline:option.airline,flight:option.flight,route:option.route,date:option.date,time:'13:00',zone:option.zone}})
  fireEvent.click(screen.getByRole('button',{name:'取消'}))
  rerender(<FlightManager segments={[option]} used={[option.id]} rows={[]} save={save}/>)
  fireEvent.click(screen.getByRole('button',{name:'管理 '+option.flight}))
  expect(await screen.findByRole('menuitem',{name:'使用名單'})).toBeVisible()
  expect(screen.queryByRole('menuitem',{name:'編輯'})).toBeNull()
  expect(screen.queryByRole('menuitem',{name:'刪除航班'})).toBeNull()
})

it('leaves fresh route and zone empty for ambiguous alternatives and preserves manual fields',()=>{
  render(<FlightManager segments={[]} used={[]} rows={[]} save={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'新增去程'}))
  const number=screen.getByLabelText('航班號碼'), airline=screen.getByLabelText('航空公司')
  const route=screen.getByLabelText('航線'), zone=screen.getByLabelText('時區')
  for(const value of ['726 或 JX725','726/JX725','JX725-726','JX725 または 726','JX725 또는 726','JX725/AK122']){
    fireEvent.change(number,{target:{value}})
    expect(number).toHaveValue(value)
    expect(airline).toHaveValue('')
    expect(route).toHaveValue('')
    expect(zone).toHaveValue('')
  }
  fireEvent.change(airline,{target:{value:'Synthetic manual'}})
  fireEvent.change(route,{target:{value:'KIX-TPE'}})
  fireEvent.change(zone,{target:{value:'Asia/Tokyo'}})
  fireEvent.change(number,{target:{value:'726 或 JX725'}})
  expect(airline).toHaveValue('Synthetic manual')
  expect(route).toHaveValue('KIX-TPE')
  expect(zone).toHaveValue('Asia/Tokyo')
})

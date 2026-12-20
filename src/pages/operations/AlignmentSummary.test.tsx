import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {fireEvent,render,screen} from '@testing-library/react'
import {expect,it,vi} from 'vitest'
import {useAuth} from '../../auth/auth-context'
import {RegistrationsPage} from './RegistrationsPage'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))

it.each([true,false])('only queries counts from the preview link, global=%s',async globalAdmin=>{
  const profile={id:crypto.randomUUID(),roles:['admin'],permissions:['operations:registrations:manage']}
  const scope={eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID(),authorityId:crypto.randomUUID()}
  const row={...scope,title:'年度測試',officeTables:true,globalAdmin,canPreviewAlignment:true,eventAdmin:!globalAdmin,
    assignmentId:globalAdmin?undefined:crypto.randomUUID()}
  const proofId=crypto.randomUUID()
  const challenge=vi.fn().mockResolvedValue(proofId)
  const officeView=vi.fn().mockResolvedValue({...scope,view:'alignment',until:new Date(Date.now()+120000).toISOString(),
    totals:{people:4,orders:3,assigned:1,confirmed:1,independent:0,missing:1,eligible:1,exceptions:0}})
  const desk=vi.fn()
  const windows={query:vi.fn().mockResolvedValue({rows:[row]}),officeView,desk}
  vi.mocked(useAuth).mockReturnValue({profile,status:'authenticated',authorizationStatus:'available',
    refreshProfile:vi.fn().mockResolvedValue(profile),api:{registrationOffice:{challenge}},
    operationsApi:{registrations:{},windows}} as unknown as ReturnType<typeof useAuth>)
  render(<RouterProvider router={createMemoryRouter([{path:'/',element:<RegistrationsPage/>}],{initialEntries:['/?view=alignment']})}/>)
  if(globalAdmin){
    const button=await screen.findByRole('button',{name:'核實候選人數'})
    expect(challenge).not.toHaveBeenCalled()
    fireEvent.click(button)
    expect(await screen.findByText('符合舊單對齊')).toBeVisible()
    expect(officeView).toHaveBeenCalledTimes(1)
    expect(officeView.mock.calls[0][0]).toEqual({...scope,proofId,view:'alignment'})
  }else{
    expect(await screen.findByText('目前沒有可預覽的場次。')).toBeVisible()
    expect(challenge).not.toHaveBeenCalled()
    expect(officeView).not.toHaveBeenCalled()
  }
  expect(desk).not.toHaveBeenCalled()
})

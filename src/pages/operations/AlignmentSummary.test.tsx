import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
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

async function setupReview(mode='ok',count=2) {
  const profile={id:crypto.randomUUID(),roles:['admin'],permissions:['operations:registrations:manage']}
  const scope={eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID(),authorityId:crypto.randomUUID()}
  const row={...scope,title:'年度測試',officeTables:true,globalAdmin:true,canPreviewAlignment:true}
  const end=Date.now()+(mode==='stale'?-5000:90000)
  const targets=Array.from({length:count},()=>({entryId:crypto.randomUUID(),subjectId:crypto.randomUUID(),snapshotId:crypto.randomUUID(),expires:Math.floor(end/1000),seal:'c'.repeat(64)}))
  const challenge=vi.fn().mockImplementation(async()=>crypto.randomUUID())
  const officeView=vi.fn().mockImplementation(async b=>({...scope,view:'alignmentReview',eventId:mode==='wrong'?crypto.randomUUID():scope.eventId,
    referenceTime:b.referenceTime,targets,until:new Date(end).toISOString(),
    totals:{people:count+2,orders:3,assigned:0,confirmed:1,independent:0,missing:0,eligible:count,exceptions:1,reasons:{companion:1}}}))
  const officeCheck=vi.fn().mockImplementation(async b=>({Event:b.eventId,Version:b.eventVersion,Entry:b.entryId,Subject:b.subjectId,
    Snapshot:b.snapshotId,Proof:b.proofId,Until:new Date(end).toISOString(),Document:mode==='stop'?{}:null,Checked:b.action==='confirmLegacy'}))
  const windows={query:vi.fn().mockResolvedValue({rows:[row]}),officeView,officeCheck,desk:vi.fn()}
  vi.mocked(useAuth).mockReturnValue({profile,status:'authenticated',authorizationStatus:'available',
    refreshProfile:vi.fn().mockResolvedValue(profile),api:{registrationOffice:{challenge}},
    operationsApi:{registrations:{},windows}} as unknown as ReturnType<typeof useAuth>)
  render(<RouterProvider router={createMemoryRouter([{path:'/',element:<RegistrationsPage/>}],{initialEntries:['/?view=alignment']})}/>)
  fireEvent.click(await screen.findByText('依原查詢協助核對'))
  fireEvent.change(screen.getByLabelText(/原查詢時間/),{target:{value:'2026-01-01 10:11:12'}})
  const compare=screen.getByRole('button',{name:'比對原名冊'})
  return {compare,targets,challenge,officeView,officeCheck,windows}
}

it.each(['ok','wrong','stale','stop'])('assisted review is explicit, scoped and stops on failure (%s)',async mode=>{
  const {compare,targets,officeView,officeCheck,windows}=await setupReview(mode)
  fireEvent.click(compare)
  if(mode==='wrong'||mode==='stale'){
    expect(await screen.findByText(/無法核實原名冊/)).toBeVisible()
    expect(officeCheck).not.toHaveBeenCalled()
    return
  }
  const button=await screen.findByRole('button',{name:'確認協助核對 2 人'})
  expect(officeView.mock.calls[0][0].referenceTime).toBe('2026-01-01T02:11:12.000Z')
  expect(screen.getByText(/同行家屬尚待個別核對/)).toBeVisible()
  expect(document.body.textContent).not.toContain(targets[0].subjectId)
  expect(officeCheck).not.toHaveBeenCalled()
  fireEvent.click(button)
  if(mode==='stop'){
    expect(await screen.findByText(/核對已停止/)).toBeVisible()
    expect(officeCheck).toHaveBeenCalledTimes(1)
  }else{
    expect(await screen.findByText(/已完成 2 人/)).toBeVisible()
    expect(officeCheck.mock.calls.map(([x])=>x.action)).toEqual(['inspectLegacy','confirmLegacy','inspectLegacy','confirmLegacy'])
    expect(officeCheck.mock.calls[1][0]).toMatchObject({...targets[0],inspectionId:officeCheck.mock.calls[0][0].proofId})
    expect(officeCheck.mock.calls[3][0]).toMatchObject({...targets[1],inspectionId:officeCheck.mock.calls[2][0].proofId})
  }
  expect(windows.desk).not.toHaveBeenCalled()
})

it('checks up to ten people on explicit confirmation without an artificial wait after five',async()=>{
  const {compare,challenge,officeCheck}=await setupReview('ok',11)
  fireEvent.click(compare)
  fireEvent.click(await screen.findByRole('button',{name:'確認協助核對 10 人'}))
  expect(await screen.findByText(/已完成 10 人/)).toBeVisible()
  expect(officeCheck).toHaveBeenCalledTimes(20)
  expect(challenge).toHaveBeenCalledTimes(21)
  expect(screen.queryByRole('button',{name:/確認協助核對/})).toBeNull()
})

it('shares the roster cooldown between counts and comparison without replaying either request',async()=>{
  const {compare,challenge,officeView}=await setupReview()
  challenge.mockRejectedValueOnce({status:429,retryAfter:'1'})
  const counts=screen.getByRole('button',{name:'核實候選人數'})
  fireEvent.click(counts)
  expect(await screen.findByText(/1 秒後再試/)).toBeVisible()
  expect(counts).toBeDisabled()
  expect(compare).toBeDisabled()
  await waitFor(()=>expect(compare).toBeEnabled(),{timeout:2600})
  expect(counts).toBeEnabled()
  expect(challenge).toHaveBeenCalledTimes(1)
  expect(officeView).not.toHaveBeenCalled()
  fireEvent.click(compare)
  expect(await screen.findByRole('button',{name:'確認協助核對 2 人'})).toBeVisible()
})

it.each(['inspect','confirm'])('stops on %s quota, requiring a fresh comparison and a new confirmation',async purpose=>{
  const {compare,challenge,officeView,officeCheck}=await setupReview()
  fireEvent.click(compare)
  const start=await screen.findByRole('button',{name:'確認協助核對 2 人'})
  challenge.mockImplementation(async ({action})=>{
    if(action===purpose) throw {status:429,retryAfter:'1'}
    return crypto.randomUUID()
  })
  fireEvent.click(start)
  expect(await screen.findByText(/核對已停止/)).toBeVisible()
  expect(screen.getByText(/1 秒後再試/)).toBeVisible()
  expect(screen.queryByRole('button',{name:/確認協助核對/})).toBeNull()
  const again=screen.getByRole('button',{name:'比對原名冊'})
  expect(again).toBeEnabled()
  fireEvent.click(again)
  const next=await screen.findByRole('button',{name:'確認協助核對 2 人'})
  expect(next).toBeDisabled()
  await waitFor(()=>expect(next).toBeEnabled(),{timeout:2600})
  expect(officeView).toHaveBeenCalledTimes(2)
  expect(officeCheck).toHaveBeenCalledTimes(purpose==='inspect'?0:1)
  expect(challenge.mock.calls.filter(([q])=>q.action===purpose)).toHaveLength(1)
})

it('does not confirm after the tab was hidden while fetching an inspection',async()=>{
  const {compare,challenge,officeCheck}=await setupReview()
  fireEvent.click(compare)
  const start=await screen.findByRole('button',{name:'確認協助核對 2 人'})
  let resolve!:(value:string)=>void
  const pending=new Promise<string>(done=>{resolve=done})
  challenge.mockImplementationOnce(()=>pending)
  fireEvent.click(start)
  expect(challenge).toHaveBeenCalledTimes(2)
  fireEvent(window,new Event('pagehide'))
  await act(async()=>{resolve(crypto.randomUUID()); await pending})
  expect(officeCheck).not.toHaveBeenCalled()
  expect(challenge).toHaveBeenCalledTimes(2)
})

it('does not repeat earlier confirmations after hitting a limit partway through the batch',async()=>{
  const {compare,officeCheck}=await setupReview('ok',3)
  fireEvent.click(compare)
  const start=await screen.findByRole('button',{name:'確認協助核對 3 人'})
  const decide=officeCheck.getMockImplementation()!
  officeCheck.mockImplementationOnce(decide).mockImplementationOnce(decide).mockImplementationOnce(decide)
    .mockRejectedValueOnce({status:429,retryAfterSeconds:37})
  fireEvent.click(start)
  expect(await screen.findByText(/核對已停止。收到 1 人完成回覆/)).toBeVisible()
  expect(screen.getByText(/37 秒後再試/)).toBeVisible()
  expect(screen.queryByRole('button',{name:/確認協助核對/})).toBeNull()
  expect(officeCheck.mock.calls.map(([q])=>q.action)).toEqual(['inspectLegacy','confirmLegacy','inspectLegacy','confirmLegacy'])
})

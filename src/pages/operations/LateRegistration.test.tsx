import {createRegistrationWindowsClient} from '@hallelujahhomechurch/operations-client'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { LateRegistration } from './LateRegistration'

const scope={eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID(),authorityId:crypto.randomUUID(),assignmentId:crypto.randomUUID()}
const event={...scope,title:'合成年會',boundAnnualOffice:true as const,eventAdmin:true as const,canManageLateRegistration:true,phase:'closed' as const,paused:false,opensAt:'2020-01-01',closesAt:'2021-01-01',endsAt:'2099-05-01',trialCount:0,liveCount:0}
const member={accountId:crypto.randomUUID(),name:'測試會員',state:'eligible'}
const active={...member,state:'active',revision:crypto.randomUUID(),until:'2099-01-05T16:00:00.000Z'}
const button=(name:string)=>screen.getByRole('button',{name})
function setup(request:(body:unknown)=>unknown,allowed=true,jump?: (code:string)=>void){
 const {admin:api}=createRegistrationWindowsClient({baseUrl:'https://example.test',getAccessToken:async()=>'synthetic',refreshAfterUnauthorized:async()=>{throw Error()},fetcher:async input=>{
 const req=input as Request
 if(req.url.endsWith('/query'))return Response.json({rows:[event]})
 expect(new URL(req.url).pathname).toBe('/api/admin/operations/registrations/windows/agent')
 expect(req.cache).toBe('no-store')
 return Response.json(await request(await req.json()))
 }})
 return render(<LateRegistration jump={jump} api={api} event={{...event,canManageLateRegistration:allowed}} discard={vi.fn()}/>)
}
it('hides the action without independent authority',()=>{
 const request=vi.fn()
 setup(request,false)
 expect(screen.queryByRole('button',{name:'開放補報名'})).toBeNull()
 expect(request).not.toHaveBeenCalled()
})
it('searches an exact address and opens once through the final Taiwan day',async()=>{
 const request=vi.fn().mockResolvedValueOnce({lateRows:[]}).mockResolvedValueOnce({lateRows:[member]}).mockResolvedValue({lateRows:[active]})
 setup(request)
 await screen.findByText('此狀態目前沒有紀錄。',{}, {timeout:10000})
 fireEvent.click(await screen.findByRole('button',{name:'開放補報名'}))
 fireEvent.change(screen.getByLabelText('會員電子郵件'),{target:{value:'sample@example.test'}})
 fireEvent.click(button('查找會員'))
 await screen.findByText('測試會員')
 expect(screen.queryByDisplayValue('sample@example.test')).toBeNull()
 fireEvent.change(screen.getByLabelText('最後可報名日'),{target:{value:'2099-01-05'}})
 const confirm=button('確認開放')
 fireEvent.click(confirm);fireEvent.click(confirm)
 await screen.findByText(/已開放，請通知會員登入原報名頁。/)
 expect(request.mock.calls.filter(([q])=>q.action==='lateOpen').map(([q])=>q)).toEqual([{...scope,action:'lateOpen',accountId:member.accountId,email:'sample@example.test',until:active.until}])
})
it('clears private results on loss of access',async()=>{
 const request=vi.fn().mockResolvedValueOnce({lateRows:[active]}).mockRejectedValue(new Error())
 setup(request)
 await screen.findByText('測試會員')
 fireEvent.click(button('撤回'))
 fireEvent.click(button('確認撤回'))
 await screen.findByRole('alert')
 await waitFor(()=>expect(document.activeElement).toBe(screen.getByRole('heading')))
 expect(screen.queryByText('測試會員')).toBeNull()
})

it('uses the existing roster navigation only for a completed application',async()=>{
 const jump=vi.fn(),entryId=crypto.randomUUID()
 const request=vi.fn().mockResolvedValueOnce({lateRows:[]}).mockResolvedValue({lateRows:[{...active,entryId,state:'used',registrationState:'pending'}]})
 setup(request,true,jump)
 await screen.findByText('此狀態目前沒有紀錄。',{}, {timeout:10000})
 fireEvent.click(await screen.findByRole('button',{name:'已使用'}))
 fireEvent.click(await screen.findByRole('button',{name:'在名單查看主報名人'}))
 expect(jump).toHaveBeenCalledWith(entryId.slice(0,8).toUpperCase()+'-01')
 expect(screen.queryByRole('button',{name:'撤回'})).toBeNull()
})

it('keeps the active revision through extension and never writes on cancel',async()=>{
 const extended={...active,revision:crypto.randomUUID(),until:'2099-01-07T04:00:00.000Z'}
 const request=vi.fn().mockResolvedValueOnce({lateRows:[active]}).mockResolvedValueOnce({lateRows:[active]}).mockResolvedValue({lateRows:[extended]})
 setup(request)
 fireEvent.click(await screen.findByRole('button',{name:'撤回'}))
 fireEvent.click(button('取消'))
 fireEvent.click(await screen.findByRole('button',{name:'延長'}))
 fireEvent.change(screen.getByLabelText('最後可報名日'),{target:{value:'2099-01-05'}})
 expect(button('確認延長')).toBeDisabled()
 fireEvent.change(screen.getByLabelText('最後可報名日'),{target:{value:'2099-01-07'}})
 fireEvent.change(screen.getByLabelText(/停止時間/),{target:{value:'12:00'}})
 expect(screen.getByText(/11:59:59/)).toBeVisible()
 fireEvent.click(button('確認延長'))
 await screen.findByText(/已延長補報名期限/)
 expect(request.mock.calls.map(([q])=>q.action)).toEqual(['lateList','lateList','lateExtend','lateList'])
 expect(request.mock.calls[2][0]).toEqual({...scope,action:'lateExtend',accountId:member.accountId,revision:active.revision,until:extended.until})
})

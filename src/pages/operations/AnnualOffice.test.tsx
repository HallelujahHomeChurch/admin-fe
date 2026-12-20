import { fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createRegistrationWindowsClient } from '@hallelujahhomechurch/operations-client'
import { useAuth } from '../../auth/auth-context'
import { validExtras, type OfficeTable, type OfficeCase } from './office-rows'
import { AnnualOffice } from './AnnualOffice'
import { AnnualRooms } from './AnnualRooms'
import { WindowOfficeTables } from './WindowOfficeTables'
import type { AnnualEvent } from './EditDeadline'
import type { WindowProps } from './RegistrationWindows'
import { registrationGrants } from './registration-finance'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
// jsdom does not implement the native modal methods.
const dialog = HTMLDialogElement.prototype
beforeAll(()=>{
  dialog.showModal=function(){this.open=true}
  dialog.close=function(){this.open=false}
})
afterAll(()=>{
  Reflect.deleteProperty(dialog,'showModal')
  Reflect.deleteProperty(dialog,'close')
})
const event={
  eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID(),authorityId:crypto.randomUUID(),
  endsAt:new Date(Date.now()+86400000).toISOString(),
  roomsEnabled:true,officeTables:true,liveCount:2,globalAdmin:true,paused:false
} as AnnualEvent
const code='AAAAAAAA-01'
const headers=Array.from({length:14},(_,i)=>'欄'+i)
function person(id:string,flight='請辦公室協助訂票',ticket='已交辦，需追蹤') {
  return [id,'合成同名','已核准',flight,ticket,...Array(9).fill('-')]
}
function roster(rows=[person(code)]):OfficeTable {
  return {...event,until:new Date(Date.now()+60000).toISOString(),view:'roster',headers,rows,batchId:crypto.randomUUID()}
}

it('rejects unknown codes, non-roster reasons and malformed case records',()=>{
  const data=roster()
  expect(validExtras(data)).toBe(true)
  expect(validExtras({...data,documentTasks:{other:['contact']}})).toBe(false)
  expect(validExtras({...data,view:'tickets',documentTasks:{[code]:['review']}})).toBe(false)
  expect(validExtras({...data,documentTasks:{[code]:['review','review']}})).toBe(false)
  const contact:OfficeCase={version:crypto.randomUUID(),kind:'contact'}
  expect(validExtras({...data,officeCases:{[code]:contact}})).toBe(true)
  expect(validExtras({...data,officeCases:{[code]:{...contact,outcome:'paid',recordedAt:event.endsAt,followAt:event.endsAt}}})).toBe(false)
  expect(validExtras({...data,officeCases:{[code]:{...contact,outcome:'member'}}})).toBe(false)
})

async function desk(data:OfficeTable,documents=true) {
  const challenge=vi.fn(async()=>crypto.randomUUID())
  vi.mocked(useAuth).mockReturnValue({api:{registrationOffice:{challenge}}} as unknown as ReturnType<typeof useAuth>)
  const officeView=vi.fn().mockResolvedValueOnce(data)
  const api={officeView,officeCheck:vi.fn(),query:vi.fn().mockResolvedValue({rows:[event]})} as unknown as WindowProps['api']
  const grants={...registrationGrants([]),logistics:true,documents}
  render(<WindowOfficeTables api={api} grants={grants} binding={{authorityId:event.authorityId!}} event={event} eventId={event.eventId}
    eventVersion={event.eventVersion} onDecided={vi.fn()} onRevoked={vi.fn()} reviewRooms={vi.fn()} fallback={null} openRoster modern/>)
  await screen.findByRole('navigation',{name:'報名作業'})
  return {officeView,challenge}
}
async function click(name:string) {
  fireEvent.click(await screen.findByRole('button',{name}))
}
it('opens an assigned order without losing document work or treating payment as no purchase', async()=>{
  const data=roster()
  data.documentTasks={[code]:['review']}
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID(),outcome:'paid',recordedAt:new Date().toISOString(),followAt:event.endsAt}}
  const {officeView}=await desk(data)
  await click('待同工核對 1')
  await click('查原訂單')
  const sheet=within(await screen.findByRole('dialog'))
  expect(sheet.getByRole('button',{name:'核對護照'})).toBeVisible()
  expect(sheet.queryByText('查證未購票')).toBeNull()
  expect(sheet.queryByRole('option',{name:'等本人回覆'})).toBeNull()
  expect(sheet.getByRole('option',{name:'平台已出票待核實'})).toBeVisible()
  expect(officeView).toHaveBeenCalledTimes(1)
})
it.each(['verifiedIssued','voided'] as const)('verifies the exact original order and sends only a checked decision: %s', async outcome=>{
  const data=roster()
  const version=crypto.randomUUID()
  data.officeCases={[code]:{kind:'order',version,outcome:'issued',recordedAt:new Date().toISOString(),followAt:event.endsAt}}
  const {officeView}=await desk(data)
  await click('查原訂單')
  await screen.findByRole('dialog')
  expect(screen.queryByRole('option',{name:'已付款待出票'})).toBeNull()
  const choose=(outcome:string)=>fireEvent.change(screen.getByLabelText('本次結果'),{target:{value:outcome}})
  choose(outcome==='verifiedIssued'?'voided':'verifiedIssued')
  fireEvent.click(screen.getByRole('checkbox'))
  choose(outcome)
  expect(screen.queryByLabelText('下次追蹤（台灣時間）')).toBeNull()
  const issued=outcome==='verifiedIssued'
  const submit=screen.getByRole('button',{name:issued?'確認核實已出票':'確認解除原交辦'})
  expect(submit).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox'))
  officeView.mockResolvedValueOnce({...data,officeCases:{},rows:[person(code,undefined,issued?'已出票，需追蹤':'待補件')]})
  fireEvent.click(submit)
  await screen.findByText(issued?/已核實出票，請繼續追蹤/:/已解除原交辦，未執行/)
  expect(officeView.mock.calls[1][0].followUp).toEqual({code,version,outcome,confirmed:true})
  expect(officeView.mock.calls[1][0]).not.toHaveProperty('booking')
})
it('hides both decisions without document permission and never uses a ticket batch for known payment', async()=>{
  const data=roster([person(code,undefined,'已交辦')])
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID(),outcome:'paid',recordedAt:new Date().toISOString(),followAt:event.endsAt}}
  await desk(data,false)
  await click('查原訂單')
  await screen.findByRole('dialog')
  expect(screen.queryByText('核實出票')).toBeNull()
  expect(screen.queryByRole('optgroup')).toBeNull()
  expect(screen.queryByLabelText('本次結果')).toBeNull()
  expect(screen.getByText('請有文件權限的同工核實原訂單。')).toBeVisible()
})
it('limits an unverified order to contact reminders without document permission',async()=>{
  const data=roster()
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID()}}
  await desk(data,false)
  await click('查原訂單')
  await screen.findByRole('dialog')
  expect(screen.getByRole('option',{name:'等本人回覆'})).toBeVisible()
  expect(screen.queryByRole('option',{name:'已付款待出票'})).toBeNull()
  expect(screen.queryByRole('option',{name:'平台已出票待核實'})).toBeNull()
})
it.each([true,false])('leaves assignments read-only without an order case, legacy=%s',async legacy=>{
  const data=roster([person(code,undefined,'已交辦')])
  if(!legacy)data.officeCases={}
  await desk(data)
  await click('查看詳情')
  await screen.findByRole('dialog')
  expect(screen.queryByText('儲存本次結果')).toBeNull()
  expect(screen.queryByText('核實出票')).toBeNull()
  expect(screen.queryByText('查證未購票')).toBeNull()
  expect(screen.getByText('此筆交辦目前僅供查看，請其他有權同工核實原訂單。')).toBeVisible()
})
it('refuses a stale decision and hides the original ticket actions even on an unchanged passport', async()=>{
  const data=roster([person(code,undefined,'已交辦')])
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID(),outcome:'paid',recordedAt:new Date().toISOString(),followAt:event.endsAt}}
  const {officeView}=await desk(data)
  await click('查原訂單')
  await screen.findByRole('dialog')
  expect(screen.queryByText('核實出票')).toBeNull()
  expect(screen.queryByText('查證未購票')).toBeNull()
  fireEvent.change(screen.getByLabelText('本次結果'),{target:{value:'verifiedIssued'}})
  fireEvent.click(screen.getByRole('checkbox'))
  officeView.mockResolvedValueOnce(data)
  await click('確認核實已出票')
  await screen.findByText(/無法確認儲存結果/)
  expect(screen.getByRole('button',{name:'查詢工作名單'})).toBeEnabled()
})
it('keeps full ticket data out of the menu and returns to the roster after a stale ticket command', async()=>{
  const data=roster([person(code,undefined,'已交辦')])
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID()}}
  const {officeView}=await desk(data)
  fireEvent.click(screen.getByText('更多'))
  await click('代訂機票表')
  await click('查原訂單')
  await screen.findByRole('dialog')
  expect(officeView).toHaveBeenCalledTimes(1)
  officeView.mockResolvedValueOnce({...data,officeCases:undefined,view:'tickets',headers:headers.slice(0,13),rows:[[code,'合成同名',...Array(10).fill('-'),'已交辦']]})
  await click('核實出票')
  officeView.mockRejectedValueOnce({status:409})
  await click('確認已出票')
  await screen.findByText(/未能確認訂票狀態，請查詢工作名單/)
  expect(screen.getByRole('button',{name:'查詢工作名單'})).toBeEnabled()
  expect(officeView).toHaveBeenCalledTimes(3)
})
it('requires explicit verification before ending an unpaid assignment',async()=>{
  const data=roster()
  data.officeCases={[code]:{kind:'order',version:crypto.randomUUID()}}
  const {officeView}=await desk(data)
  await click('查原訂單')
  await screen.findByRole('dialog')
  expect(screen.getByText('儲存本次結果')).toBeVisible()
  await click('查證未購票')
  const close=await screen.findByRole('button',{name:'確認結束本次交辦'})
  expect(close).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox'))
  expect(close).toBeEnabled()
  fireEvent.click(close)
  await waitFor(()=>expect(officeView).toHaveBeenCalledTimes(2))
  expect(officeView.mock.calls[1][0]).toMatchObject({view:'roster',booking:{code,action:'close',batchId:data.batchId}})
})

function ticketData(){
  const data=roster([person(code,undefined,'已核對')])
  data.rows[0].splice(7,4,'合成手機','test@example.invalid','測試性別','合成生日')
  const ticket=[code,'合成同名','合成姓','合成名','合成生日','測試性別','合成國籍','合成護照甲','核發地','合成效期','合成手機','test@example.invalid','可訂票']
  const batch={...data,view:'tickets',headers:['報名編號','中文姓名','護照英文姓','護照英文名','生日','性別','國籍','護照號碼','核發國','護照效期','聯絡手機','Email','訂票狀態'],
    rows:[ticket,ticket.map((v,i)=>i===0?'AAAAAAAA-02':i===7?'合成護照乙':v)]}
  return {data,batch}
}
it('reveals only a verified, explicitly chosen ticket and discards it when hidden',async()=>{
  const {data,batch}=ticketData()
  const {officeView}=await desk(data)
  officeView.mockResolvedValueOnce(batch)
  await click('交辦')
  await screen.findByLabelText('交辦對象')
  expect(screen.queryByText(/合成護照/)).toBeNull()
  await click('查看此人訂票資料')
  expect(await screen.findByText('合成護照甲')).toBeVisible()
  expect(screen.queryByText('合成護照乙')).toBeNull()
  await click('隱藏訂票資料')
  expect(screen.queryByText(/合成護照/)).toBeNull()
  await click('查看此人訂票資料')
  await screen.findByText('合成護照甲')
  fireEvent(window,new Event('pagehide'))
  expect(screen.queryByText(/合成護照/)).toBeNull()
  expect(screen.queryByLabelText('交辦對象')).toBeNull()
})

it.each([false,true])('sends only an explicitly reviewed updated ticket through the published client, changed=%s',async changed=>{
  const {data,batch}=ticketData()
  if(changed)data.deliveryChanged=[code]
  batch.batchId=crypto.randomUUID()
  const {officeView}=await desk(data)
  const requests:unknown[]=[]
  const client=createRegistrationWindowsClient({
    baseUrl:location.origin,getAccessToken:async()=>'synthetic',refreshAfterUnauthorized:async()=>null,
    async fetcher(input){
      const request=input as Request
      expect(new URL(request.url).pathname).toBe('/api/admin/operations/registrations/windows/office-view')
      requests.push(await request.json())
      return Response.json(requests.length===1?batch:{...batch,rows:[[code,'合成同名',...Array(10).fill(''),'已交辦']]})
    }
  }).admin
  officeView.mockImplementation(client.officeView)
  await click(changed?'核對新版再交辦':'交辦')
  fireEvent.change(await screen.findByLabelText('交辦對象'),{target:{value:'合成經辦'}})
  const assign=screen.getByRole('button',{name:'確認交辦'})
  if(changed){
    expect(screen.queryByLabelText(/依 Excel 交辦/)).toBeNull()
    expect(assign).toBeDisabled()
    expect(screen.queryByRole('checkbox')).toBeNull()
    await click('查看此人訂票資料')
    const prompt=await screen.findByRole('checkbox',{name:/已停用舊檔/})
    expect(screen.getByText('合成護照甲')).toBeVisible()
    expect(screen.queryByText('合成護照乙')).toBeNull()
    expect(assign).toBeDisabled()
    fireEvent.click(prompt)
    expect(assign).toBeEnabled()
    await click('隱藏訂票資料')
    expect(assign).toBeDisabled()
    await click('查看此人訂票資料')
    fireEvent.click(await screen.findByRole('checkbox'))
  }
  expect(assign).toBeEnabled()
  fireEvent.click(assign)
  await screen.findByText(/已更新這位參加者的訂票紀錄/)
  expect(requests).toHaveLength(2)
  expect(requests[1]).toMatchObject({view:'tickets',booking:{code,action:'assign',recipient:'合成經辦',batchId:batch.batchId}})
  if(changed)expect(requests[1]).toHaveProperty('booking.confirmUpdated',true)
  else expect(requests[1]).not.toHaveProperty('booking.confirmUpdated')
})
it('does not open a changed ticket when an assignment has since been made',async()=>{
  const {data,batch}=ticketData()
  data.deliveryChanged=[code]
  batch.rows[0][12]='已交辦'
  const {officeView}=await desk(data)
  officeView.mockResolvedValueOnce(batch)
  await click('核對新版再交辦')
  await screen.findByText(/未能確認訂票狀態/)
  expect(screen.queryByText('查看此人訂票資料')).toBeNull()
  expect(screen.queryByRole('button',{name:'確認交辦'})).toBeNull()
})
it.each(['duplicate','identity','version','expired','layout','status'])('discards a mismatched ticket without showing protected fields: %s',async reason=>{
  const {data,batch}=ticketData()
  if(reason==='duplicate')batch.rows[1][0]=code
  if(reason==='identity')batch.rows[0][10]='異動手機'
  if(reason==='version')batch.eventVersion=crypto.randomUUID()
  if(reason==='expired')batch.until=new Date(Date.now()-100).toISOString()
  if(reason==='layout')batch.headers[7]='未知欄位'
  if(reason==='status')batch.rows[0][12]='已交辦'
  const {officeView}=await desk(data)
  officeView.mockResolvedValueOnce(batch)
  await click('交辦')
  await screen.findByText(/未能確認訂票狀態，請查詢工作名單/)
  expect(screen.queryByText('查看此人訂票資料')).toBeNull()
  expect(screen.queryByText(/合成護照/)).toBeNull()
  expect(screen.queryByLabelText('交辦對象')).toBeNull()
})

it.each([false,true])('binds contact to one version and reconciles the returned roster, stale=%s',async stale=>{
  const data=roster([person(code,'從海外飛行（請洽辦公室）','不適用')])
  const version=crypto.randomUUID()
  data.officeCases={[code]:{kind:'contact',version}}
  const {officeView,challenge}=await desk(data)
  await click('聯絡確認')
  fireEvent.change(await screen.findByLabelText('本次結果'),{target:{value:'independent'}})
  officeView.mockResolvedValueOnce({...data,officeCases:{[code]:{kind:'contact',version:stale?version:crypto.randomUUID(),outcome:'independent',recordedAt:new Date().toISOString()}}})
  await click('儲存本次結果')
  await screen.findByText(stale?/無法確認儲存結果/:/已儲存本次結果/)
  expect(officeView).toHaveBeenCalledTimes(2)
  expect(challenge).toHaveBeenCalledTimes(2)
  expect(officeView.mock.calls[1][0]).toMatchObject({view:'roster',followUp:{code,version,outcome:'independent'}})
  expect(officeView.mock.calls[1][0]).not.toHaveProperty('booking')
  expect(screen.queryByText('待聯絡')).toBeNull()
  if (!stale) expect(screen.getByText('已確認自行安排')).toBeVisible()
})

it('matches an exact current group across pages and keeps a pending target separate',async()=>{
  const groupId='f1234567-1000-4000-8000-000000000000'
  const other='f1234567-2000-4000-8000-000000000000'
  const data=roster(Array.from({length:21},(_,i)=>person('A'+String(i).padStart(7,'0')+'-01')))
  data.stays=Object.fromEntries(data.rows.map(([id],i)=>[id,{entryId:crypto.randomUUID(),choice:'friends',groupId:i===0||i===20?groupId:other,
    ...(i===1?{pending:{choice:'friends',groupId}}:{})}]))
  render(<AnnualOffice table={data} globalAdmin={false} documents={false} verify={apply=>apply()} original={vi.fn()} hide={vi.fn()} resolve={vi.fn()} reviewRooms={vi.fn()}/>)
  await click('住宿')
  await click('F1234567-1')
  expect(screen.getByText('A0000020-01')).toBeVisible()
  expect(screen.queryByText('A0000001-01')).toBeNull()
  expect(screen.getAllByText('合成同名')).toHaveLength(2)
  expect(document.body.textContent?.toLowerCase()).not.toContain(groupId)
})

it('shows selected night eligibility for an entire group even when searching for just one person',async()=>{
  const data=roster([person(code),person('AAAAAAAA-02')])
  data.rows[1][2]='取消待審'
  const groupId=crypto.randomUUID()
  const rooms=vi.fn().mockResolvedValue({revision:crypto.randomUUID(),locked:false,night:'2027-05-18',rooms:[],
    people:data.rows.map(([id],i)=>({groupId,code:id,vacancy:false,eligible:i===0}))})
  render(<AnnualRooms event={event} api={{rooms} as unknown as WindowProps['api']} table={data} reload={vi.fn()}/>)
  fireEvent.change(screen.getByLabelText(/住宿日期/),{target:{value:'2027-05-18'}})
  await click('查詢房況')
  fireEvent.change(await screen.findByLabelText('搜尋姓名、編號、房號或組別'),{target:{value:code}})
  fireEvent.change(screen.getByLabelText('同住人員'),{target:{value:code}})
  expect(screen.getByText(/AAAAAAAA-02 · 取消待審/)).toBeVisible()
  expect(screen.queryByText('正式配房')).toBeNull()
  expect(rooms).toHaveBeenCalledTimes(1)
})

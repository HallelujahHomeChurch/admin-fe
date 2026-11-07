import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {beforeEach, expect, it, vi} from 'vitest'
import {MemoryRouter} from 'react-router-dom'
import {useAuth} from '../auth/auth-context'
import {LocaleProvider} from '../preferences/locale-context'
import {RecordingWatermarkLookup} from './RecordingWatermarkLookup'

vi.mock('../auth/auth-context', () => ({useAuth:vi.fn()}))
const lookup = vi.fn(), getUser = vi.fn()
const recordingId = '00000000-0000-4000-8000-000000000001'
const result = {receiptId:'receipt',recordingId,packageId:'package',userId:'member-uuid',issuedAt:'2026-10-05T00:00:00Z',expiresAt:'2027-10-05T00:00:00Z'}
function auth(permissions = ['cms:recordings:investigate']) {
  vi.mocked(useAuth).mockReturnValue({cmsApi:{lookupRecordingWatermark:lookup},api:{getUser},profile:{id:'actor',permissions}} as never)
}
function view() {return <MemoryRouter initialEntries={[`/content/recordings/investigations?recordingId=${recordingId}`]}><LocaleProvider><RecordingWatermarkLookup/></LocaleProvider></MemoryRouter>}
beforeEach(() => {
  document.cookie='hhc_admin_locale=zh-Hant; path=/'
  lookup.mockReset().mockResolvedValue(result)
  getUser.mockReset().mockResolvedValue({id:'member-uuid',nickname:'會員甲',email:'member@example.test'})
  auth()
})
it('submits an exact code without exposing identity links to an investigator-only account', async () => {
  render(view())
  fireEvent.change(screen.getByLabelText('浮水印碼'),{target:{value:'01234-ABCDE'}})
  fireEvent.click(screen.getByRole('button',{name:'查核'}))
  expect(await screen.findByText('member-uuid')).toBeVisible()
  expect(lookup).toHaveBeenCalledWith({recordingId,code:'01234-ABCDE'},expect.any(AbortSignal))
  expect(getUser).not.toHaveBeenCalled()
  expect(screen.queryByRole('link',{name:'帳號詳情'})).not.toBeInTheDocument()
  expect(screen.getByText('核發紀錄不等同外流者證明。')).toBeVisible()
  lookup.mockRejectedValueOnce({status:404})
  fireEvent.click(screen.getByRole('button',{name:'查核'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('查無有效核發紀錄')
  expect(screen.queryByText('member-uuid')).not.toBeInTheDocument()
})
it('keeps legacy codes out of exact lookup', () => {
  render(view())
  fireEvent.change(screen.getByLabelText('浮水印碼'),{target:{value:'DEADBEEF'}})
  fireEvent.click(screen.getByRole('button',{name:'查核'}))
  expect(screen.getByRole('alert')).toHaveTextContent('舊版八碼')
  expect(lookup).not.toHaveBeenCalled()
})
it('uses existing account reads only with users:read', async () => {
  auth(['cms:recordings:investigate','users:read'])
  render(view())
  fireEvent.change(screen.getByLabelText('浮水印碼'),{target:{value:'01234ABCDE'}})
  fireEvent.click(screen.getByRole('button',{name:'查核'}))
  await waitFor(() => expect(screen.getByText('會員甲')).toBeVisible())
  expect(screen.getByRole('link',{name:'帳號詳情'})).toHaveAttribute('href','/users/member-uuid')
})
it('does not render lookup controls with only editing or weekly investigation permissions', () => {
  auth(['cms:recordings:write','cms:bulletins:investigate'])
  render(view())
  expect(screen.queryByRole('button',{name:'查核'})).not.toBeInTheDocument()
})


it('clears a prior account result and code when another investigator becomes active',async()=>{
 auth(['cms:recordings:investigate','users:read']);const ui=render(view());fireEvent.change(screen.getByLabelText('浮水印碼'),{target:{value:'01234ABCDE'}});fireEvent.click(screen.getByRole('button',{name:'查核'}));await screen.findByText('會員甲');
 vi.mocked(useAuth).mockReturnValue({cmsApi:{lookupRecordingWatermark:lookup},api:{getUser},profile:{id:'actor-B',permissions:['cms:recordings:investigate','users:read']}} as never);ui.rerender(view());
 expect(screen.queryByText('member-uuid')).toBeNull();expect(screen.queryByText('會員甲')).toBeNull();expect(screen.getByLabelText('浮水印碼')).toHaveValue('');
});

it('aborts a previous investigator lookup and ignores its late receipt',async()=>{
 let finish!:(value:typeof result)=>void;lookup.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}));const ui=render(view());fireEvent.change(screen.getByLabelText('浮水印碼'),{target:{value:'01234ABCDE'}});fireEvent.click(screen.getByRole('button',{name:'查核'}));const signal=lookup.mock.calls[0][1] as AbortSignal;
 vi.mocked(useAuth).mockReturnValue({cmsApi:{lookupRecordingWatermark:lookup},api:{getUser},profile:{id:'actor-B',permissions:['cms:recordings:investigate']}} as never);ui.rerender(view());expect(signal.aborted).toBe(true);
 await act(async()=>finish(result));expect(screen.queryByText('member-uuid')).toBeNull();expect(getUser).not.toHaveBeenCalled();
});

it.each([[403,'無法執行查核'],[429,'查核過於頻繁'],[503,'查核暫時無法使用']] as const)('classifies a synthetic %i lookup failure without exposing a receipt',async(status,message)=>{
 lookup.mockRejectedValueOnce({status});render(view());fireEvent.change(screen.getByLabelText('浮水印碼'),{target:{value:'01234ABCDE'}});fireEvent.click(screen.getByRole('button',{name:'查核'}));expect(await screen.findByRole('alert')).toHaveTextContent(message);expect(screen.queryByText('member-uuid')).toBeNull();expect(getUser).not.toHaveBeenCalled();
});

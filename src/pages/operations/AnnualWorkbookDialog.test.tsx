import {useState} from 'react'
import {act, render, screen, waitFor, within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {expect, it, vi} from 'vitest'
import {AnnualWorkbookDialog, type AnnualWorkbookPort, type AnnualWorkbookStatus} from './AnnualWorkbookDialog'
import {AnnualWorkbookActionError} from './annual-workbook-api'

const sheet = 'https://docs.google.com/spreadsheets/d/test_123/edit'
const connected: AnnualWorkbookStatus = {
  state:'connected',canManage:true,sheetUrl:sheet,lastCheckedAt:'2026-12-29T01:00:00Z',lastSyncedAt:'2026-12-29T01:00:00Z',count:24,
}

function mount(workbook?: AnnualWorkbookPort) {
  function Example() {
    const [open,setOpen] = useState(false)
    return <>
      <input aria-label="姓名" defaultValue="搜尋中"/>
      <button onClick={()=>setOpen(true)}>匯出名單</button>
      {open && <AnnualWorkbookDialog workbook={workbook} close={()=>setOpen(false)}/>}
    </>
  }
  const page = render(<Example/>)
  const trigger = screen.getByRole('button',{name:'匯出名單'})
  return {...page,trigger,open:()=>userEvent.click(trigger)}
}

it('downloads the full working roster independently and restores the unchanged table input and focus', async()=>{
  const download=vi.fn().mockResolvedValue(undefined)
  const page=mount({download})
  await page.open()
  const dialog=within(await screen.findByRole('dialog',{name:'匯出名單'}))
  expect(dialog.queryByText(/年會工作名冊|不套用目前篩選|原有票務資料匯出|每五分鐘/)).toBeNull()
  expect(dialog.getAllByRole('button',{name:/下載.*Excel/})).toHaveLength(1)
  expect(dialog.getByText('目前無法使用 Google 試算表同步。')).toBeVisible()
  await userEvent.click(dialog.getByRole('button',{name:'下載 Excel'}))
  expect(download).toHaveBeenCalledOnce()
  await userEvent.click(dialog.getByRole('button',{name:'關閉'}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByLabelText('姓名')).toHaveValue('搜尋中')
  await waitFor(()=>expect(page.trigger).toHaveFocus())
})

it('shows a single disabled Excel operation if the download is unavailable', async()=>{
  const page=mount(undefined)
  await page.open()
  expect(screen.getByRole('button',{name:'下載 Excel'})).toBeDisabled()
  expect(screen.queryByText(/原有票務資料匯出|下載原有 Excel/)).toBeNull()
})

it('starts Google authorization on the first click and never offers choosing an arbitrary existing document', async()=>{
  const beginCreate=vi.fn().mockResolvedValue(undefined)
  const getStatus=vi.fn().mockResolvedValueOnce({state:'unlinked',canManage:true}).mockResolvedValue(connected)
  const page=mount({getStatus,beginCreate})
  await page.open()
  await userEvent.click(await screen.findByRole('button',{name:'建立 Google 試算表'}))
  expect(beginCreate).toHaveBeenCalledOnce()
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(screen.queryByRole('textbox')).toBeNull()
  await waitFor(()=>expect(screen.getByRole('link',{name:'開啟試算表'})).toHaveAttribute('href',sheet))
  expect(beginCreate).toHaveBeenCalledOnce()
  expect(screen.queryByRole('button',{name:'建立 Google 試算表'})).toBeNull()
})

it('lets staff cancel an authorization that survived returning from the provider',async()=>{
  let pending=true
  const cancelAuthorization=vi.fn(()=>{pending=false})
  const beginCreate=vi.fn().mockResolvedValue(undefined)
  const getStatus=vi.fn().mockResolvedValue({state:'unlinked',canManage:true})
  await mount({getStatus,beginCreate,authorizationPending:()=>pending,cancelAuthorization}).open()
  await screen.findByText('尚未連結')
  expect(screen.queryByRole('button',{name:'建立 Google 試算表'})).toBeNull()
  await userEvent.click(screen.getByRole('button',{name:'取消 Google 授權'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'建立 Google 試算表'})).toBeEnabled())
  expect(cancelAuthorization).toHaveBeenCalledOnce()
  expect(getStatus).toHaveBeenCalledTimes(2)
})

it('shows authoritative sync status, preserves the existing spreadsheet, and confirms stopping and replacement', async()=>{
  const syncNow=vi.fn().mockResolvedValue(undefined)
  const stop=vi.fn().mockResolvedValue(undefined)
  const rebuild=vi.fn().mockResolvedValue(undefined)
  const reauthorize=vi.fn().mockResolvedValue(undefined)
  const getStatus=vi.fn().mockResolvedValueOnce(connected)
    .mockResolvedValueOnce({...connected,count:25})
    .mockResolvedValueOnce({...connected,state:'stopped',count:25})
    .mockResolvedValueOnce({...connected,state:'missing',sheetUrl:undefined})
    .mockResolvedValue({...connected,sheetUrl:'https://docs.google.com/spreadsheets/d/new_123/edit'})
  const page=mount({getStatus,syncNow,stop,rebuild,reauthorize})
  await page.open()
  expect(await screen.findByText('24')).toBeVisible()
  expect(screen.getByText('已連結')).toBeVisible()
  expect(screen.queryByText(/每五分鐘檢查異動|最後檢查時間/)).toBeNull()
  expect(screen.getByText('最後同步成功時間')).toBeVisible()
  await userEvent.click(screen.getByRole('button',{name:'立即同步'}))
  expect(await screen.findByText('25')).toBeVisible()
  expect(syncNow).toHaveBeenCalledOnce()
  expect(screen.getByRole('link',{name:'開啟試算表'})).toHaveAttribute('href',sheet)
  await userEvent.click(screen.getByRole('button',{name:'停止同步'}))
  let confirm=within(await screen.findByRole('alertdialog'))
  expect(stop).not.toHaveBeenCalled()
  await userEvent.click(confirm.getByRole('button',{name:'確認'}))
  await screen.findByText('已停止同步')
  expect(stop).toHaveBeenCalledOnce()
  expect(screen.queryByRole('button',{name:'立即同步'})).toBeNull()
  await userEvent.click(screen.getByRole('button',{name:'重新授權'}))
  await screen.findByText('試算表已不存在')
  expect(reauthorize).toHaveBeenCalledOnce()
  expect(screen.queryByRole('link',{name:'開啟試算表'})).toBeNull()
  await userEvent.click(screen.getByRole('button',{name:'建立替代試算表'}))
  confirm=within(await screen.findByRole('alertdialog'))
  expect(rebuild).not.toHaveBeenCalled()
  await userEvent.click(confirm.getByRole('button',{name:'確認'}))
  await waitFor(()=>expect(screen.getByRole('link',{name:'開啟試算表'})).toHaveAttribute('href','https://docs.google.com/spreadsheets/d/new_123/edit'))
  expect(rebuild).toHaveBeenCalledOnce()
})

it('hides managing actions when access is denied and only opens a known Google spreadsheet destination', async()=>{
  const getStatus=vi.fn().mockResolvedValue({...connected,canManage:false,sheetUrl:'https://untrusted.example/spreadsheets/d/test_123/edit'})
  const page=mount({getStatus,beginCreate:vi.fn(),syncNow:vi.fn(),stop:vi.fn(),reauthorize:vi.fn(),rebuild:vi.fn()})
  await page.open()
  await screen.findByText('已連結')
  expect(screen.queryByRole('link',{name:'開啟試算表'})).toBeNull()
  for(const name of ['立即同步','停止同步','重新授權','建立 Google 試算表','建立替代試算表']){
    expect(screen.queryByRole('button',{name})).toBeNull()
  }
})

it('rechecks an uncertain operation before allowing retry and aborts an outstanding status read on close', async()=>{
  const getStatus=vi.fn().mockResolvedValueOnce(connected).mockRejectedValueOnce(Error('revoked'))
  const syncNow=vi.fn().mockRejectedValue(Error('timeout'))
  const page=mount({getStatus,syncNow})
  await page.open()
  await userEvent.click(await screen.findByRole('button',{name:'立即同步'}))
  expect(await screen.findByText('無法取得同步狀態，請重新查詢。')).toBeVisible()
  expect(screen.queryByRole('button',{name:'立即同步'})).toBeNull()
  expect(syncNow).toHaveBeenCalledOnce()
  getStatus.mockImplementationOnce(()=>new Promise(()=>{}))
  await userEvent.click(screen.getByRole('button',{name:'重新查詢同步狀態'}))
  await screen.findByText('讀取同步狀態中…')
  const signal=getStatus.mock.calls.at(-1)![0] as AbortSignal
  await userEvent.click(screen.getByRole('button',{name:'關閉'}))
  expect(signal.aborted).toBe(true)
})

it('keeps Excel available even when the cloud status read is hanging', async()=>{
  const getStatus=vi.fn((_signal:AbortSignal)=>new Promise<AnnualWorkbookStatus>(()=>{}))
  const download=vi.fn().mockResolvedValue(undefined)
  const page=mount({getStatus,download})
  await page.open()
  await screen.findByText('讀取同步狀態中…')
  const signal=getStatus.mock.calls[0][0]
  await userEvent.click(screen.getByRole('button',{name:'下載 Excel'}))
  expect(download).toHaveBeenCalledOnce()
  expect(signal.aborted).toBe(false)
})

it.each(['creating','error'] as const)('allows an authorized owner to stop a persisted %s binding without creating another file',async state=>{
  const page=mount({getStatus:vi.fn().mockResolvedValue({state,canManage:true}),beginCreate:vi.fn(),syncNow:vi.fn(),stop:vi.fn()})
  await page.open()
  expect(await screen.findByRole('button',{name:'停止同步'})).toBeVisible()
  expect(screen.queryByRole('button',{name:'建立 Google 試算表'})).toBeNull()
  if(state==='error')expect(screen.getByRole('button',{name:'立即同步'})).toBeVisible()
})

it('preserves the prior successful sync data while a sync is running and lets Excel download independently',async()=>{
  let finish!:()=>void
  const syncNow=vi.fn(()=>new Promise<void>(resolve=>{finish=resolve}))
  const getStatus=vi.fn().mockResolvedValueOnce(connected).mockResolvedValue({...connected,count:25})
  const download=vi.fn().mockResolvedValue(undefined)
  await mount({getStatus,syncNow,download}).open()
  await userEvent.click(await screen.findByRole('button',{name:'立即同步'}))
  expect(screen.getByText('24')).toBeVisible()
  expect(screen.getByRole('link',{name:'開啟試算表'})).toHaveAttribute('href',sheet)
  await userEvent.click(screen.getByRole('button',{name:'下載 Excel'}))
  expect(download).toHaveBeenCalledOnce()
  await act(async()=>finish())
  expect(await screen.findByText('25')).toBeVisible()
})

it('keeps a failed Google status visible after a successful Excel download',async()=>{
  const download=vi.fn().mockResolvedValue(undefined)
  await mount({getStatus:vi.fn().mockRejectedValue(Error()),download}).open()
  expect(await screen.findByText('無法取得同步狀態，請重新查詢。')).toBeVisible()
  await userEvent.click(screen.getByRole('button',{name:'下載 Excel'}))
  expect(download).toHaveBeenCalledOnce()
  expect(screen.getByText('無法取得同步狀態，請重新查詢。')).toBeVisible()
})


it.each(['popup-blocked','cancelled'] as const)('keeps Excel available after Google authorization %s',async reason=>{
  const download=vi.fn().mockResolvedValue(undefined)
  const beginCreate=vi.fn().mockRejectedValue(new AnnualWorkbookActionError(reason))
  await mount({download,beginCreate,getStatus:vi.fn().mockResolvedValue({state:'unlinked',canManage:true})}).open()
  await userEvent.click(await screen.findByRole('button',{name:'建立 Google 試算表'}))
  expect(await screen.findByRole('alert')).toHaveTextContent(reason==='cancelled'?'已取消 Google 授權。':'瀏覽器封鎖 Google 授權視窗')
  expect(screen.getByRole('button',{name:'建立 Google 試算表'})).toBeEnabled()
  await userEvent.click(screen.getByRole('button',{name:'下載 Excel'}))
  expect(download).toHaveBeenCalledOnce()
})

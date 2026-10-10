import {act,render,screen,waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {beforeEach,expect,it,vi} from 'vitest'
import {useAuth} from '../../auth/auth-context'
import {CmsApiError} from '../../lib/cms-api'
import {LocaleProvider,useLocale} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {BulletinTemplateSettings} from './BulletinTemplateSettings'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const values={visionMission:'遍地華人興起、福音傳到地極',visionFellowship:'共同生活、愛與成全、恩膏傳承',visionCommitment:'宣教主導、靈恩神學、團隊事奉、門徒訓練'}
const current={version:7,...values}
const old={version:3,...values,visionMission:'歷史設定',createdBy:'editor',createdAt:'2026-10-01T00:00:00Z'}
function setup(writable=true){
 const api={getBulletinTemplateSettings:vi.fn().mockResolvedValue(current),saveBulletinTemplateSettings:vi.fn().mockResolvedValue({...current,version:8}),listBulletinTemplateSettingsRevisions:vi.fn().mockResolvedValue([old])}
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:writable?['cms:bulletins:read','cms:bulletins:write']:['cms:bulletins:read']}} as unknown as ReturnType<typeof useAuth>)
 return api
}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('zh-Hant')})
async function open(){
 await userEvent.click(screen.getByRole('button',{name:'共用封面設定'}))
 const field=await screen.findByRole('textbox',{name:'異象使命'})
 await waitFor(()=>expect(field).toHaveValue(values.visionMission))
 return field
}

it('edits three recognizable values and saves only their current-version payload',async()=>{
 const api=setup()
 render(<LocaleProvider><BulletinTemplateSettings onDirtyChange={()=>{}} confirmDiscard={action=>action()}/></LocaleProvider>)
 expect(api.getBulletinTemplateSettings).not.toHaveBeenCalled()
 const field=await open()
 expect(screen.getByRole('textbox',{name:'團契行動'})).toHaveValue(values.visionFellowship)
 expect(screen.getByRole('textbox',{name:'堅持理想'})).toHaveValue(values.visionCommitment)
 await userEvent.clear(field);await userEvent.type(field,'新的異象')
 await userEvent.click(screen.getByRole('button',{name:'儲存設定'}))
 await waitFor(()=>expect(api.saveBulletinTemplateSettings).toHaveBeenCalledWith(7,{...values,visionMission:'新的異象'},expect.any(AbortSignal)))
})

it('preserves the unsaved form on CAS conflict and requests explicit discard before reload',async()=>{
 const api=setup();api.saveBulletinTemplateSettings.mockRejectedValue(new CmsApiError(412,'version_conflict','Changed'))
 const discard=vi.fn((action:()=>void,dirty?:boolean)=>{if(!dirty)action()})
 render(<LocaleProvider><BulletinTemplateSettings onDirtyChange={()=>{}} confirmDiscard={discard}/></LocaleProvider>)
 const field=await open();await userEvent.clear(field);await userEvent.type(field,'我的修改')
 await userEvent.click(screen.getByRole('button',{name:'儲存設定'}));await screen.findByRole('alert')
 expect(field).toHaveValue('我的修改')
 await userEvent.click(screen.getByRole('button',{name:'重新載入'}))
 expect(discard).toHaveBeenCalledWith(expect.any(Function),true)
 expect(api.getBulletinTemplateSettings).toHaveBeenCalledTimes(1)
 expect(api.saveBulletinTemplateSettings).toHaveBeenCalledTimes(1)
})

it('loads history lazily and stages its values without saving or changing current CAS',async()=>{
 const api=setup()
 render(<LocaleProvider><BulletinTemplateSettings onDirtyChange={()=>{}} confirmDiscard={action=>action()}/></LocaleProvider>)
 await open();expect(api.listBulletinTemplateSettingsRevisions).not.toHaveBeenCalled()
 await userEvent.click(screen.getByRole('button',{name:'版本紀錄'}))
 await userEvent.click(await screen.findByRole('button',{name:'套用版本 3'}))
 expect(screen.getByRole('textbox',{name:'異象使命'})).toHaveValue('歷史設定')
 expect(api.saveBulletinTemplateSettings).not.toHaveBeenCalled()
 await userEvent.click(screen.getByRole('button',{name:'儲存設定'}))
 await waitFor(()=>expect(api.saveBulletinTemplateSettings).toHaveBeenCalledWith(7,{...values,visionMission:'歷史設定'},expect.any(AbortSignal)))
})

it('allows read-only inspection without editable values or mutation controls',async()=>{
 const api=setup(false)
 render(<LocaleProvider><BulletinTemplateSettings onDirtyChange={()=>{}} confirmDiscard={action=>action()}/></LocaleProvider>)
 const field=await open();expect(field).toBeDisabled()
 expect(screen.queryByRole('button',{name:'儲存設定'})).not.toBeInTheDocument()
 await userEvent.click(screen.getByRole('button',{name:'版本紀錄'}));await screen.findByText('版本 3')
 expect(screen.queryByRole('button',{name:'套用版本 3'})).not.toBeInTheDocument()
 expect(api.saveBulletinTemplateSettings).not.toHaveBeenCalled()
})

it('retains dirty values across UI language changes and asks before closing',async()=>{
 setup();const dirty=vi.fn(),discard=vi.fn()
 let change:ReturnType<typeof useLocale>['setLocale']
 function Control(){change=useLocale().setLocale;return null}
 render(<LocaleProvider><Control/><BulletinTemplateSettings onDirtyChange={dirty} confirmDiscard={discard}/></LocaleProvider>)
 const field=await open();await userEvent.clear(field);await userEvent.type(field,'我的修改')
 await waitFor(()=>expect(dirty).toHaveBeenLastCalledWith(true,false))
 act(()=>change('en'))
 expect(screen.getByRole('textbox',{name:'Vision and mission'})).toHaveValue('我的修改')
 await userEvent.click(screen.getByRole('button',{name:'Cancel'}))
 expect(discard).toHaveBeenCalledWith(expect.any(Function),true)
})

it('retains the form if loading history fails',async()=>{
 const api=setup();api.listBulletinTemplateSettingsRevisions.mockRejectedValue(new TypeError('Offline'))
 render(<LocaleProvider><BulletinTemplateSettings onDirtyChange={()=>{}} confirmDiscard={action=>action()}/></LocaleProvider>)
 const field=await open();await userEvent.clear(field);await userEvent.type(field,'我的修改')
 await userEvent.click(screen.getByRole('button',{name:'版本紀錄'}));await screen.findByRole('alert')
 expect(field).toHaveValue('我的修改')
})

it('does not close or issue a second mutation while a save is pending',async()=>{
 const api=setup();let resolve!:(value:typeof current)=>void
 api.saveBulletinTemplateSettings.mockImplementation(()=>new Promise(done=>{resolve=done}))
 render(<LocaleProvider><BulletinTemplateSettings onDirtyChange={()=>{}} confirmDiscard={action=>action()}/></LocaleProvider>)
 const field=await open();await userEvent.clear(field);await userEvent.type(field,'我的修改')
 await userEvent.dblClick(screen.getByRole('button',{name:'儲存設定'}));await userEvent.keyboard('{Escape}')
 expect(screen.getByRole('dialog',{name:'共用封面設定'})).toBeInTheDocument()
 expect(api.saveBulletinTemplateSettings).toHaveBeenCalledTimes(1)
 await act(async()=>resolve({...current,version:8,visionMission:'我的修改'}))
})

it('aborts an old read and ignores its result after closing and reopening',async()=>{
 const api=setup();let resolve!:(value:typeof current)=>void
 api.getBulletinTemplateSettings.mockImplementationOnce(()=>new Promise(done=>{resolve=done})).mockResolvedValueOnce({...current,version:8,visionMission:'最新設定'})
 render(<LocaleProvider><BulletinTemplateSettings onDirtyChange={()=>{}} confirmDiscard={action=>action()}/></LocaleProvider>)
 await userEvent.click(screen.getByRole('button',{name:'共用封面設定'}))
 await userEvent.click(screen.getByRole('button',{name:'取消'}))
 expect(api.getBulletinTemplateSettings.mock.calls[0]![0].aborted).toBe(true)
 await userEvent.click(screen.getByRole('button',{name:'共用封面設定'}))
 await waitFor(()=>expect(screen.getByRole('textbox',{name:'異象使命'})).toHaveValue('最新設定'))
 await act(async()=>resolve(current))
 expect(screen.getByRole('textbox',{name:'異象使命'})).toHaveValue('最新設定')
})

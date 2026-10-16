import {act,render,screen,waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {MemoryRouter} from 'react-router-dom'
import {beforeEach,expect,it,vi} from 'vitest'
import type {BulletinLearningRule,BulletinLearningRuleDetail} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {CmsApiError} from '../../lib/cms-api'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {BulletinLearningRules} from './BulletinLearningRules'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const rule:BulletinLearningRule={signature:'a'.repeat(64),version:3,status:'active',kind:'testimony',title:'這條路上我們一起走',speaker:'講員',confirmedIssues:2,conflicted:false}
const detail:BulletinLearningRuleDetail={rule,revisions:[{version:3,status:'active',kind:'testimony',createdBy:'editor',createdAt:'2026-10-10T00:00:00Z'}],examples:[{issueId:'issue-1741',issueNumber:1741,documentId:'doc',revision:5,componentId:'section',sourcePage:2,kind:'testimony',createdBy:'editor',createdAt:'2026-10-10T00:00:00Z'}]}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('zh-Hant')})
function setup(value=rule,writable=true){
 const api={listBulletinLearningRules:vi.fn().mockResolvedValue({items:[value]}),getBulletinLearningRule:vi.fn().mockResolvedValue({...detail,rule:value}),setBulletinLearningRuleEnabled:vi.fn().mockResolvedValue({...value,status:'disabled',version:4})}
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:writable?['cms:bulletins:read','cms:bulletins:write']:['cms:bulletins:read']}} as unknown as ReturnType<typeof useAuth>)
 render(<MemoryRouter><LocaleProvider><BulletinLearningRules/></LocaleProvider></MemoryRouter>)
 return api
}
async function open(){await userEvent.click(screen.getByRole('button',{name:'分類學習紀錄'}));await userEvent.click(await screen.findByRole('button',{name:rule.title}));await screen.findByRole('heading',{name:'學習來源'})}

it('loads lazily and shows identifiable rule and immutable source evidence',async()=>{
 const api=setup();expect(api.listBulletinLearningRules).not.toHaveBeenCalled()
 await open()
 expect(api.getBulletinLearningRule).toHaveBeenCalledWith(rule.signature,expect.any(AbortSignal))
 expect(screen.getByRole('link',{name:'第 1741 期'})).toHaveAttribute('href','/content/bulletins/issue-1741')
 expect(screen.getByText('版本 5 · PDF 2')).toBeVisible()
 expect(screen.getByText('editor')).toBeVisible()
})
it('serializes explicit disable and does not close while its mutation is pending',async()=>{
 const api=setup();let resolve!:(value:BulletinLearningRule)=>void
 api.setBulletinLearningRuleEnabled.mockImplementation(()=>new Promise(done=>{resolve=done}))
 await open();await userEvent.dblClick(screen.getByRole('button',{name:'停用'}));await userEvent.keyboard('{Escape}')
 expect(api.setBulletinLearningRuleEnabled).toHaveBeenCalledTimes(1)
 expect(api.setBulletinLearningRuleEnabled).toHaveBeenCalledWith(rule.signature,3,false,expect.any(AbortSignal))
 expect(screen.getByRole('dialog')).toBeVisible()
 api.getBulletinLearningRule.mockResolvedValue({...detail,rule:{...rule,status:'disabled',version:4}})
 await act(async()=>resolve({...rule,status:'disabled',version:4}))
 await screen.findByRole('button',{name:'恢復自動套用'})
})
it('requires explicit reload after a stale decision without automatically retrying',async()=>{
 const api=setup();api.setBulletinLearningRuleEnabled.mockRejectedValue(new CmsApiError(412,'version_conflict','Changed'))
 await open();await userEvent.click(screen.getByRole('button',{name:'停用'}));await screen.findByRole('alert')
 expect(screen.getByRole('button',{name:'停用'})).toBeDisabled()
 expect(api.setBulletinLearningRuleEnabled).toHaveBeenCalledTimes(1)
 await userEvent.click(screen.getByRole('button',{name:'重新載入'}))
 await waitFor(()=>expect(api.getBulletinLearningRule).toHaveBeenCalledTimes(2))
 expect(api.setBulletinLearningRuleEnabled).toHaveBeenCalledTimes(1)
})
it.each([{...rule,status:'pending' as const,confirmedIssues:1},{...rule,status:'disabled' as const,conflicted:true}])('does not enable unverified or conflicting evidence',async value=>{
 const api=setup(value);await open()
 expect(screen.queryByRole('button',{name:'恢復自動套用'})).not.toBeInTheDocument()
 expect(api.setBulletinLearningRuleEnabled).not.toHaveBeenCalled()
})
it('allows read-only evidence inspection without mutation controls',async()=>{
 const api=setup(rule,false);await open()
 expect(screen.queryByRole('button',{name:'停用'})).not.toBeInTheDocument()
 expect(api.setBulletinLearningRuleEnabled).not.toHaveBeenCalled()
})
it('retains rows after a failed cursor request and allows retry',async()=>{
 const api=setup();api.listBulletinLearningRules.mockResolvedValueOnce({items:[rule],nextCursor:rule.signature}).mockRejectedValueOnce(new TypeError('Offline')).mockResolvedValue({items:[]})
 await userEvent.click(screen.getByRole('button',{name:'分類學習紀錄'}));await screen.findByRole('button',{name:rule.title})
 await userEvent.click(screen.getByRole('button',{name:'載入更多'}));await screen.findByRole('alert')
 expect(screen.getByRole('button',{name:rule.title})).toBeVisible()
 await userEvent.click(screen.getByRole('button',{name:'載入更多'}))
 await waitFor(()=>expect(api.listBulletinLearningRules).toHaveBeenLastCalledWith(rule.signature,expect.any(AbortSignal)))
})
it('aborts reads on close and does not display an obsolete detail after reopening',async()=>{
 const api=setup();let resolve!:(value:BulletinLearningRuleDetail)=>void
 api.getBulletinLearningRule.mockImplementationOnce(()=>new Promise(done=>{resolve=done}))
 await userEvent.click(screen.getByRole('button',{name:'分類學習紀錄'}));await userEvent.click(await screen.findByRole('button',{name:rule.title}))
 const signal=api.getBulletinLearningRule.mock.calls[0]![1]
 await userEvent.click(screen.getByRole('button',{name:'關閉'}));expect(signal?.aborted).toBe(true)
 await act(async()=>resolve(detail))
 await userEvent.click(screen.getByRole('button',{name:'分類學習紀錄'}));await screen.findByRole('button',{name:rule.title})
 expect(screen.queryByRole('heading',{name:'學習來源'})).not.toBeInTheDocument()
})

it('cannot skip page one after reopening and failing its initial read',async()=>{
 const api=setup()
 api.listBulletinLearningRules.mockResolvedValueOnce({items:[rule],nextCursor:rule.signature}).mockRejectedValueOnce(new TypeError('Offline')).mockResolvedValue({items:[rule],nextCursor:rule.signature})
 await userEvent.click(screen.getByRole('button',{name:'分類學習紀錄'}));await screen.findByRole('button',{name:'載入更多'})
 await userEvent.click(screen.getByRole('button',{name:'關閉'}))
 await userEvent.click(screen.getByRole('button',{name:'分類學習紀錄'}));await screen.findByRole('alert')
 expect(screen.queryByRole('button',{name:'載入更多'})).not.toBeInTheDocument()
 await userEvent.click(screen.getByRole('button',{name:'重新載入'}));await screen.findByRole('button',{name:'載入更多'})
 expect(api.listBulletinLearningRules).toHaveBeenLastCalledWith(undefined,expect.any(AbortSignal))
})

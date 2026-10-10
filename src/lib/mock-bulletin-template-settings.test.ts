import {expect,it} from 'vitest'
import {MockCmsApi} from './mock-cms-api'

const values={visionMission:'遍地華人興起、福音傳到地極',visionFellowship:'共同生活、愛與成全、恩膏傳承',visionCommitment:'宣教主導、靈恩神學、團隊事奉、門徒訓練'}
it('keeps immutable history and fences concurrent settings writes in the demo',async()=>{
 const api=new MockCmsApi()
 expect(await api.getBulletinTemplateSettings()).toEqual({version:1,...values})
 expect(await api.saveBulletinTemplateSettings(1,{...values,visionMission:'  新的設定  '})).toEqual({...values,visionMission:'新的設定',version:2})
 await expect(api.saveBulletinTemplateSettings(1,values)).rejects.toMatchObject({status:412,code:'version_conflict'})
 const history=await api.listBulletinTemplateSettingsRevisions()
 expect(history.map(value=>[value.version,value.visionMission])).toEqual([[2,'新的設定'],[1,values.visionMission]])
 history[0]!.visionMission='不能改動歷史'
 expect((await api.listBulletinTemplateSettingsRevisions())[0]!.visionMission).toBe('新的設定')
})
it.each(['','x'.repeat(65),'a\u2028b','a\u202eb'])('rejects invalid settings without adding a demo revision',async visionMission=>{
 const api=new MockCmsApi()
 await expect(api.saveBulletinTemplateSettings(1,{...values,visionMission})).rejects.toMatchObject({status:400})
 expect(await api.getBulletinTemplateSettings()).toEqual({version:1,...values})
 expect(await api.listBulletinTemplateSettingsRevisions()).toHaveLength(1)
})

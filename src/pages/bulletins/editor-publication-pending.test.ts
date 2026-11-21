import {describe,expect,it} from 'vitest'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {editorPublicationPending} from './online-content'
import {source,target} from './simplified-publication-fixtures'

const ready:OnlineBulletinState={
  ...source,local:target.local,layout:target.layout,publishedRevision:3,
  automation:{autoPublish:true,update:null,changeKind:'',summary:''},
}

describe('online editor publication polling',()=>{
  it('leaves a saved candidate actionable without an active release',()=>{
    expect(editorPublicationPending(ready)).toBe(false)
  })
  it('leaves the member edition editable during independent PDF publication',()=>{
    expect(editorPublicationPending({...ready,pdfStatus:'publishing',publishedRevision:ready.local!.revision})).toBe(false)
  })
  it('waits for a running online job even with an existing member edition',()=>{
    expect(editorPublicationPending({...ready,publishedRevision:ready.local!.revision,layout:{...ready.layout!,status:'validating'}})).toBe(true)
  })
  it('continues observing a legacy ready semantic update across the publication gap',()=>{
    expect(editorPublicationPending({...ready,automation:{...ready.automation!,update:{id:'update',status:'ready',attempts:1,errorCode:'',resultRevision:4}}})).toBe(true)
  })
  it('does not lock a newer local revision for an older ready update',()=>{
    const update={id:'update',status:'ready' as const,attempts:1,errorCode:'',resultRevision:2}
    expect(editorPublicationPending({...ready,automation:{...ready.automation!,update},layout:{...ready.layout!,resultRevision:ready.local!.revision}})).toBe(false)
    expect(editorPublicationPending({...ready,automation:{...ready.automation!,update},layout:{...ready.layout!,resultRevision:3}})).toBe(false)
    expect(editorPublicationPending({...ready,automation:{...ready.automation!,update},layout:{...ready.layout!,resultRevision:undefined}})).toBe(false)
  })
})

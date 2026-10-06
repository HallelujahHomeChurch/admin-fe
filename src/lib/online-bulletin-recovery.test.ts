import {beforeEach,describe,it,expect} from 'vitest'
import {readOnlineRecovery,writeOnlineRecovery,clearOnlineRecovery,syncOnlineRecoveryAccount,readComparisonRecovery,writeComparisonRecovery} from './online-bulletin-recovery'
import type {OnlineBulletinComparison} from '@hallelujahhomechurch/hhc-web-client'

const identity={accountId:'a',issueId:'i',series:'general' as const,contentLocale:'zh-Hant' as const,documentId:'d'}
describe('account-scoped online recovery',()=>{
  beforeEach(()=>localStorage.clear())
  it('keeps each language and document recovery independent',()=>{
    const scope={accountId:'a',issueId:'i',series:'general' as const,contentLocale:'zh-Hant' as const,documentId:'hant'}
    const record={...scope,revision:2,canonicalVersion:3,components:[],baseComponents:[]}
    const hans={...record,contentLocale:'zh-Hans' as const,documentId:'hans'}
    writeOnlineRecovery(record);writeOnlineRecovery(hans)
    expect(readOnlineRecovery(scope)).toEqual(record)
    expect(readOnlineRecovery(hans)).toEqual(hans)
    expect(readOnlineRecovery({...scope,documentId:'replacement'})).toBeNull()
    clearOnlineRecovery(hans,2)
    expect(readOnlineRecovery(scope)).toEqual(record)
    expect(readOnlineRecovery(hans)).toBeNull()
  })
  it('restores comparison choices only for exact inputs and the same account',()=>{
    const comparison:OnlineBulletinComparison={documentId:'d',version:3,canonicalVersion:4,baseRevision:1,localRevision:2,incomingRevision:3,units:[{componentId:'body',blockId:'',base:null,local:null,incoming:null,suggestion:'conflict'}]}
    const choices={'body:':{componentId:'body',blockId:'',choice:'local' as const}}
    expect(writeComparisonRecovery(identity,comparison,choices)).toBe(true)
    expect(readComparisonRecovery(identity,comparison)).toEqual(choices)
    expect(readComparisonRecovery({...identity,accountId:'b'},comparison)).toEqual({})
    expect(readComparisonRecovery(identity,{...comparison,version:4})).toEqual({})
    writeComparisonRecovery(identity,comparison,{'body:':{componentId:'body',blockId:'',choice:'manual',value:{} as never}})
    expect(readComparisonRecovery(identity,comparison)).toEqual({})
    syncOnlineRecoveryAccount(null)
    expect(localStorage.length).toBe(0)
  })
  it('keys the exact edition/base and purges on account switch and logout',()=>{
    const record={...identity,revision:2,canonicalVersion:3,components:[],baseComponents:[]}
    expect(writeOnlineRecovery(record)).toBe(true)
    expect(readOnlineRecovery(identity)).toEqual(record)
    expect(readOnlineRecovery({...identity,accountId:'b'})).toBeNull()
    syncOnlineRecoveryAccount('b')
    expect(readOnlineRecovery(identity)).toBeNull()
    writeOnlineRecovery({...record,accountId:'b'})
    syncOnlineRecoveryAccount(null)
    expect(localStorage.length).toBe(0)
  })
  it('only clears the matching base and never restores malformed storage',()=>{
    const record={...identity,revision:2,canonicalVersion:3,components:[],baseComponents:[]}
    writeOnlineRecovery(record)
    clearOnlineRecovery(identity,1)
    expect(readOnlineRecovery(identity)).not.toBeNull()
    clearOnlineRecovery(identity,2)
    expect(readOnlineRecovery(identity)).toBeNull()
    localStorage.setItem('hhc:online-recovery:a:i:general:zh-Hant:2','{"components":[{}]}')
    expect(readOnlineRecovery(identity)).toBeNull()
  })
})

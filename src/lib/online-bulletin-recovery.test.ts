import {beforeEach,describe,it,expect} from 'vitest'
import {readOnlineRecovery,writeOnlineRecovery,clearOnlineRecovery,syncOnlineRecoveryAccount} from './online-bulletin-recovery'

describe('account-scoped online recovery',()=>{
  beforeEach(()=>localStorage.clear())
  it('keys the exact edition/base and purges on account switch and logout',()=>{
    const record={accountId:'a',issueId:'i',series:'general' as const,contentLocale:'zh-Hant' as const,revision:2,canonicalVersion:3,components:[],baseComponents:[]}
    expect(writeOnlineRecovery(record)).toBe(true)
    expect(readOnlineRecovery('a','i')).toEqual(record)
    expect(readOnlineRecovery('b','i')).toBeNull()
    syncOnlineRecoveryAccount('b')
    expect(readOnlineRecovery('a','i')).toBeNull()
    writeOnlineRecovery({...record,accountId:'b'})
    syncOnlineRecoveryAccount(null)
    expect(localStorage.length).toBe(0)
  })
  it('only clears the matching base and never restores malformed storage',()=>{
    const record={accountId:'a',issueId:'i',series:'general' as const,contentLocale:'zh-Hant' as const,revision:2,canonicalVersion:3,components:[],baseComponents:[]}
    writeOnlineRecovery(record)
    clearOnlineRecovery('a','i',1)
    expect(readOnlineRecovery('a','i')).not.toBeNull()
    clearOnlineRecovery('a','i',2)
    expect(readOnlineRecovery('a','i')).toBeNull()
    localStorage.setItem('hhc:online-recovery:a:i:general:zh-Hant:2','{"components":[{}]}')
    expect(readOnlineRecovery('a','i')).toBeNull()
  })
})

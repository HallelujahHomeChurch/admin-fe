import {describe,it,expect} from 'vitest'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {automaticPublicationGate,acceptsPublicationSnapshot} from './bulletin-publication-gate'
const snapshot=(autoPublish:boolean,status='ready')=>({issueId:'i',series:'general',contentLocale:'zh-Hant',canonicalVersion:7,automation:{autoPublish,update:{status}}}) as OnlineBulletinState
const expected={issueId:'i',canonicalVersion:7}
describe('automatic publication authority',()=>{
  it.each(['queued','parsing','planning','validating','ready','failed','superseded'])('never releases true authority at %s',status=>expect(automaticPublicationGate(snapshot(true,status),expected)).not.toBeNull())
  it('unlocks only fresh exact-source false',()=>expect(automaticPublicationGate(snapshot(false),expected)).toBeNull())
  it.each([null,{...snapshot(false),issueId:'other'},{...snapshot(false),canonicalVersion:6},{...snapshot(false),contentLocale:'zh-Hans'},{...snapshot(false),automation:undefined}])('fails closed for absent or wrong source',value=>expect(automaticPublicationGate(value as OnlineBulletinState|null,expected)).toBe('checking'))
  it('retains the lock through errors and accepted upload before status catches up',()=>{
    expect(automaticPublicationGate(snapshot(false),expected,{refreshError:true})).toBe('checking')
    expect(automaticPublicationGate(snapshot(false),expected,{uploadPending:true})).toBe('checking')
    expect(automaticPublicationGate(snapshot(true,'failed'),expected)).toBe('attention')
  })
})

describe('saved-version snapshot admission',()=>{
 const current={...snapshot(false),version:3}
 it('rejects wrong selectors and either version moving backwards',()=>{
  for(const next of [{...current,issueId:'other'},{...current,series:'children'},{...current,contentLocale:'zh-Hans'},{...current,canonicalVersion:6},{...current,version:2}])expect(acceptsPublicationSnapshot(current,next as OnlineBulletinState,{issueId:'i',contentLocale:'zh-Hant'})).toBe(false)
  expect(acceptsPublicationSnapshot(current,{...current,version:4},{issueId:'i',contentLocale:'zh-Hant'})).toBe(true)
 })
})

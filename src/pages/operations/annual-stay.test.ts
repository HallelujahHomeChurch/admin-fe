import {currentRoomLabel,requestLabel,validRoom,roomLabel} from './office-rows'
import { expect,it } from 'vitest'
import { roomDecision,groupLabels,stayWait,officeReview,canRejectStay } from './annual-stay'

it('keeps invalid and unresolved joins out of approval while allowing rejections',()=>{
  const join={choice:'friends' as const,groupId:'abc'}
  expect(roomDecision({...join,invitationInvalid:true}).blocked).toBe(true)
  expect(roomDecision({...join,awaitingHost:true}).blocked).toBe(true)
  expect(roomDecision(join).blocked).toBe(false)
  expect(new Set([roomDecision(join),roomDecision({...join,create:true}),roomDecision({choice:'friends'})].map(s=>s.label)).size).toBe(3)
})
it('distinguishes overlapping original and requested group prefixes',()=>{
  const labels=groupLabels([{choice:'friends',groupId:'aaaaaaaa1',pending:{choice:'friends',groupId:'aaaaaaaa2'}}])
  expect(new Set(labels.values()).size).toBe(2)
})

it('renders the pending target in roster output without replacing current placement',()=>{
  expect(roomLabel({choice:'office',pending:{choice:'friends',create:true}})).toContain('建立新同房組')
  expect(validRoom({choice:'friends',create:true,invitationInvalid:true})).toBe(false)
  expect(validRoom({choice:'family',awaitingHost:true})).toBe(true)
  const revoked={choice:'friends',awaitingHost:true,invitationInvalid:true} as const
  expect(validRoom(revoked)).toBe(true)
  expect(validRoom(revoked,true)).toBe(false)
  expect(validRoom({choice:'office',awaitingHost:true})).toBe(false)
})

it('keeps a stale pending snapshot out of a fresh review and labels its actual intent',()=>{
  const tr=(v:string)=>v
  const label=currentRoomLabel({choice:'family',awaitingHost:true,pending:{choice:'friends',create:true}},tr)
  expect(label).toContain('等待配對')
  expect(label).not.toContain('建立新同房組')
  expect(requestLabel({choice:'friends'},tr)).toContain('稍後決定同住人')
  expect(requestLabel({choice:'friends',create:true},tr)).toContain('建立新同房組')
})

it('prioritizes an expired invitation over the earlier waiting state at the desk',()=>{
  const expired={choice:'friends',invitationExpired:true,awaitingHost:true} as const
  expect(validRoom(expired)).toBe(true)
  expect(validRoom(expired,true)).toBe(false)
  const label=currentRoomLabel(expired,s=>s)
  expect(label).toContain('已截止，未配對')
  expect(label).not.toContain('等待配對')
})

it.each([['host','等邀請人完成報名'],['self','等本人處理'],['verifying','已收到，系統核對中']] as const)('identifies a wait for %s without offering approval', (waitReason,label)=>{
  const pending={choice:'friends' as const,waitReason}
  expect(roomDecision(pending).blocked).toBe(true)
  expect(canRejectStay(pending)).toBe(waitReason==='host')
  expect(requestLabel(pending,v=>v)).toContain(label)
})

it('uses a legacy pending host flag without inferring office responsibility from a missing reason',()=>{
  const pending={choice:'friends',awaitingHost:true} as const
  expect(stayWait(pending)).toBe('等邀請人完成報名')
  expect(officeReview(pending)).toBe(false)
  expect(canRejectStay(pending)).toBe(true)
  expect(stayWait({})).toBe('已收到，待確認')
})

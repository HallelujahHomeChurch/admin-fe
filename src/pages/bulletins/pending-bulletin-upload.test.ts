import {beforeEach,describe,expect,it} from 'vitest'
import {discardUnavailableUpload,finishUnavailableUploadReset,loadPendingUpload,readPendingUpload,writePendingUpload,clearPendingUpload,type PendingBulletinUpload} from './pending-bulletin-upload'
const packet:PendingBulletinUpload={accountId:'a',issueId:'i',assetId:'asset',version:2,input:{series:'general',locale:'zh-Hant',title:'Weekly',subtitle:'',fileName:'weekly.pdf',mimeType:'application/pdf',sizeBytes:10,checksumSha256:'a'.repeat(64),autoPublish:true,notifySubscribers:false}}
beforeEach(()=>sessionStorage.clear())
describe('original automatic attachment packet',()=>{
 it('survives page remount scoped to actor and issue and preserves exact retry input',()=>{
  expect(writePendingUpload(packet)).toBe(true)
  expect(readPendingUpload('a','i')).toEqual(packet)
  expect(readPendingUpload('b','i')).toBeNull()
  expect(readPendingUpload('a','other')).toBeNull()
  expect(sessionStorage.getItem(sessionStorage.key(0)!)).not.toMatch(/accessToken|grant|fileBytes/i)
 })
 it('does not let a stale completion clear a newer original tuple',()=>{
  writePendingUpload({...packet,assetId:'new',version:3})
  clearPendingUpload(packet)
  expect(readPendingUpload('a','i')?.assetId).toBe('new')
 })
 it('refuses a packet whose escaped serialization cannot be restored',()=>{
  const oversized={...packet,accountId:'\u0001'.repeat(4096),issueId:'\u0001'.repeat(4096)}
  expect(writePendingUpload(oversized)).toBe(false)
  expect(sessionStorage.length).toBe(0)
 })
 it('only explicitly clears unusable data for the exact actor/issue and checks removal',()=>{
  writePendingUpload(packet)
  expect(discardUnavailableUpload('a','i')).toBe(false)
  const originalKey=sessionStorage.key(0)!
  sessionStorage.setItem(originalKey,'{broken')
  writePendingUpload({...packet,issueId:'other'})
  expect(discardUnavailableUpload('a','i')).toBe(true)
  expect(readPendingUpload('a','other')).not.toBeNull()
  expect(loadPendingUpload('a','i')).toEqual({kind:'unavailable'})
  expect(finishUnavailableUploadReset('a','i')).toBe(true)
  expect(loadPendingUpload('a','i')).toEqual({kind:'absent'})
 })
 it('rejects malformed untrusted stored packets',()=>{
  writePendingUpload(packet)
  const key=sessionStorage.key(0)!
  for(const value of [{...packet,version:'2'},{...packet,input:{...packet.input,autoPublish:false}},{...packet,input:{...packet.input,checksumSha256:'bad'}}]){
   sessionStorage.setItem(key,JSON.stringify(value));expect(readPendingUpload('a','i')).toBeNull();expect(loadPendingUpload('a','i')).toEqual({kind:'unavailable'})
  }
 })
})

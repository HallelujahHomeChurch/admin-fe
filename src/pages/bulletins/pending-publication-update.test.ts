import {beforeEach,expect,it} from 'vitest'
import {readPublicationUpdate,savePublicationUpdate,clearPublicationUpdate} from './pending-publication-update'
const command={accountId:'actor',issueId:'issue',version:4,key:'original-key',input:{commandToken:'a'.repeat(64),metadata:{issueNumber:1747,issueDate:'2026-11-15',title:'週報',subtitle:''}}}
beforeEach(()=>sessionStorage.clear())
it('retains the exact confirmed command across reload, scoped to account and issue',()=>{
 expect(savePublicationUpdate(command)).toBe(true)
 expect(readPublicationUpdate('actor','issue')).toEqual(command)
 expect(readPublicationUpdate('other','issue')).toBeNull()
 expect(readPublicationUpdate('actor','other')).toBeNull()
})
it('does not let a late response clear a newer command',()=>{
 savePublicationUpdate(command)
 clearPublicationUpdate({...command,key:'older'})
 expect(readPublicationUpdate('actor','issue')).toEqual(command)
 clearPublicationUpdate(command)
 expect(readPublicationUpdate('actor','issue')).toBeNull()
})
it('rejects invalid source versions before retaining a command',()=>{
 expect(savePublicationUpdate({...command,version:0})).toBe(false)
 expect(readPublicationUpdate('actor','issue')).toBeNull()
})

it('does not overwrite an unresolved or damaged request with a fresh command',()=>{
 expect(savePublicationUpdate(command)).toBe(true)
 expect(savePublicationUpdate({...command,key:'different'})).toBe(false)
 sessionStorage.setItem(sessionStorage.key(0)!,'{damaged')
 expect(savePublicationUpdate({...command,key:'different'})).toBe(false)
})

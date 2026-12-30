import {useEffectEvent, useLayoutEffect, useState} from 'react'
import {Button} from '@hallelujahhomechurch/ui'
import {useStaffCopy} from '../../preferences/staff-copy'
import {useOfficeCooldown} from './useOfficeCooldown'
import {officeViewLimit,useVisibleOffice} from './office-session'

export type Contact = {name:string;phone:string}
export type ReadContact = (target:{entryId:string;subjectId:string;revision:string},signal:AbortSignal)=>Promise<{contact:Contact|null;until:string}>

export function EmergencyContact({read,entryId,subjectId,revision}:{
  read:ReadContact;entryId:string;subjectId:string;revision:string
}){
  const tr=useStaffCopy()
  const visible=useVisibleOffice()
  const {waiting,stop}=useOfficeCooldown()
  const coolingDown=useEffectEvent(()=>waiting('roster'))
  const throttle=useEffectEvent((error:unknown)=>stop('roster',error))
  const [attempt,retry]=useState(0)
  const [contact,show]=useState<Contact|null>()
  const [failed,fail]=useState(false)
  useLayoutEffect(()=>{
    const controller=new AbortController()
    const {signal}=controller
    let timer:ReturnType<typeof setTimeout>
    show(undefined)
    fail(false)
    // Defer the single-use challenge until StrictMode has committed the drawer.
    timer=setTimeout(async()=>{
      if(!visible()||coolingDown())return fail(true)
      try{
        const result=await read({entryId,subjectId,revision},signal)
        if(signal.aborted||!visible())return
        const ttl=Date.parse(result.until)-Date.now()
        if(!(ttl>0&&ttl<=officeViewLimit))throw Error()
        show(result.contact)
        timer=setTimeout(()=>{show(undefined);fail(true)},ttl)
      }catch(error){
        if(signal.aborted)return
        throttle(error)
        fail(true)
      }
    },0)
    return ()=>{controller.abort();clearTimeout(timer)}
  },[read,entryId,subjectId,revision,attempt,visible])
  return contact ? <>
    <div><dt>{tr('緊急聯絡人')}</dt><dd>{contact.name}</dd></div>
    <div><dt>{tr('緊急聯絡電話')}</dt><dd>{contact.phone}</dd></div>
  </> : <div><dt>{tr('緊急聯絡人')}</dt><dd>{failed?
    <Button variant="ghost" isDisabled={!!waiting('roster')} onPress={()=>retry(n=>n+1)}>{tr('重查緊急聯絡人')}</Button>:
    tr(contact===null?'未提供':'讀取中…')}</dd></div>
}

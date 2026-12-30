import { Select } from '@hallelujahhomechurch/ui'
import { useState } from 'react'
import { useStaffCopy } from '../../preferences/staff-copy'

export type Group={family:string;home:string}
export function homes(groups:Group[]=[]){
  const names=groups.map(g=>g.home?.trim()).filter(Boolean)
  return [...new Set(names.length?names:groups.map(g=>g.family?.trim()).filter(Boolean))].sort()
}
export function affiliation(groups?:Group[]){
  return homes(groups).join('、')
}
export function minor(age?:number){
  return age!==undefined&&Number.isInteger(age)&&age>=0&&age<18?age+' 歲':''
}
export function useAffiliation(groups:(Group[]|undefined)[],verify:(fn:()=>void)=>void,reset:()=>void,initial?:{home:string}){
  const tr=useStaffCopy()
  const choices=[...new Set(groups.flatMap(homes))].sort()
  const [home,setHome]=useState(initial&&choices.includes(initial.home)?initial.home:'')
  return {
    clear:()=>setHome(''),home,active:!!home,
    matches:(items?:Group[])=>!home||homes(items).includes(home),
    fields:<Select hideLabel label={tr('家園')} selectedKey={home?'name:'+home:'all'}
      items={[{id:'all',label:tr('全部家園')},...choices.map(label=>({id:'name:'+label,label}))]}
      onSelectionChange={id=>verify(()=>{setHome(id.slice(5));reset()})}/>
  }
}

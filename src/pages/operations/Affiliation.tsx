import { Select } from '@hallelujahhomechurch/ui'
import { useState } from 'react'
import { useStaffCopy } from '../../preferences/staff-copy'

export type Group={family:string;home:string}
export function affiliation(groups:Group[]=[]){
  return groups.map(g=>[g.family,g.home].filter(Boolean).join('／')).filter(Boolean).join('、')
}
export function minor(age?:number){
  return age!==undefined&&Number.isInteger(age)&&age>=0&&age<18?age+' 歲':''
}
export function useAffiliation(groups:Group[],verify:(fn:()=>void)=>void,reset:()=>void,initial?:{family:string;home:string}){
  const tr=useStaffCopy()
  const [family,setFamily]=useState(initial?.family??'')
  const [home,setHome]=useState(initial?.home??'')
  function choices(names:string[]){
    return [...new Set(names.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-TW')).map(label=>({id:'name:'+label,label}))
  }
  function clear(){setFamily('');setHome('')}
  return {
    clear,family,home,active:!!family||!!home,
    matches:(items:Group[]=[])=>!family&&!home||items.some(g=>(!family||g.family===family)&&(!home||g.home===home)),
    fields:<>
      <Select hideLabel label={tr('家族')} selectedKey={family?'name:'+family:'all'}
        items={[{id:'all',label:tr('全部家族')},...choices(groups.map(g=>g.family))]}
        onSelectionChange={id=>verify(()=>{setFamily(id.slice(5));setHome('');reset()})}/>
      <Select hideLabel label={tr('家園')} selectedKey={home?'name:'+home:'all'}
        items={[{id:'all',label:tr('全部家園')},...choices(groups.filter(g=>!family||g.family===family).map(g=>g.home))]}
        onSelectionChange={id=>verify(()=>{setHome(id.slice(5));reset()})}/>
    </>
  }
}

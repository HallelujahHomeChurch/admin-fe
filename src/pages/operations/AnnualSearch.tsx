import { SlidersHorizontal, X } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useStaffCopy } from '../../preferences/staff-copy'
import { Button } from '@hallelujahhomechurch/ui'
import { OperationsSearch } from './OperationsSearch'
import './annual-search.css'

type SearchProps = {
  label:string
  placeholder:string
  value:string
  filtered?:boolean
  children?:ReactNode
  onValueChange:(value:string)=>void
}

export function AnnualSearch({filtered,children,onValueChange,...props}:SearchProps) {
  const tr=useStaffCopy()
  const [open,setOpen]=useState(false)
  const id=useId()
  return <>
    <div className="annual-find">
      <OperationsSearch {...props} onChange={onValueChange} clearLabel={tr('清除搜尋')}/>
      {filtered!==undefined&&<Button id={id+"-toggle"} variant="secondary" className="annual-refine" data-filtered={filtered}
        aria-label={tr(open?'收合篩選':'篩選與排序')} aria-controls={id} aria-expanded={open} onPress={()=>setOpen(!open)}>
        <SlidersHorizontal size={16} aria-hidden/><span className="annual-filter-label">{tr('篩選')}</span>
      </Button>}
    </div>
    {children&&(filtered===undefined?children:<div className="annual-filter-fields" id={id} hidden={!open} onKeyDown={e=>{
      if(e.key==='Escape'){e.stopPropagation();setOpen(false);document.getElementById(id+'-toggle')?.focus()}
    }}>{children}</div>)}
  </>
}

export function AppliedFilters({items,clear}:{items:[string,()=>void][];clear:()=>void}){
  const tr=useStaffCopy()
  if(!items.some(([text])=>text))return null
  return <div className="annual-applied">{items.map(([text,remove],i)=>text&&<button type="button" key={i} onClick={remove}>{text}<X size={14} aria-hidden/></button>)}
    <button type="button" onClick={clear}>{tr('清除條件')}</button></div>
}

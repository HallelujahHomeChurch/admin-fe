import { Button, Menu, Skeleton } from '@hallelujahhomechurch/ui'
import { Ellipsis, RefreshCw } from 'lucide-react'
import { useStaffCopy } from '../../preferences/staff-copy'

export type DeskAction={id:string;label:string;run:()=>void}

export function AnnualMore({items,disabled}:{items:DeskAction[];disabled?:boolean}){
  const tr=useStaffCopy()
  return <Menu label={tr('更多')} items={items} onAction={id=>items.find(item=>item.id===id)?.run()}
    trigger={<Button variant="ghost" isDisabled={disabled} aria-label={tr('更多')}><Ellipsis size={18} aria-hidden/></Button>}/>
}

export function AnnualRefresh({reload,disabled}:{reload:()=>void;disabled:boolean}){
  const tr=useStaffCopy()
  return <Button variant="ghost" isDisabled={disabled} onPress={reload} aria-label={tr('重新查詢')}><RefreshCw size={16} aria-hidden/></Button>
}

export function AnnualLoading(){
  const tr=useStaffCopy()
  return <Skeleton className="route-loading-skeleton annual-loading" label={tr('讀取中…')}/>
}

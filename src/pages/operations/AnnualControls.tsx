import { useContext } from 'react'
import { createPortal } from 'react-dom'
import { useAdminHeader } from '../../components/admin-header-context'
import { OfficeClock } from './office-session'
import { FeeReturn } from './fees/entry'
import { AnnualWorkspace } from './annual-context'
import { AnnualTabs } from './AnnualTabs'
import { Button, Menu, Skeleton } from '@hallelujahhomechurch/ui'
import { Ellipsis, LoaderCircle, RefreshCw } from 'lucide-react'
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

export function AnnualUpdating(){
  const tr=useStaffCopy()
  return <span role="status" aria-label={tr('名單更新中')} className="annual-updating"><LoaderCircle size={16} aria-hidden/></span>
}

export function AnnualCellLoading(){
  return <span aria-busy="true" className="annual-cell-loading"/>
}

export function AnnualLoading(){
  const tr=useStaffCopy()
  return <Skeleton className="route-loading-skeleton annual-loading" label={tr('讀取中…')}/>
}

// Keep only the tab strip while checks run. Titles, names and controls require fresh access.
export function AnnualReturn() {
  const header = useAdminHeader()
  const workspace = useContext(AnnualWorkspace)
  const tab = useContext(OfficeClock)?.navigation?.position.tab
  if (useContext(FeeReturn) || !tab || tab === '報名表單') return <AnnualLoading/>
  const nav = <AnnualTabs tab={tab} disabled/>
  const tabs = <div className="annual-header-tabs">{nav}</div>
  return <>
    {workspace.tabs ? nav : header?.center ? createPortal(tabs, header.center) : tabs}
    <AnnualLoading/>
  </>
}

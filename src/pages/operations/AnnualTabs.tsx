import { useContext } from 'react'
import { createPortal } from 'react-dom'
import { AnnualWorkspace } from './annual-context'
import './resource-workspace-nav.css'
import { useStaffCopy } from '../../preferences/staff-copy'
import type { DeskTab } from './fees/entry'
import './annual-office.css'
import { annualRoomManagement } from './annual-room-feature'

export function AnnualTabs({tab,choose,fees,disabled,rosterOnly}:{
  rosterOnly?:boolean
  tab:DeskTab|'費用'; choose?:(tab:Exclude<DeskTab,'報名表單'>)=>void; fees?:()=>void; edit?:()=>void; disabled?:boolean; studio?:boolean
}) {
  const tr=useStaffCopy()
  const {tabs}=useContext(AnnualWorkspace)
  const nav=<nav className="resource-workspace-nav annual-tabs" aria-label={tr('報名作業')}>
    {(['名單','訂票','住宿','費用'] as const).map(key=>{
      if(rosterOnly&&(key==='訂票'||key==='住宿'))return null
      const open=key==='費用'?fees:()=>choose?.(key)
      const isRoomDisabled=key==='住宿'&&!annualRoomManagement
      return (open||key===tab||isRoomDisabled) && <button key={key} disabled={!choose||disabled||isRoomDisabled}
        aria-current={tab===key?'page':undefined} onClick={isRoomDisabled?undefined:open}>{tr(key==='名單'?'總覽':key==='訂票'?'機票':key)}</button>
    })}
  </nav>
  return tabs?createPortal(nav,tabs):nav
}

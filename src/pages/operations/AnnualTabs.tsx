import './resource-workspace-nav.css'
import { useStaffCopy } from '../../preferences/staff-copy'
import type { DeskTab } from './fees/entry'
import './annual-office.css'
import { annualRoomManagement } from './annual-room-feature'

export function AnnualTabs({tab,choose,fees,edit,disabled}:{
  tab:DeskTab|'費用'; choose:(tab:Exclude<DeskTab,'報名表單'>)=>void; fees?:()=>void; edit?:()=>void; disabled?:boolean
}) {
  const tr=useStaffCopy()
  return <nav className="resource-workspace-nav" aria-label={tr('報名作業')}>
    {(['名單','訂票','住宿','費用','報名表單'] as const).map(key=>{
      const open=key==='費用'?fees:key==='報名表單'?edit:()=>choose(key)
      return (open||key===tab) && <button key={key} disabled={disabled||key==='住宿'&&!annualRoomManagement}
        aria-current={tab===key?'page':undefined} onClick={open}>{tr(key==='名單'?'總覽':key==='訂票'?'機票':key)}</button>
    })}
  </nav>
}

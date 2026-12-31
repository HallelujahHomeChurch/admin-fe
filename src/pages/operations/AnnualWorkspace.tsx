import { useStaffCopy } from '../../preferences/staff-copy'
import { SettingsRequests } from './settings-busy'
import { AnnualWorkspace } from './annual-context'
import { useContext, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button, Drawer } from '@hallelujahhomechurch/ui'
import { Download } from 'lucide-react'
import './annual-office.css'

export function RosterExport({open}:{open:()=>void}) {
  const tr = useStaffCopy()

  const {target}=useContext(AnnualWorkspace)
  return target ? createPortal(<Button variant="secondary" onPress={open} aria-haspopup="dialog" aria-label={tr("匯出名單")}>
    <Download size={17} aria-hidden/><span className="annual-export-label">{tr("匯出名單")}</span>
  </Button>,target) : <button aria-haspopup="dialog" onClick={open}>{tr("匯出名單")}</button>
}

export function DeskSettings({modern,children,open,close,late=false}:{
  modern:boolean;late?:boolean;children:ReactNode;open:boolean;close:()=>void
}) {
  const tr = useStaffCopy()

  const [requests, count] = useState(0)
  if (!modern) return <>{children}</>
  if (!open) return null
  return <Drawer fullScreenOnMobile placement="right" title={late?tr("補報名"):tr("設定")} closeLabel={late?tr("關閉補報名"):tr("關閉設定")}
    isOpen isDismissable={!requests} onOpenChange={value=>{if(!value && !requests)close()}}>
    {requests > 0 && <p role="status">{late?tr("正在處理補報名，完成後即可關閉。"):tr("正在處理設定，完成後即可關閉。")}</p>}
    <SettingsRequests.Provider value={count}>
      <div className="annual-settings" inert={requests > 0}>{children}</div>
    </SettingsRequests.Provider>
  </Drawer>
}

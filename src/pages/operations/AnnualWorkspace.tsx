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
  return target ? createPortal(<Button variant="secondary" onPress={open} aria-label={tr("匯出名單")}>
    <Download size={17} aria-hidden/><span className="annual-export-label">{tr("匯出名單")}</span>
  </Button>,target) : <button onClick={open}>{tr("匯出名單")}</button>
}

export function DeskSettings({modern,children,open,close}:{
  modern:boolean;children:ReactNode;open:boolean;close:()=>void
}) {
  const tr = useStaffCopy()

  const [requests, count] = useState(0)
  if (!modern) return <>{children}</>
  if (!open) return null
  return <Drawer fullScreenOnMobile placement="right" title={tr("場次設定")} closeLabel={tr("關閉場次設定")}
    isOpen isDismissable={!requests} onOpenChange={value=>{if(!value && !requests)close()}}>
    {requests > 0 && <p role="status">{tr("正在處理場次設定，完成後即可關閉。")}</p>}
    <SettingsRequests.Provider value={count}>
      <div className="annual-settings" inert={requests > 0}>{children}</div>
    </SettingsRequests.Provider>
  </Drawer>
}

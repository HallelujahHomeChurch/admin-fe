import { AnnualWorkspace } from './annual-context'
import { useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button, Drawer } from '@hallelujahhomechurch/ui'
import { Download } from 'lucide-react'
import './annual-office.css'

export function RosterExport({open}:{open:()=>void}) {
  const {target}=useContext(AnnualWorkspace)
  return target ? createPortal(<Button variant="secondary" onPress={open} aria-label="匯出名單">
    <Download size={17} aria-hidden/><span className="annual-export-label">匯出名單</span>
  </Button>,target) : <button onClick={open}>匯出名單</button>
}

export function DeskSettings({modern,children,open,close}:{
  modern:boolean;children:ReactNode;open:boolean;close:()=>void
}) {
  if (!modern) return <>{children}</>
  if (!open) return null
  return <Drawer fullScreenOnMobile placement="right" title="場次設定" closeLabel="關閉場次設定"
    isOpen onOpenChange={value=>{if(!value)close()}}>
    <div className="annual-settings">{children}</div>
  </Drawer>
}

import {AnnualTable} from './AnnualTable'
import {Button,Checkbox,Drawer} from '@hallelujahhomechurch/ui'
import {type ReactNode, type RefObject} from 'react'
import {useStaffCopy} from '../../preferences/staff-copy'

export function AnnualGrid({children,headers,className='',gridRef,label,footer}:{
  children:ReactNode;headers:string[];className?:string;gridRef?:RefObject<HTMLTableElement|null>;label?:string;footer:ReactNode
}){
  return <AnnualTable frameClass={className} grid={gridRef} aria-label={label} footer={footer}>
    <thead><tr>{headers.map(title=><th key={title} scope="col" data-sort-excluded="detail">{title}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </AnnualTable>
}

// The shared drawer portals its heading (including passenger names) outside the protected roster.
function protectDrawer(content:HTMLDivElement|null){
  const dialog=content?.closest('[role="dialog"]')
  dialog?.classList.add('sentry-block')
  dialog?.setAttribute('data-sentry-block','')
}

export function Sheet({title,code,close,children,busy}:{title:string;code?:string;close:()=>void;children:ReactNode;busy?:boolean}) {
  const tr = useStaffCopy()

  return <Drawer isOpen fullScreenOnMobile placement="right" title={code?title+' · '+code:title}
    closeLabel={tr('關閉')} isDismissable={!busy} onOpenChange={open=>{if(!open&&!busy)close()}}>
    <div ref={protectDrawer} className="annual-sheet" data-person={code?true:undefined} aria-busy={busy}>{children}</div>
  </Drawer>
}

export function AnnualColumns<K extends string>({columns,label,hidden,save,defaults,close}:{
  columns:K[];label:(key:K)=>string;hidden:K[];save:(keys:K[])=>void;defaults?:K[];close:()=>void
}){
  const tr=useStaffCopy()
  return <Sheet title={tr('顯示欄位')} close={close}><div className="matrix-fields">
    {columns.map(k=><label key={k}><Checkbox checked={!hidden.includes(k)} onChange={e=>save(e.target.checked?hidden.filter(v=>v!==k):[...hidden,k])}/>{label(k)}</label>)}
    <Button variant="ghost" onPress={()=>save([])}>{tr('全部顯示')}</Button>
    {defaults&&<Button variant="ghost" onPress={()=>save(defaults)}>{tr('恢復預設')}</Button>}
  </div></Sheet>
}

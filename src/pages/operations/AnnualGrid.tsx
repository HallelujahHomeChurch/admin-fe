import {Drawer} from '@hallelujahhomechurch/ui'
import {type ReactNode, type Ref} from 'react'
import {useStaffCopy} from '../../preferences/staff-copy'

export function AnnualGrid({children,headers,className='',gridRef,label}:{
  children:ReactNode;headers:string[];className?:string;gridRef?:Ref<HTMLDivElement>;label?:string
}){
  return <div ref={gridRef} className={'annual-grid '+className} aria-label={label}>
    <div className="annual-line annual-head">
      {headers.map(title=><span key={title}>{title}</span>)}
    </div>
    {children}
  </div>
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

import {Button} from '@hallelujahhomechurch/ui'
import {useCallback, type ReactNode, type Ref} from 'react'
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

export function Sheet({title,code,close,children,busy}:{title:string;code?:string;close:()=>void;children:ReactNode;busy?:boolean}) {
  const tr = useStaffCopy()

  const mount=useCallback((el:HTMLDialogElement|null)=>{
    if(el&&!el.open) el.showModal()
    return ()=>el?.close()
  },[])
  return <dialog className="annual-sheet" aria-label={code?title+' · '+code:title} ref={mount} onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <header><h3>{title}{code&&<small>{code}</small>}</h3><Button variant="ghost" isDisabled={busy} onPress={close}>{tr("關閉")}</Button></header>
    {children}
  </dialog>
}

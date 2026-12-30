import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'

export function AnnualPagination({countLabel,page,totalPages,onPageChange}:{
  countLabel:ReactNode;page:number;totalPages:number;onPageChange:(page:number)=>void
}){
  const tr=useStaffCopy()
  const footer=useRef<HTMLElement>(null)
  useLayoutEffect(()=>{
    const body=footer.current?.closest('.annual-matrix-frame')?.querySelector('.hhc-data-table-frame__body')
    if(body)body.scrollTop=0
  },[page])
  return <footer ref={footer} className="hhc-pagination-bar">
    <div className="hhc-pagination-bar__count">{countLabel}</div>
    {totalPages>1&&<nav aria-label={tr('分頁')} className="hhc-pagination-bar__navigation">
      <Button className="hhc-pagination-bar__button" variant="ghost" isDisabled={page<=1} aria-label={tr('上一頁')} onPress={()=>onPageChange(page-1)}>‹</Button>
      <select className="annual-page" aria-label={tr('跳至頁碼')} value={page} onChange={e=>onPageChange(Number(e.target.value))}>
        {Array.from({length:totalPages},(_,i)=><option key={i+1} value={i+1}>{i+1} / {totalPages}</option>)}
      </select>
      <Button className="hhc-pagination-bar__button" variant="ghost" isDisabled={page>=totalPages} aria-label={tr('下一頁')} onPress={()=>onPageChange(page+1)}>›</Button>
    </nav>}
  </footer>
}

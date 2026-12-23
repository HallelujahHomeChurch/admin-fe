// The tab strip, filters and batch actions can each wrap independently.
export function fitAnnualTable(table:HTMLTableElement|null){
  const frame=table?.closest<HTMLElement>('.annual-matrix-frame')
  const page=frame?.closest<HTMLElement>('.annual-window')
  const body=frame?.querySelector<HTMLElement>('.hhc-data-table-frame__body')
  if(!frame||!page||!body||typeof ResizeObserver==='undefined')return
  const fit=()=>{
    const workspace=page.closest<HTMLElement>('.workspace')
    const top=frame.getBoundingClientRect().top+(workspace?.scrollTop??window.scrollY)
    const footer=frame.offsetHeight-body.offsetHeight
    const bottom=workspace?parseFloat(getComputedStyle(workspace).paddingBottom):16
    frame.style.setProperty('--annual-offset',Math.ceil(top+footer+bottom+2)+'px')
  }
  const observer=new ResizeObserver(fit)
  observer.observe(page)
  observer.observe(frame)
  observer.observe(body)
  window.addEventListener('resize',fit)
  fit()
  return ()=>{observer.disconnect();window.removeEventListener('resize',fit)}
}

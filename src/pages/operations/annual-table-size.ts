// The tab strip, filters and batch actions can each wrap independently.
export function fitAnnualTable(table:HTMLElement|null, onCompactChange?:(compact:boolean)=>void){
  const frame=table?.closest<HTMLElement>('.annual-matrix-frame')
  const page=frame?.closest<HTMLElement>('.annual-window, .registration-windows-page, .annual-fees') ?? frame
  const body=frame?.querySelector<HTMLElement>('.hhc-data-table-frame__body')
  if(!table||!frame||!page||!body||typeof ResizeObserver==='undefined')return
  const fit=()=>{
    // Keep the DOM order in sync with the table's container query, including sidebar changes.
    onCompactChange?.(getComputedStyle(table).getPropertyValue('--annual-compact').trim()==='1')
    const workspace=page.closest<HTMLElement>('.workspace')
    const top=frame.getBoundingClientRect().top+(workspace?.scrollTop??window.scrollY)
    const footer=frame.offsetHeight-body.offsetHeight
    const bottom=workspace?parseFloat(getComputedStyle(workspace).paddingBottom):16
    const offset=Math.ceil(top+footer+bottom+2)+'px'
    if(frame.style.getPropertyValue('--annual-offset')!==offset)frame.style.setProperty('--annual-offset',offset)
  }
  let pending=0
  const observer=new ResizeObserver(()=>{
    cancelAnimationFrame(pending)
    pending=requestAnimationFrame(fit)
  })
  observer.observe(page)
  observer.observe(frame)
  observer.observe(body)
  window.addEventListener('resize',fit)
  fit()
  return ()=>{observer.disconnect();cancelAnimationFrame(pending);window.removeEventListener('resize',fit)}
}

export const annualPageSize = 20

export function annualPage<T>(items: T[], page: number) {
  const pages = Math.max(1, Math.ceil(items.length / annualPageSize))
  const current = Math.min(page, pages)
  return { pages, current, rows: items.slice((current - 1) * annualPageSize, current * annualPageSize) }
}

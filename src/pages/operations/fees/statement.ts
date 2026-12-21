import { actions, bookingLabels, legs, modes, totalKeys, totalsLabels, type Action, type Command, type View } from './ledger'

export const money = (amount:number)=>amount.toLocaleString('zh-TW')
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'}).format(new Date())
export const method = {cash:'現金', transfer:'轉帳'}
export const reasons = {mistake:'登記錯誤',duplicate:'重複登記',correction:'帳目更正'}
export const statuses = {draft:'尚未發布',published:'已發布',closed:'已結案',stale:'待重新核對'}
export const unassessed = (view:View)=>view.rows.filter(r=>(r.mode==='office'||r.mode==='independent') && r.fee===null)

// Compute selectable sources from the immutable history. These hints never
// determine a person's balance or override a server-side limit.
export function originals(entries:Command[], action:Action) {
  const voided=new Set(entries.filter(e=>e.action==='void').map(e=>e.original))
  const posted=entries.filter(e=>e.ref && !voided.has(e.ref))
  const related=new Map<string,Command[]>()
  for (const entry of posted) {
    if (!entry.original) continue
    const list=related.get(entry.original)??[]
    list.push(entry)
    related.set(entry.original,list)
  }
  return posted.flatMap(item=>{
    const links=related.get(item.ref!)??[]
    if (action==='void') return links.length?[]:[item]
    if (action==='withdraw') {
      if (item.action!=='deposit') return []
      const amount=item.amount!-links.reduce((sum,e)=>sum+e.amount!,0)
      return amount>0?[{...item,amount}]:[]
    }
    if (item.action!=='buy' && !(item.action==='change' && action==='return')) return []
    const refunds=links.filter(e=>e.action==='return').flatMap(e=>e.lines??[])
    const lines=(item.lines??[]).map(l=>({...l,amount:l.amount-refunds
      .filter(r=>r.code===l.code && r.leg===l.leg).reduce((sum,r)=>sum+r.amount,0)})).filter(l=>l.amount>0)
    return lines.length?[{...item,lines}]:[]
  })
}

export function feeCSV(view:View) {
  // Explicit column allowlist. Never include display names, free text or raw server errors.
  const csv:(string|number|undefined|null)[][]=[
    ['狀態','版本','通知版本','發布時間','保存期限'],
    [statuses[view.status],view.version,view.publication,view.publishedAt,view.expiresAt],
    totalKeys.map(k=>totalsLabels[k]),totalKeys.map(k=>view.totals[k]),[],
    ['代號','資格','訂票','團費','其他費','團費已收淨額','均攤','個人費用','代墊淨額','已補','已退','待補正數／待退負數','通知確認'],
    ...view.rows.map(r=>[r.code,modes[r.mode],bookingLabels[r.booking],r.fee,r.other,r.received,r.share,r.personal,r.advanced,
      r.collected,r.refunded,view.blockers.length?'待核對':r.balance,r.notified?'已確認':'尚未確認']),
    [],['操作編號','事項','日期','交易碼','原交易','訂單碼','人員','付款人','交易金額','其他費','方式','原因','乘客','航段','分項金額',...totalKeys.map(k=>totalsLabels[k])],
  ]
  view.entries.forEach((e,i)=>{
    const parts=e.lines?.length?e.lines:[undefined]
    parts.forEach((line,index)=>csv.push([
      view.operationIds[i],actions[e.action],e.date,e.ref,e.original,e.order,e.code,e.payer,
      index?undefined:e.amount,e.other,e.method&&method[e.method],e.reason&&reasons[e.reason],
      line?.code,line&&legs[line.leg],line?.amount,...totalKeys.map(k=>e.totals?.[k]),
    ]))
  })
  return '\uFEFF'+csv.map(row=>row.map(cell=>{
    const text=String(cell??'')
    const safe=typeof cell==='string' && /^\s*[=+@-]/.test(text)?"'"+text:text
    return '"'+safe.replaceAll('"','""')+'"'
  }).join(',')).join('\r\n')
}
export function downloadLedger(view:View) {
  const url=URL.createObjectURL(new Blob([feeCSV(view)],{type:'text/csv;charset=utf-8'}))
  const link=document.createElement('a')
  link.download='年會對帳-'+today()+'-'+view.version.slice(0,8)+'.csv'
  link.href=url
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}

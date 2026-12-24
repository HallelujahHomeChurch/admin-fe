import {fitAnnualTable} from './annual-table-size'
import {Columns3} from 'lucide-react'
import {Button,DataTableFrame,SortableColumnHeader,type SortDirection} from '@hallelujahhomechurch/ui'
import {useState, type ReactNode, type Ref} from 'react'
import {useStaffCopy} from '../../preferences/staff-copy'
import {AnnualGrid,Sheet} from './AnnualGrid'
import './annual-matrix.css'

// Keep saved column preferences stable across label changes.
const fields=['航班／航段','購票進度','日期／交易','付款資訊','票款 (NT$)','PNR／電子票號','平台／訂單']
const labels=['航班','購票狀態','購票日期','付款人','票款 (NT$)','訂位代號／票號','購票平台／訂單']
const widths=[142,118,132,120,115,174,196]
const passportColumnWidth=140
const key='hhc.admin.annual.ticket.hidden.v1'
function readHidden(){
  try{
    const parsed:unknown=JSON.parse(localStorage.getItem(key)??'[]')
    if(Array.isArray(parsed))return fields.filter(label=>parsed.includes(label))
  }catch{/* Storage may be disabled. */}
  return []
}
export function useTicketColumns(){
  const tr=useStaffCopy()
  const [hidden,setHidden]=useState(readHidden)
  function save(next:string[]){
    setHidden(next)
    try{localStorage.setItem(key,JSON.stringify(next))}catch{/* Keep in memory. */}
  }
  const columns=fields.flatMap((label,i)=>hidden.includes(label)?[]:[i])
  const [open,toggle]=useState(false)
  const showColumns=()=>toggle(true)
  const controls=<Button variant="secondary" onPress={showColumns}><Columns3 size={16} aria-hidden/>{tr('欄位')}{hidden.length?` · ${hidden.length} ${tr('隱藏')}`:''}</Button>
  const dialog=open&&<Sheet title={tr('顯示欄位')} close={()=>toggle(false)}><div className="matrix-fields">
    {fields.map((label,i)=><label key={label}><input type="checkbox" checked={!hidden.includes(label)} onChange={e=>save(e.target.checked?hidden.filter(k=>k!==label):[...hidden,label])}/>{tr(labels[i])}</label>)}
    <button type="button" onClick={()=>save([])}>{tr('恢復預設')}</button>
    </div></Sheet>
  return {columns,controls,showColumns,dialog}
}

type Props={footer:ReactNode;sort:string;direction:SortDirection;onSort:(key:string)=>void;children:ReactNode;headers:string[];className?:string;gridRef?:Ref<HTMLDivElement>;label?:string;overview?:boolean;columns?:number[];tick?:ReactNode}
export function AnnualMatrix({columns,overview,tick,footer,sort,direction,onSort,...props}:Props){
  const tr=useStaffCopy()
  if(!columns&&!overview)return <><AnnualGrid {...props}/>{footer}</>
  const {children,headers,className,gridRef,label}=props
  const headings=columns?[tick,tr('乘客'),tr('護照英文姓'),tr('護照英文名'),...columns.map(i=>tr(labels[i])),tr('操作')]:headers
  const keys=columns?['','姓名','護照英文姓','護照英文名',...columns.map(i=>['','訂單進度','購票日期','','金額','航空公司訂位代號（PNR）','訂單編號'][i])]:['姓名','家族／家園']
  return <DataTableFrame className={'cms-list-frame annual-matrix-frame '+className} footer={footer}>
    <div ref={gridRef}>
    <table ref={fitAnnualTable} className="data-table annual-matrix" aria-label={label??tr('總覽')} style={columns?{minWidth:312+2*passportColumnWidth+columns.reduce((sum,i)=>sum+widths[i],0)}:undefined}>
      {columns&&<colgroup><col style={{width:40}}/><col/><col style={{width:passportColumnWidth}}/><col style={{width:passportColumnWidth}}/>{columns.map(i=><col key={i} style={{width:widths[i]}}/>)}<col style={{width:96}}/></colgroup>}
      {/* Sort the passenger list before pagination so receipts never separate. */}
      <thead><tr>{headings.map((title,i)=>keys[i]?
        <SortableColumnHeader key={i} direction={sort===keys[i]?direction:undefined} onSort={()=>onSort(keys[i])}>{title}</SortableColumnHeader>:
        <th key={i} scope="col" data-sort-excluded="execution-matrix">{title}</th>)}</tr></thead>
      {overview?<tbody>{children}</tbody>:children}
    </table></div>
  </DataTableFrame>
}

type Passenger={columns:number[];code:string;selected:boolean;checkbox:ReactNode;name:ReactNode;surname?:string;givenNames?:string;flight:ReactNode;progress:ReactNode;receipts:ReactNode[][];action:ReactNode;toggle:ReactNode;expanded:boolean;open:()=>void;children:ReactNode}
export function TicketPassenger({columns,code,selected,checkbox,name,surname,givenNames,flight,progress,receipts,action,toggle,expanded,open,children}:Passenger){
  const tr=useStaffCopy()
  const shown=columns.filter(i=>i>=2)
  const rows=shown.length&&receipts.length?receipts:[null]
  return <tbody data-passenger={code} tabIndex={-1} data-selected={selected} data-expanded={expanded}>
    {rows.map((line,index)=><tr key={index} className={selected?'is-selected':undefined}>
      {!index&&<>
        <td rowSpan={rows.length}>{checkbox}</td>
        <td rowSpan={rows.length} className="matrix-name">{name}{shown.length>0&&toggle}</td>
        <td rowSpan={rows.length} className="matrix-passport" data-label={tr('護照英文姓')}>{surname||'—'}</td>
        <td rowSpan={rows.length} className="matrix-passport" data-label={tr('護照英文名')}>{givenNames||'—'}</td>
        {columns.includes(0)&&<td rowSpan={rows.length} className="matrix-flight">{flight}</td>}
        {columns.includes(1)&&<td rowSpan={rows.length} className="matrix-progress">{progress}</td>}
      </>}
      {shown.map(i=><td key={i} className="matrix-receipt" data-field={i} data-label={tr(labels[i])}>
        {line&&<button onClick={open}>{line[i-2]}</button>}
      </td>)}
      {!index&&<td rowSpan={rows.length} className="matrix-action">{action}{children}</td>}
    </tr>)}
  </tbody>
}

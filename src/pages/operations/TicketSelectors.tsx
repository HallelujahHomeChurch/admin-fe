import {Field, SearchableSelect, Select} from '@hallelujahhomechurch/ui'
import {useState} from 'react'
import {useStaffCopy} from '../../preferences/staff-copy'
import {platforms} from './ticket-draft'

type Option={id:string;label:string}
export function TicketPicker({label,items,value,disabled,choose}:{
  label:string;items:Option[];value?:string;disabled?:boolean;choose:(id:string)=>void
}){
  const tr=useStaffCopy()
  const [query,search]=useState('')
  const term=query.trim().toLowerCase()
  return <div className="ticket-picker"><span>{label}</span>
    <SearchableSelect label={label} placeholder={label} isDisabled={disabled}
      selectedKey={value??null} selectedLabel={items.find(item=>item.id===value)?.label??value}
      inputValue={query} onInputChange={search} onSelectionChange={choose}
      items={items.filter(item=>item.label.toLowerCase().includes(term)||item.id.toLowerCase().includes(term))}
      loadingText="…" emptyText={tr('沒有符合的選項')}/>
  </div>
}

export function TicketPlatform({value='',disabled,change}:{
  value?:string;disabled?:boolean;change:(value:string)=>void
}){
  const tr=useStaffCopy()
  const [custom,setCustom]=useState(!!value&&!platforms.includes(value))
  return <div className="ticket-picker">
    <Select label={tr('購票平台')} selectedKey={custom?'custom':value||'none'} isDisabled={disabled}
      items={[{id:'none',label:tr('未填寫')},...platforms.map(id=>({id,label:tr(id)})),{id:'custom',label:tr('其他（自行輸入）')}]}
      onSelectionChange={id=>{
        setCustom(id==='custom')
        change(id==='none'||id==='custom'?'':id)
      }}/>
    {custom&&<Field label={tr('購票平台名稱')} isDisabled={disabled} maxLength={48} value={value} onChange={change}/>}
  </div>
}

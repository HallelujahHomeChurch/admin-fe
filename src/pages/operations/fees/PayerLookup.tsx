import { useState } from 'react'
import { Button, Checkbox, Input } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { modes, type Row } from './ledger'
import './payer.css'

type Props={
  rows:Row[]; named:boolean; person:(code:string)=>string; onSelectPayer?:(code:string)=>void
  create?:{code:string; setCode:(code:string)=>void; busy:boolean}
}

const normalize=(term:string)=>term.normalize('NFKC').replace(/\s+/g,'').toUpperCase()

// Only the short-lived roster can supply names. A P-code has no identity
// attached, so even a name search must also offer the existing external codes.
export function PayerLookup({rows,named,person,onSelectPayer,create}:Props) {
  const tr=useStaffCopy()
  const [query,search]=useState('')
  const [browse,list]=useState(false)
  const [checkedNames,checkNames]=useState(false)
  const [checkedCodes,checkCodes]=useState(false)
  const label=(row:Row)=>named&&row.mode!=='payer'?person(row.code):row.code
  const term=normalize(query)
  const exact=rows.find(r=>r.code===term)
  const results=rows.filter(r=>r.mode!=='payer'&&(browse || !!term && normalize(label(r)).includes(term)))
  const external=rows.filter(r=>r.mode==='payer')
  const codes=external.filter(r=>browse || !!term && r.code.includes(term))
  const inspected=browse || !!term
  const eligible=!exact && (browse || named && !!term)
  const duplicate=!!create && rows.some(r=>r.code===create.code)
  const valid=!!create && /^P-[0-9]{4,8}$/.test(create.code) && !duplicate
  function reset() {
    checkNames(false)
    checkCodes(false)
  }
  function pick(code:string) {
    if (!onSelectPayer || !rows.some(r=>r.code===code && r.mode!=='pending')) return
    search('');list(false);reset()
    onSelectPayer(code)
  }
  function choices(items:Row[]) {
    return <div className="payer-list">{items.map(row=>{
      const pending=row.mode==='pending'
      return <div key={row.code} className="payer-row">
        <span>{label(row)}
          <small>{tr(pending?'資格待確認，請先回總覽核實。':row.mode==='payer'?'外部代墊人':modes[row.mode])}</small>
        </span>
        {!pending&&onSelectPayer&&<button type="button" aria-label={tr('選用')+' '+label(row)}
          onClick={()=>pick(row.code)}>{tr('選用')}</button>}
      </div>
    })}</div>
  }
  return <div className="payer-lookup">
    {create&&onSelectPayer&&<p>{tr('代墊人也有報名時，請選用報名代號合併計算應退補。選用後會接著填購票資料。')}</p>}
    <small>{tr(named?'姓名僅供本頁查詢。外部代墊人只能用 P 代號查找。':'目前只能查代號，請對照原始名單及付款憑證。')}</small>
    <label>{tr('查本場人員與既有代墊人')}
      <Input type="search" autoComplete="off" value={query} maxLength={100}
        placeholder={tr(named?'輸入姓名或代號':'輸入報名代號或 P 代號')}
        onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}}
        onChange={e=>{search(e.target.value);list(false);reset()}}/>
    </label>
    {!named&&create&&!browse&&<Button type="button" size="sm" variant="secondary"
      onPress={()=>{search('');list(true);reset()}}>{tr('列出全部代號')}</Button>}
    {inspected&&<>
      {!!results.length&&<>
        <small>{tr('本場報名')} · {results.length}　{tr('同名請核對完整代號。')}</small>
        {choices(results)}
      </>}
      {!results.length&&!codes.length&&<p role="status">{tr('沒有符合的代號或姓名，請先核對原始資料。')}</p>}
      {(!create||exact||!eligible)&&!!codes.length&&choices(codes)}
      {create&&exact&&<p role="status">{tr('這個代號已在本場名單，請勿重複建立。')}</p>}
    </>}
    {create&&<>
      {eligible&&<>
        <small>{tr('既有外部代號')} · {external.length}　{tr('請對照原始付款憑證。')}</small>
        {choices(external)}
      </>}
      {!exact&&(eligible||create.code)?<details className="payer-new" onToggle={e=>{if(!e.currentTarget.open)reset()}}>
        <summary>{tr('找不到付款人？核對外部代墊人')}</summary>
        <p>{tr('此處只建立外部代號，不會登記扣款。代號建立後無法直接刪除。')}</p>
        <label>{tr('代墊人代號')}<Input name="code" value={create.code} placeholder="P-0001"
          readOnly={!eligible} pattern="P-[0-9]{4,8}" required
          onChange={e=>{
            const value=normalize(e.target.value)
            if (/^(P(-\d*)?)?$/.test(value)) create.setCode(value)
            reset()
          }}/></label>
        {duplicate?<p role="alert">{tr('代號已存在，請直接選用。')}</p>:<small>{tr('請輸入 P- 開頭，後接 4 至 8 位數字。')}</small>}
        {!eligible&&<p>{tr('請先重新查核付款人。')}</p>}
        {eligible&&<>
          <label className="fee-confirm"><Checkbox name="checkedNames" required checked={checkedNames}
            disabled={!valid} onChange={e=>checkNames(e.target.checked)}/>
            {tr('已核對本場報名名單及原始憑證，確認不是報名者。')}</label>
          <label className="fee-confirm"><Checkbox name="checkedCodes" required checked={checkedCodes}
            disabled={!valid} onChange={e=>checkCodes(e.target.checked)}/>
            {tr('已核對既有外部代號，確認是新的代墊人。')}</label>
          <Button type="submit" variant="primary" isDisabled={!valid||!checkedNames||!checkedCodes||create.busy}>
            {tr(create.busy?'登記中…':'確認登記')}
          </Button>
        </>}
      </details>:!exact&&<small>{tr(named?'請先查詢，再核對是否需要建立外部代號。':'要新增外部代號，請先列出全部代號並核對原始名單。')}</small>}
    </>}
  </div>
}

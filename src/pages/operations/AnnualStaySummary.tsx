import {StatusBadge} from '../../components/StatusBadge'
import {useStaffCopy} from '../../preferences/staff-copy'
import {rosterStatus,entryRows,requestLabel,roomLabel,currentRoomLabel,type OfficeTable} from './office-rows'
import {groupLabels,officeReview,stayWait} from './annual-stay'

// Names come only from the protected roster. Room groups can span registrations.
export function AnnualStaySummary({table,code,visit,busy,showGroup}:{
  table:OfficeTable;code:string;visit:(code:string)=>void;busy:boolean;showGroup?:(group:string)=>void
}){
  const tr=useStaffCopy()
  const ref=table.participantRefs?.[code]
  const companions=ref?entryRows(table,ref.entryId).filter(([other])=>other!==code):[]
  const stay=table.stays?.[code]
  const groups=groupLabels(Object.values(table.stays??{}))
  return <dl>
    {(!ref||companions.length>0)&&<div><dt>{tr('可查看的同筆成員')}</dt><dd>
      {!ref?tr('目前無法確認'):<ul className="annual-companions">{companions.map(([other,name,state])=><li key={other}>
        <button type="button" disabled={busy} onClick={()=>visit(other)}>{name} · {other}</button>
        <StatusBadge>{tr(state==='已核准'?'已報名':rosterStatus(table,other,state))}</StatusBadge>
      </li>)}</ul>}
    </dd></div>}
    <div><dt>{tr(stay?'同房意願':'住宿')}</dt><dd>{stay?currentRoomLabel({...stay,room:undefined},tr,groups):tr('目前無法確認')}</dd></div>
    {stay?.groupId&&showGroup&&<div><dt>{tr('有效同房組別')}</dt><dd>
      <button className="annual-group" disabled={busy} onClick={()=>showGroup(stay.groupId!)}>{groups.get(stay.groupId)}</button>
    </dd></div>}
    {stay?.pending&&<div><dt>{tr('同房調整待審')}</dt><dd>{officeReview(stay.pending)?requestLabel(stay.pending,tr,groups):roomLabel(stay.pending,tr,groups)}
      <p>{tr(stayWait(stay.pending))} · {tr('原同房安排維持不變')}</p>
    </dd></div>}
    {stay&&<div><dt>{tr('逐晚配房紀錄')}</dt><dd>{stay.room||tr('尚無配房紀錄')}</dd></div>}
  </dl>
}

import { Button } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { taipei } from '../registration-time'
import type { Mail, MailRow } from './ledger'

const labels={
  ready:'本版尚未排入 Email 通知',
  queued:'Email 通知排程中',
  accepted:'通知服務已受理，尚待本人確認',
  failed:'無法確認 Email 是否受理，請人工核對',
  blocked:'無法繼續寄送 Email，請人工核對',
}

export function MailDetails({row}:{row?:MailRow}) {
  const tr=useStaffCopy()
  if (!row) return null
  return <p>{tr(labels[row.state])}
    {row.lastAt&&' · '+tr('上次排入')+' '+taipei(row.lastAt,tr.locale)}
    {row.nextAt&&row.state!=='queued'&&' · '+tr('最快可再提醒')+' '+taipei(row.nextAt,tr.locale)}
  </p>
}

export function FeeMail({mail,manual,showManual,disabled,remind,refresh}:{
  mail:Mail; manual:number; showManual:()=>void; disabled:boolean; refresh?():void; remind?():void
}) {
  const tr=useStaffCopy()
  const eligible=mail.rows.filter(row=>row.canRemind).length
  const queued=mail.rows.filter(row=>row.state==='queued').length
  const accepted=mail.rows.filter(row=>row.state==='accepted').length
  return <>
    {mail.enabled&&!!mail.rows.length&&<p className="fee-hint">
      {tr('Email 排程中')} {queued} · {tr('已受理待確認')} {accepted} · {tr('每人同一版至少間隔 24 小時。已確認者自動略過。')}
    </p>}
    <div className="fee-actions">
      {mail.enabled&&remind&&!!mail.rows.length&&
        <Button isDisabled={disabled||!eligible} onPress={remind}>{tr('提醒未確認者（{0}）',String(eligible))}</Button>}
      {refresh&&mail.enabled&&!!mail.rows.length&&<Button variant="secondary" isDisabled={disabled} onPress={refresh}>{tr('更新通知狀態')}</Button>}
      {manual>0&&<Button variant="secondary" onPress={showManual}>{tr('查看待人工通知')} · {manual}</Button>}
    </div>
  </>
}

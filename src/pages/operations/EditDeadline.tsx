import { useStaffCopy } from '../../preferences/staff-copy'
import { useSettingsRequest } from './settings-busy'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import type { RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { WindowProps } from './RegistrationWindows'
import { lastSecond, taipei } from './registration-time'

export type AnnualEvent = RegistrationWindowSummary & { ticketDeskEnabled?:boolean;canExportTickets?:boolean;canSetEditDeadline?: boolean }

export function EditDeadline({ event, api, done }: {
  event: AnnualEvent
  api: WindowProps['api']
  done: (message: string) => void
}) {
  const tr = useStaffCopy()
  const showTime = (value?: string) => value ? taipei(value, tr.locale) : tr('尚未設定')

  const { eventId, eventVersion, authorityId, controlVersion, supplementUntil, stayChangeUntil } = event
  const [value, setValue] = useState('')
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  useSettingsRequest(busy)
  const [failed, setFailed] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  const now = Date.now()
  const same = supplementUntil === stayChangeUntil || (!!supplementUntil && !!stayChangeUntil &&
    Date.parse(supplementUntil) === Date.parse(stayChangeUntil))
  const closed = !!supplementUntil && Date.parse(supplementUntil) <= now
  const editable = event.canSetEditDeadline === true && event.globalAdmin && authorityId && controlVersion &&
    !event.paused && !closed
  const time = Date.parse(value + ':00+08:00')
  const inRange = Number.isFinite(time) && time > now && time >= Date.parse(event.closesAt) && time <= Date.parse(event.endsAt)
  const changed = !same || !supplementUntil || time !== Date.parse(supplementUntil)
  const valid = inRange && changed && !failed
  const reopening = !!stayChangeUntil && Date.parse(stayChangeUntil) <= now && !event.stayLocked

  async function save() {
    if (!editable || !valid || !preview || active.current || document.hidden || time <= Date.now()) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    try {
      // Client 1.1.84 forwards the body verbatim. Only servers advertising
      // canSetEditDeadline support this single, atomic command.
      const command = { eventId, eventVersion, authorityId, controlVersion, action: 'editDeadline' as const, editUntil: new Date(time).toISOString() }
      const send = api.agent as unknown as (body: typeof command, signal: AbortSignal) =>
        Promise<{ supplementUntil: string; stayChangeUntil: string }>
      const result = await send(command, controller.signal)
      if (controller.signal.aborted) return
      if (Date.parse(result.supplementUntil) !== time || Date.parse(result.stayChangeUntil) !== time) throw Error()
      done('已更新報名資料修改截止時間。')
    } catch {
      if (!controller.signal.aborted) setFailed(true)
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <details>
    <summary>{tr("報名資料修改截止 · {0}", same ? showTime(supplementUntil) : tr("目前分開設定"))}</summary>
    <div className="annual-edit-deadline">
      <p>{tr("適用於護照補件、住宿及同房調整。新報名截止時間不變。")}</p>
      {!same && <p>{tr("護照補件 ·")} {showTime(supplementUntil)}<br/>{tr("住宿及同房 ·")} {showTime(stayChangeUntil)}</p>}
      {event.stayLocked && <p>{tr("同房已鎖定，修改期限不會解鎖。")}</p>}
      {closed && <p>{tr("全場補件已截止。已退件者可在個人明細選擇「重開補件」。")}</p>}
      {!closed && !editable && <p>{event.globalAdmin ? tr("目前無法設定，請返回排程重新讀取。") : tr("由全域管理員設定。")}</p>}
      {editable && <>
        <label className="operations-field">{tr("修改截止（台灣時間）")}
          <input type="datetime-local" value={value} disabled={busy || failed} onChange={e => {
            setPreview(false)
            setValue(e.target.value)
          }}/>
        </label>
        {value && !inRange && <p role="alert">{tr("請選擇未來的時間，介於新報名截止與場次結束之間（含）。")}</p>}
        {inRange && !changed && <p>{tr("與目前截止時間相同。")}</p>}
        {failed ? <p role="alert">{tr("無法確認兩項期限是否已更新，請返回排程重新查詢。")}</p> :
          preview && valid ? <>
            <p>{tr("最後可修改時間為 {0}。保留個別補件展延及訂票限制。", lastSecond(new Date(time).toISOString()))}</p>
            {reopening && <p role="alert">{tr("儲存後將重新開放住宿及同房調整。")}</p>}
            <div className="toolbar-actions">
              <Button isDisabled={busy} onPress={save}>{tr("確認儲存")}</Button>
              <Button variant="secondary" isDisabled={busy} onPress={() => setPreview(false)}>{tr("取消")}</Button>
            </div>
          </> : <Button isDisabled={!valid} onPress={() => setPreview(true)}>{tr("預覽影響")}</Button>}
      </>}
    </div>
  </details>
}

import { useSettingsRequest } from './settings-busy'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import type { RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { WindowProps } from './RegistrationWindows'
import { lastSecond, taipei } from './registration-time'

export type AnnualEvent = RegistrationWindowSummary & { canSetEditDeadline?: boolean }

function showTime(value?: string) {
  return value ? taipei(value) : '尚未設定'
}

export function EditDeadline({ event, api, done }: {
  event: AnnualEvent
  api: WindowProps['api']
  done: (message: string) => void
}) {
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
    <summary>報名資料修改截止 · {same ? showTime(supplementUntil) : '目前分開設定'}</summary>
    <div className="annual-edit-deadline">
      <p>適用於護照補件、住宿及同房調整。新報名截止時間不變。</p>
      {!same && <p>護照補件 · {showTime(supplementUntil)}<br/>住宿及同房 · {showTime(stayChangeUntil)}</p>}
      {event.stayLocked && <p>同房已鎖定，修改期限不會解鎖。</p>}
      {closed && <p>全場補件已截止。已退件者可在個人明細選擇「重開補件」。</p>}
      {!closed && !editable && <p>{event.globalAdmin ? '目前無法設定，請返回排程重新讀取。' : '由全域管理員設定。'}</p>}
      {editable && <>
        <label className="operations-field">修改截止（台灣時間）
          <input type="datetime-local" value={value} disabled={busy || failed} onChange={e => {
            setPreview(false)
            setValue(e.target.value)
          }}/>
        </label>
        {value && !inRange && <p role="alert">請選擇未來的時間，介於新報名截止與場次結束之間（含）。</p>}
        {inRange && !changed && <p>與目前截止時間相同。</p>}
        {failed ? <p role="alert">無法確認兩項期限是否已更新，請返回排程重新查詢。</p> :
          preview && valid ? <>
            <p>最後可修改時間為 {lastSecond(new Date(time).toISOString())}。保留個別補件展延及訂票限制。</p>
            {reopening && <p role="alert">儲存後將重新開放住宿及同房調整。</p>}
            <div className="toolbar-actions">
              <Button isDisabled={busy} onPress={save}>確認儲存</Button>
              <Button variant="secondary" isDisabled={busy} onPress={() => setPreview(false)}>取消</Button>
            </div>
          </> : <Button isDisabled={!valid} onPress={() => setPreview(true)}>預覽影響</Button>}
      </>}
    </div>
  </details>
}

import { useStaffCopy } from '../../preferences/staff-copy'
import {eventDates} from './registration-time'
import { useSettingsRequest } from './settings-busy'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import type { WindowProps } from './RegistrationWindows'
import { deadlineKeys, deadlinePlan, localTime, verifyReview, verifySaved, type AnnualEvent, type Command, type Review, type Times } from './annual-deadlines'

export type { AnnualEvent } from './annual-deadlines'

export function EditDeadline({ event, api, done }: {
  event: AnnualEvent
  api: WindowProps['api']
  done: (message: string) => void
}) {
  const tr = useStaffCopy()
  const cutoffs = deadlineKeys(event)
  const labels = {
    startsAt: tr('活動開始時間'),
    closesAt: tr('新增報名'),
    supplementUntil: tr('基本資料、訂票與代訂護照'),
    passportUntil: tr('海外及特殊狀況護照（含海外團體）'),
    stayChangeUntil: tr('住宿、同房與活動資料'),
  }
  const {eventId,eventVersion,authorityId,controlVersion} = event
  const [opened,toggle]=useState(false)
  const [edits,setEdits] = useState<Partial<Times>>({})
  const [preview,setPreview] = useState<Review>()
  const [busy,setBusy] = useState(false)
  const [failure,setFailure] = useState<'read'|'unknown'>()
  const active = useRef<AbortController | null>(null)
  useSettingsRequest(busy)
  useEffect(()=>()=>active.current?.abort(),[])
  const assigned = !event.globalAdmin && event.eventAdmin && event.assignmentId && (event.canSetDeadlines || (event.canSetBasicDeadlines && event.stayChangeUntil && event.supplementUntil))
  const editable = (assigned || event.canSetDeadlines && event.globalAdmin) && authorityId && controlVersion && !event.paused
  const plan = deadlinePlan(event,edits)
  const valid = !!plan?.changed.length && !busy && !failure
  const display = (iso?:string) => iso ? localTime(iso,true) : tr('尚未設定')

  const exact = (iso?: string) => iso ? localTime(iso).replace('T',' ')+' (UTC+8) · '+iso : tr('尚未設定')

  async function send(apply: boolean) {
    const current = deadlinePlan(event,edits)
    if (!editable || !valid || !current?.changed.length || !authorityId || !controlVersion ||
      active.current || document.hidden || apply!==!!preview) return
    const cmd: Command = {eventId,eventVersion,authorityId,controlVersion,...(assigned?{assignmentId:event.assignmentId}:{}),...current.times,
      action: apply ? 'setDeadlines' : 'previewDeadlines'}
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    try {
      const result = await api.deadlines(cmd,controller.signal)
      if (controller.signal.aborted) return
      if (!verifyReview(event,cmd,current.changed,result)) throw Error()
      if (!apply) {
        setPreview(result)
        return
      }
      const {rows} = await api.query({},controller.signal)
      const matches = rows.filter(row=>row.eventId===eventId)
      if (controller.signal.aborted) return
      if (matches.length!==1 || !verifySaved(event,cmd,matches[0])) throw Error()
      done(current.changed.includes('startsAt')?'已更新活動時間。':'已更新報名資料修改截止時間。')
    } catch {
      if (!controller.signal.aborted) {
        setPreview(undefined)
        setFailure(apply?'unknown':'read')
      }
    } finally {
      active.current=null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <section className="annual-deadline-panel">
    <button type="button" aria-expanded={opened} disabled={busy} onClick={()=>toggle(!opened)}>
      <strong>{tr('報名與修改期限')}</strong><span>{tr(opened?'收合':'查看')}</span>
    </button>
    {!opened&&<><p>{tr('活動日期')} · {eventDates(event,tr.locale)??tr('尚未設定')}</p><small className="annual-time-hint">{tr("台灣時間，以下時間起停止受理。")}</small><dl className="annual-cutoff-list">{cutoffs.map(k=><div key={k}><dt>{labels[k]}</dt><dd>{event[k]?localTime(event[k]).replace('T',' '):tr('尚未設定')}</dd></div>)}</dl></>}
    {opened&&<div className="annual-edit-deadline" aria-busy={busy}>
      {editable&&!failure&&<div className="deadline-stage" role="status">
        <strong>{preview?'2 / 2':'1 / 2'} · {tr(preview?'核對變更':'設定期限')}</strong>
        {preview&&<span>{tr('變更')} {preview.changed.length} / {cutoffs.length+(preview.startsAt?1:0)}</span>}
      </div>}
      {!preview&&<div className="operations-field">
        {editable&&event.canSetDeadlines?<label>{labels.startsAt}
          <input type="datetime-local" step="1" disabled={busy||!!failure} value={edits.startsAt??localTime(event.startsAt)}
            onChange={e=>setEdits({...edits,startsAt:e.target.value})}/>
        </label>:<strong>{tr('活動日期')} · {eventDates(event,tr.locale)??tr('尚未設定')}</strong>}

        {edits.startsAt!==undefined&&(!edits.startsAt||Date.parse(edits.startsAt+'+08:00')>=Date.parse(event.endsAt))&&<small>{tr('請填寫早於活動結束的開始時間。')}</small>}
      </div>}
      <p>{tr('台灣時間，從所填時間起停止受理。若要含整日，請填隔日 00:00。')}</p>
      {!preview&&<details className="annual-rule-disclosure"><summary>{tr('填寫規則與時間計算說明')}</summary>
        <small>{tr('以台灣時間顯示活動日期，護照效期自活動開始日算六個月。')}</small>
        <p>{tr('基本資料截止不得早於新增報名。海外及特殊狀況護照和住宿活動各自不得早於基本資料或晚於場次結束。新設或縮短期限請預留一分鐘以上。')}</p>
      </details>}
      {event.stayLocked && <p>{tr('同房已鎖定，活動資料仍依期限開放。')}</p>}
      {event.supplementUntil && Date.parse(event.supplementUntil)<=Date.now() &&
        <p>{tr('基本資料與代訂護照已截止。請在名單點選姓名展延個人護照期限。')}</p>}
      {!editable && <p>{event.globalAdmin ? tr('目前無法設定，請返回排程重新讀取。') : tr(event.eventAdmin && (!event.stayChangeUntil || !event.supplementUntil)?'請全域管理員先設定補件與住宿期限。':'由全域管理員設定。')}</p>}
      {!preview && <details>
        <summary>{tr('核對場次與精確時間')}</summary>
        <div className="deadline-reference">
          <strong>{event.title}</strong>
          <span>{tr('場次編號')} {eventId}</span>
          <span>{tr('場次版本')} {eventVersion}</span>
          <span>{tr('設定版本')} {controlVersion}</span>
          <span>{tr('結束時間')} {exact(event.endsAt)}</span>
          {cutoffs.map(k=><span key={k}>{labels[k]} {exact(event[k])}</span>)}
        </div>
      </details>}
      {!preview && cutoffs.map(k=>{
        const value = event[k]
        const locked = (k==='stayChangeUntil' && event.stayLocked) || (!!value && Date.parse(value)<=Date.now())
        return <div key={k} className="operations-field">
          {editable && (!assigned || event.canSetDeadlines || k==='closesAt' || k==='supplementUntil') ? <label>{labels[k]}
            <input type="datetime-local" step="1" disabled={busy || locked || !!failure}
              value={edits[k] ?? localTime(value)} onChange={e=>setEdits({...edits,[k]:e.target.value})}/>
          </label> : <strong>{labels[k]}</strong>}
          <small>{tr('目前最後受理時間為 {0}',display(value))}</small>
          {locked&&<small>{tr(k==='stayChangeUntil'&&event.stayLocked?'同房已鎖定':'已截止')}</small>}
        </div>
      })}
      {!plan && !failure && editable && Object.keys(edits).length>0 && <p role="alert" className="annual-callout annual-callout--warning">{tr('基本資料截止不得早於新增報名。海外及特殊狀況護照和住宿活動各自不得早於基本資料或晚於場次結束。新設或縮短期限請預留一分鐘以上。')}</p>}
      {failure && <p role="alert">{failure==='unknown' ? tr('無法確認是否已儲存，請返回排程核對各項期限，勿重複送出。') : tr('預覽失敗，請返回排程重新讀取。')}</p>}
      {preview && <>
        <strong>{tr('請核對場次與變動項目')} · {event.title}</strong>
        <div className="deadline-reference">
          <span>{tr('場次編號')} {preview.eventId}</span>
          <span>{tr('場次版本')} {preview.eventVersion}</span>
          <span>{tr('結束時間')} {exact(preview.endsAt)}</span>
          {preview.startsAt&&<span>{labels.startsAt} · {exact(preview.previous.startsAt)} → {exact(preview.startsAt)}</span>}
        </div>
        {cutoffs.map(k=><div key={k} className="deadline-review" data-changed={preview.changed.includes(k)}>
          <strong>{labels[k]} · {preview.changed.includes(k)?tr('變更'):tr('不變')}</strong>
          <small>{tr('原截止時間')} {exact(preview.previous[k])}</small>
          <small>{tr('新截止時間')} {exact(preview[k])}</small>
          <span>{tr('最後受理至 {0}',display(preview[k]))}</span>
        </div>)}
        <p>{tr('保留個人護照展延、退件、訂票限制、房位與原報名。')}</p>
      </>}
      {editable && !failure && <div className="toolbar-actions">
        {preview && <Button variant="secondary" isDisabled={busy} onPress={()=>setPreview(undefined)}>{tr('取消')}</Button>}
        <Button isDisabled={!valid} onPress={()=>send(!!preview)}>{preview?tr('確認儲存'):tr('預覽影響')}</Button>
      </div>}
    </div>}
  </section>
}

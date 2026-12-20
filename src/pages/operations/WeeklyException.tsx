import { AlertDialog, Button, DatePicker } from '@hallelujahhomechurch/ui'
import { useEffect, useId, useRef, useState } from 'react'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'

import { useAuth } from '../../auth/auth-context'
import { nextClosedDate, occurrenceStart, taipeiDate } from '../../lib/maintenance-occurrences'
import { operationFailure, type ResourceMaintenanceBlock } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { OperationNotice, type OperationFeedback } from './operation-feedback'

import { formatMaintenance, maintenanceLabels } from './maintenance-schedule'

const copy = {
  'zh-Hant': { open: '單次例外', date: '開放日期（台北時間）', hint: '選擇該次禁借的開始日期，其他週照常禁借。', submit: '開放這一次', excluded: '已開放日期', invalid: '請選擇仍未開始且尚未開放的每週時段。' },
  'zh-Hans': { open: '单次例外', date: '开放日期（台北时间）', hint: '选择该次禁借的开始日期，其他周照常禁借。', submit: '开放这一次', excluded: '已开放日期', invalid: '请选择仍未开始且尚未开放的每周时段。' },
  en: { open: 'Open one occurrence', date: 'Date to open (Taipei time)', hint: 'Choose the date this occurrence starts. Other weeks stay blocked.', submit: 'Open this occurrence', excluded: 'Dates already opened', invalid: 'Choose a future occurrence that has not already been opened.' },
  ja: { open: '1回だけ予約を開放', date: '開放する日付（台北時間）', hint: '対象の時間帯が始まる日を選んでください。他の週は予約不可のままです。', submit: 'この回を開放', excluded: '開放済みの日付', invalid: '開始前で、まだ開放されていない回を選んでください。' },
  ko: { open: '한 번만 예약 허용', date: '허용할 날짜(타이베이 시간)', hint: '해당 시간대가 시작되는 날짜를 선택하세요. 다른 주는 계속 예약이 제한됩니다.', submit: '이번 일정만 허용', excluded: '예약을 허용한 날짜', invalid: '아직 시작되지 않았고 예약이 제한된 주간 일정을 선택하세요.' },
}

type Props = {
  resourceName: string
  descriptionId: string
  onCancel: (block: ResourceMaintenanceBlock) => Promise<void>
  block: ResourceMaintenanceBlock; disabled: boolean; onUpdate: (next: ResourceMaintenanceBlock) => void }

export function WeeklyException({ block, disabled, onUpdate, onCancel, descriptionId, resourceName }: Props) {
  const { operationsApi } = useAuth()
  const { locale, messages } = useLocale()
  const labels = copy[locale]
  const schedule = maintenanceLabels[locale]
  const [confirmedVersion, confirm] = useState<number | null>(null)
  const [date, setDate] = useState(() => nextClosedDate(block, new Date()))
  const [feedback, setFeedback] = useState<OperationFeedback | 'invalidDate' | null>(null)
  const dateGroup = useRef<HTMLDivElement>(null)
  const active = useRef(false)
  const mounted = useRef(false)
  const hint = useId()
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const busy = feedback === 'pending' || feedback === 'loading'
  const needsReload = feedback === 'stale' || feedback === 'conflict' || feedback === 'reloadFailed'
  async function apply(reload: boolean) {
    if (active.current || disabled || confirmedVersion === block.version || (!reload && needsReload)) return
    const selectedDate = date
    if (!reload) {
      setDate(selectedDate)
      const start = selectedDate && occurrenceStart(block.startsAt, selectedDate)
      if (!start || start.getTime() <= Date.now() || block.excludedDates?.includes(selectedDate)) {
        setFeedback('invalidDate')
        dateGroup.current?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus()
        return
      }
    }
    active.current = true
    setFeedback(reload ? 'loading' : 'pending')
    try {
      const next = reload ? await operationsApi.getResourceMaintenanceBlock(block.id)
        : await operationsApi.releaseMaintenanceOccurrence(block.id, block.version, selectedDate)
      if (!mounted.current) return
      if (next.id !== block.id || next.resourceId !== block.resourceId) throw new Error('Unexpected maintenance block')
      if (!reload && !next.excludedDates?.includes(selectedDate)) {
        setFeedback('stale')
        return
      }
      onUpdate(next)
      setFeedback(reload ? null : 'saved')
    } catch (error) {
      if (!mounted.current) return
      if (reload) setFeedback('reloadFailed')
      else if (error instanceof OperationsApiError && error.status === 400) setFeedback('invalidDate')
      else setFeedback(operationFailure(error))
    } finally { active.current = false }
  }
  return <><div className="operations-weekly-exception">
    {block.excludedDates && block.excludedDates.length > 0 && <p>{labels.excluded} · {new Intl.ListFormat(locale, { type: 'unit' }).format(block.excludedDates)}</p>}
    {block.status === 'active' && <details><summary>{labels.open}</summary>
      <form aria-label={`${labels.open} · ${block.reason}`} onSubmit={event => { event.preventDefault(); void apply(false) }}>
        <p id={hint}>{labels.hint}</p>
        <div ref={dateGroup} aria-describedby={hint}>
          <DatePicker label={labels.date} isRequired minValue={taipeiDate(new Date(block.startsAt)).toString()}
            labels={{ calendar: labels.date, previous: messages.previous, next: messages.next }}
            isDisabled={disabled || busy || needsReload} value={date || null}
            onChange={value => { setDate(value ?? ''); setFeedback(null) }} />
        </div>
        <Button type="submit" size="sm" isDisabled={disabled || busy || needsReload || block.excludedDates?.includes(date)}>{labels.submit}</Button>
        {feedback === 'invalidDate' ? <span role="alert">{labels.invalid}</span>
          : <OperationNotice state={feedback} onReload={() => void apply(true)} reloadConflict/>}
      </form>
    </details>}
  </div>
    <Button size="sm" variant="ghost" className="resource-rule-cancel" aria-describedby={descriptionId}
      aria-label={schedule.cancelSeries + ' ' + block.reason}
      isDisabled={disabled || busy || needsReload} onPress={() => confirm(block.version)}>{schedule.cancelSeries}</Button>
    <AlertDialog isOpen={confirmedVersion === block.version && !disabled} onOpenChange={open => { if (!open) confirm(null) }}
      title={schedule.cancelSeries}
      description={[resourceName, block.reason, formatMaintenance(block, locale), schedule.zone].join(' · ')}
      confirmLabel={schedule.cancelSeries} cancelLabel={messages.back} onConfirm={async () => {
        if (active.current || disabled || needsReload || confirmedVersion !== block.version) return
        confirm(null)
        await onCancel(block)
      }} />
  </>
}

import { DatePicker, Select } from '@hallelujahhomechurch/ui'
import { useLocale } from '../../preferences/locale-context'

import { workspaceLabels } from './resource-workspace-labels'

const clockOptions = (length: number) => Array.from({length}, (_, index) => {
  const value = String(index).padStart(2, '0')
  return { id: value, label: value }
})
const hours = clockOptions(24)
const minutes = clockOptions(60)

type Props = {
  dateLabel: string
  timeLabel: string
  date: string
  time: string
  disabled: boolean
  onDate: (date: string) => void
  onTime: (time: string) => void
  invalid?: boolean
  hint?: string
}

export function MaintenanceDateTime({ dateLabel, timeLabel, date, time, disabled, onDate, onTime, invalid, hint }: Props) {
  const { locale, messages } = useLocale()
  const text = workspaceLabels[locale]
  const [hour, minute] = time.split(':')
  return <div className="resource-date-time">
    <DatePicker label={dateLabel} value={date || null} isRequired isDisabled={disabled}
      labels={{ calendar: dateLabel, previous: messages.previous, next: messages.next }} onChange={day => onDate(day ?? '')} />
    <fieldset className="resource-clock" aria-invalid={invalid || undefined} aria-describedby={hint}>
      <legend>{timeLabel}</legend>
      <div className="resource-clock-parts">
        <Select hideLabel label={timeLabel + ' · ' + text.hour} selectedKey={hour || undefined} placeholder="HH"
          items={hours} isDisabled={disabled} onSelectionChange={value => onTime(value + ':' + (minute || '00'))} />
        <span aria-hidden="true">:</span>
        <Select hideLabel label={timeLabel + ' · ' + text.minute} selectedKey={minute || undefined} placeholder="mm"
          items={minutes} isDisabled={disabled} onSelectionChange={value => onTime((hour || '00') + ':' + value)} />
      </div>
    </fieldset>
  </div>
}

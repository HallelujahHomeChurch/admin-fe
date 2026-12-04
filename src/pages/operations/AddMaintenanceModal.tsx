import { Button, Field, Modal } from '@hallelujahhomechurch/ui'
import { X } from 'lucide-react'
import type { FormEvent, ReactNode, RefObject } from 'react'
import { useLocale } from '../../preferences/locale-context'
import { MaintenanceDateTime } from './MaintenanceDateTime'
import { bookingDetailCopy } from './booking-detail-copy'
import { type emptyMaintenance, formatMaintenance, maintenanceInterval, maintenanceLabels } from './maintenance-schedule'
import { resourceLabels } from './resource-labels'
import { workspaceLabels } from './resource-workspace-labels'

type Draft = typeof emptyMaintenance

export function AddMaintenanceModal({ resourceName, draft, disabled, pending, invalidRange, endField, notice, timeHint, rangeError, onChange, onClose, onSubmit }: {
  resourceName: string; draft: Draft; disabled: boolean; pending: boolean; invalidRange: boolean
  endField: RefObject<HTMLDivElement | null>; notice: ReactNode; timeHint: string; rangeError: string
  onChange: (change: Partial<Draft>) => void; onClose: () => void; onSubmit: (event: FormEvent) => Promise<void>
}) {
  const { locale } = useLocale()
  const labels = resourceLabels[locale]
  const schedule = maintenanceLabels[locale]
  const text = workspaceLabels[locale]
  const interval = maintenanceInterval(draft.startDate + 'T' + draft.startTime, draft.endDate + 'T' + draft.endTime, draft.weekly)
  return <Modal isOpen onOpenChange={open => { if (!open && !pending) onClose() }}>
    <Modal.Backdrop className="modal-backdrop"><Modal.Container className="resource-maintenance-modal">
      <Modal.Dialog><Modal.Header><Modal.Heading>{labels.addMaintenance}</Modal.Heading><span>{resourceName}</span>
        <Button variant="ghost" aria-label={bookingDetailCopy[locale].close} isDisabled={pending} onPress={onClose}><X size={18} aria-hidden="true"/></Button>
      </Modal.Header><Modal.Body>
        <form className="resource-block-form" aria-label={labels.maintenance} onSubmit={event => void onSubmit(event)}>
          <fieldset className="operations-maintenance-frequency" disabled={disabled}>
            <legend>{schedule.frequency}</legend>
            <label><input type="radio" name="maintenance-frequency" checked={!draft.weekly} onChange={() => onChange({ weekly: false })} /> {schedule.once}</label>
            <label><input type="radio" name="maintenance-frequency" checked={draft.weekly} onChange={() => onChange({ weekly: true })} /> {schedule.weekly}</label>
          </fieldset>
          <Field label={labels.maintenanceReason} autoFocus name="reason" isRequired maxLength={1000} value={draft.reason} isDisabled={disabled} onChange={reason => onChange({ reason })} />
          <p className="operations-maintenance-time" id={timeHint}>{schedule.zone}{draft.weekly && ` · ${schedule.hint}`}</p>
          <div className="resource-range">
            <MaintenanceDateTime dateLabel={text.startDate} timeLabel={draft.weekly ? schedule.firstStart : labels.maintenanceStarts}
              date={draft.startDate} time={draft.startTime} hint={timeHint} disabled={disabled}
              onDate={startDate => onChange({startDate, endDate: !draft.endDate || draft.endDate === draft.startDate ? startDate : draft.endDate})}
              onTime={startTime => onChange({startTime})} />
            <div ref={endField}><MaintenanceDateTime dateLabel={text.endDate} timeLabel={draft.weekly ? schedule.firstEnd : labels.maintenanceEnds}
              date={draft.endDate} time={draft.endTime} disabled={disabled}
              invalid={invalidRange} hint={invalidRange ? rangeError : timeHint}
              onDate={endDate => onChange({endDate})} onTime={endTime => onChange({endTime})} /></div>
          </div>
          {interval && <output className="resource-rule-preview">{formatMaintenance(interval, locale)}</output>}
          {notice}
          <div className="modal-actions">
            <Button type="button" variant="secondary" isDisabled={pending} onPress={onClose}>{labels.cancel}</Button>
            <Button type="submit" isDisabled={disabled}>{labels.addMaintenance}</Button>
          </div>
        </form>
      </Modal.Body></Modal.Dialog>
    </Modal.Container></Modal.Backdrop>
  </Modal>
}

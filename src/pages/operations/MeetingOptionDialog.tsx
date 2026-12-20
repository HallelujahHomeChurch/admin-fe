import { Button, Modal } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/auth-context'
import { useLocale } from '../../preferences/locale-context'
import type { ChurchUnit, OperationsResource } from '../../lib/operations-api'
import { OperationNotice, type OperationFeedback } from './operation-feedback'

type Props = {
  kind: 'unit' | 'venue'
  onClose: () => void
  onDirtyChange: (dirty: boolean) => void
  onPending: (pending: boolean) => void
  onUnit: (unit: ChurchUnit) => void
  onVenue: (venue: OperationsResource) => void
  onOptions: (units: ChurchUnit[], venues: OperationsResource[]) => void
}
const refreshOptions = {
  'zh-Hant': '更新選項', 'zh-Hans': '更新选项', en: 'Refresh options', ja: '選択肢を更新', ko: '선택 목록 새로 고침',
}
const unknown = {
  'zh-Hant': '無法確認建立結果，請先更新選項並核對。',
  'zh-Hans': '无法确认创建结果，请先更新选项并核对。',
  en: 'Creation not confirmed. Refresh and check the options first.',
  ja: '作成結果が不明です。選択肢を更新して確認してください。',
  ko: '생성 결과를 확인할 수 없습니다. 선택 목록을 새로 고쳐 확인하세요.',
}

export function MeetingOptionDialog({kind, onClose, onDirtyChange, onPending, onUnit, onVenue, onOptions}: Props) {
  const { messages, locale } = useLocale()
  const { operationsApi } = useAuth()
  const [key, setKey] = useState('')
  const [name, setName] = useState('')
  const [timezone, setTimezone] = useState('Asia/Taipei')
  const [feedback, setFeedback] = useState<OperationFeedback | null>(null)
  const [uncertain, setUncertain] = useState(false)
  const request = useRef<{payload: string; key: string} | null>(null)
  const active = useRef(false)
  const mounted = useRef(false)
  const venue = kind === 'venue'
  const title = venue ? messages.createVenue : messages.createChurchUnit
  const busy = feedback === 'pending' || feedback === 'loading'
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => onDirtyChange(Boolean(key || name || timezone !== 'Asia/Taipei')), [key, name, timezone, onDirtyChange])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (active.current || !name.trim() || (venue && (!key.trim() || !timezone.trim()))) return
    active.current = true
    onPending(true)
    setFeedback(uncertain ? 'loading' : 'pending')
    try {
      if (uncertain) {
        const options = await operationsApi.getOperationOptions('meetings')
        if (mounted.current) onOptions(options.orgUnits, options.resources.filter(item => item.kind === 'venue'))
        return
      }
      const input = venue
        ? {key: key.trim(), name: name.trim(), kind: 'venue' as const, timezone: timezone.trim(), visibility: 'public' as const}
        : {kind: 'church' as const, name: name.trim()}
      const payload = JSON.stringify(input)
      if (request.current?.payload !== payload) request.current = { payload, key: crypto.randomUUID() }
      if (input.kind === 'venue') {
        const created = await operationsApi.createOperationsResource(input, request.current.key)
        if (mounted.current) onVenue(created)
      } else {
        const created = await operationsApi.createChurchUnit(input, request.current.key)
        if (mounted.current) onUnit(created)
      }
    } catch (error) {
      if (!mounted.current) return
      const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0
      if (uncertain) setFeedback('reloadFailed')
      else if (status >= 400 && status < 500 && status !== 408) setFeedback(status === 409 ? 'conflict' : 'failed')
      else { setFeedback(null); setUncertain(true) }
    } finally {
      active.current = false
      if (mounted.current) onPending(false)
    }
  }
  return <Modal isOpen onOpenChange={open => { if (!open && !busy) onClose() }}>
    <Modal.Backdrop className="modal-backdrop"><Modal.Container className="operations-resource-settings">
      <Modal.Dialog className="operations-resource-settings-dialog">
        <Modal.Header><Modal.Heading>{title}</Modal.Heading></Modal.Header>
        <Modal.Body className="operations-resource-settings-body">
          <form aria-label={title} onSubmit={submit} className="grid gap-4">
            {venue && <label className="operations-field">{messages.stableKey}<input autoFocus required disabled={busy || uncertain} value={key} onChange={event => setKey(event.currentTarget.value)} /></label>}
            <label className="operations-field">{messages.name}<input autoFocus={!venue} required disabled={busy || uncertain} value={name} onChange={event => setName(event.currentTarget.value)} /></label>
            {venue && <>
              <label className="operations-field">{messages.meetingTimezone}<input required disabled={busy || uncertain} value={timezone} onChange={event => setTimezone(event.currentTarget.value)} /></label>
              <p>{messages.visibility} · {messages.publicVisibility}</p>
            </>}
            {uncertain && !feedback && <p role="alert">{unknown[locale ?? 'en']}</p>}
            <OperationNotice state={feedback} />
            <div className="modal-actions">
              <Button type="button" variant="ghost" isDisabled={busy} onPress={onClose}>{messages.cancel}</Button>
              <Button type="submit" isDisabled={busy}>{uncertain ? refreshOptions[locale ?? 'en'] : messages.create}</Button>
            </div>
          </form>
        </Modal.Body>
      </Modal.Dialog>
    </Modal.Container></Modal.Backdrop>
  </Modal>
}

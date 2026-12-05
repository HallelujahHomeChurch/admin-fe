import {Button, Modal} from '@hallelujahhomechurch/ui'
import {useEffect, useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {useLocale} from '../../preferences/locale-context'
import {recordingLabels} from './labels'
import {editorLabels} from './editor-labels'

export function RecordingRetentionControl({permanent, ready, disabled, now, onChange}: {
  permanent: boolean
  ready: boolean
  disabled: boolean
  now: number
  onChange: (permanent: boolean) => Promise<void>
}) {
  const {cmsApi} = useAuth()
  const {locale, messages} = useLocale()
  const t = editorLabels[locale]
  const [open, setOpen] = useState(false)
  const [days, setDays] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    cmsApi.getRecordingRetentionPolicy(controller.signal).then(policy => {
      if (!controller.signal.aborted) setDays(policy.retentionDays)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [cmsApi, open])

  const estimate = days === null ? '' : new Date(now + days * 86_400_000).toLocaleString(locale, {
    timeZone: 'Asia/Taipei', dateStyle: 'medium', timeStyle: 'short',
  })
  return <>
    <Button variant="outline" isDisabled={disabled} onPress={() => {
      if (!permanent) { void onChange(true); return }
      setDays(null); setFailed(false); setOpen(true)
    }}>{permanent ? t.endPermanent : t.keepPermanently}</Button>
    <Modal isOpen={open} onOpenChange={setOpen}><Modal.Backdrop className="modal-backdrop">
      <Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
        <Modal.Header><Modal.Heading>{t.endPermanent}</Modal.Heading></Modal.Header>
        <Modal.Body>
          {failed ? <p role="alert">{recordingLabels[locale].loadError}</p> : <p role="status">
            {days === null ? messages.loading : (ready ? t.resetPeriod : t.pendingResetPeriod).replace('{days}', String(days)).replace('{date}', estimate)}
          </p>}
        </Modal.Body>
        <Modal.Footer className="modal-actions">
          <Button variant="tertiary" onPress={() => setOpen(false)}>{messages.cancel}</Button>
          <Button isDisabled={disabled || days === null} onPress={() => { setOpen(false); void onChange(false) }}>{t.endPermanent}</Button>
        </Modal.Footer>
      </Modal.Dialog></Modal.Container>
    </Modal.Backdrop></Modal>
  </>
}

import {ChatDefaultSetting} from './StudioChatSetting'
import {Button, Modal} from '@hallelujahhomechurch/ui'
import {useEffect, useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {useLocale} from '../../preferences/locale-context'
import {LiveCoverSettingsEditor} from './LiveCoverSettingsEditor'

export function BroadcastDefaultsSettings({onDirtyChange, confirmDiscard}: {
  onDirtyChange: (dirty: boolean) => void
  confirmDiscard: (action: () => void, dirty?: boolean) => void
}) {
  const {cmsApi, profile} = useAuth()
  const {locale, messages} = useLocale()
  const title = locale === 'en' ? 'Broadcast defaults' : locale === 'zh-Hans' ? '直播默认设置' : '直播預設設定'
  const canEdit = hasPermission(profile, 'cms:recordings:write') && hasPermission(profile, 'cms:recordings:publish')
  const [open, setOpen] = useState(false)
  const [dirty, setDirty] = useState(false)
  useEffect(() => {onDirtyChange(open && dirty)}, [open, dirty, onDirtyChange])
  const close = () => confirmDiscard(() => setOpen(false), dirty)

  return <>
    <Button variant="secondary" onPress={() => setOpen(true)}>{title}</Button>
    <Modal isOpen={open} onOpenChange={value => {if (!value) close()}}>
      <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
        <Modal.Header><Modal.Heading>{title}</Modal.Heading></Modal.Header>
        <Modal.Body className="modal-form-grid">
          {open ? <ChatDefaultSetting editable={canEdit}/> : null}
          {open ? <LiveCoverSettingsEditor api={cmsApi} scope="defaults" disabled={!canEdit} onDirtyChange={setDirty}/> : null}
        </Modal.Body>
        <Modal.Footer className="modal-actions"><Button variant="tertiary" onPress={close}>{messages.cancel}</Button></Modal.Footer>
      </Modal.Dialog></Modal.Container></Modal.Backdrop>
    </Modal>
  </>
}

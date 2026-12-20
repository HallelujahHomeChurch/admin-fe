import {Button, Modal} from '@hallelujahhomechurch/ui'

import type {NotificationTemplate} from '../lib/campaign-contract'
import {useLocale} from '../preferences/locale-context'

export function TemplateSelectorDialog({isOpen, onOpenChange, onSelect, canReadBulletins}: {canReadBulletins: boolean; isOpen: boolean; onOpenChange: (open: boolean) => void; onSelect: (template: NotificationTemplate) => void}) {
  const {messages} = useLocale()
  const templates: {id: NotificationTemplate; label: string}[] = [
    {id: 'custom', label: messages.blankNotification},
    {id: 'weekly_bulletin_general', label: messages.generalBulletinNotification},
    {id: 'weekly_bulletin_children', label: messages.childrenBulletinNotification},
  ]
  return <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
    <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
      <Modal.Header><Modal.Heading>{messages.selectNotificationTemplate}</Modal.Heading></Modal.Header>
      <Modal.Body className="template-selector-grid">{templates.filter(template => template.id === 'custom' || canReadBulletins).map((template) => <Button key={template.id} variant="outline" onPress={() => onSelect(template.id)}>{template.label}</Button>)}</Modal.Body>
      <Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary">{messages.cancel}</Button></Modal.Footer>
    </Modal.Dialog></Modal.Container></Modal.Backdrop>
  </Modal>
}

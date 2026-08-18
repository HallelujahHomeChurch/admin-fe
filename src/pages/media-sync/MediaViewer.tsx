import { Button, Modal } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'

import type { ManagedContentTicket, ManagedMediaItem, MediaSyncApi } from '../../lib/media-sync-api'

type MediaViewerProps = {
  api: MediaSyncApi
  collectionId: string
  item: ManagedMediaItem | null
  onClose: () => void
}

export function MediaViewer({ api, collectionId, item, onClose }: MediaViewerProps) {
  const contentRef = useRef<HTMLDivElement>(null)
  const [ticket, setTicket] = useState<ManagedContentTicket | null>(null)
  const [error, setError] = useState(false)

  function clearMedia() {
    for (const media of contentRef.current?.querySelectorAll('audio, video') ?? []) {
      const player = media as HTMLMediaElement
      player.pause()
    }
    for (const element of contentRef.current?.querySelectorAll('[src]') ?? []) {
      element.removeAttribute('src')
    }
  }

  function close() {
    clearMedia()
    setTicket(null)
    setError(false)
    onClose()
  }

  useEffect(() => {
    setTicket(null)
    setError(false)
    if (!item) return
    let active = true
    void api.issueCollectionItemTickets(collectionId, [item.id])
      .then((result) => {
        if (!active) return
        const fresh = result.tickets.find((candidate) => candidate.itemId === item.id)
        if (fresh) setTicket(fresh)
        else setError(true)
      })
      .catch(() => {
        if (active) setError(true)
      })
    return () => {
      active = false
      clearMedia()
    }
  }, [api, collectionId, item])

  if (!item) return null

  return (
    <Modal isOpen onOpenChange={(open) => !open && close()}>
      <Modal.Backdrop className="modal-backdrop">
        <Modal.Container className="modal-container media-viewer-container" placement="center">
          <Modal.Dialog className="modal-dialog media-viewer-dialog">
            <Modal.Header>
              <Modal.Heading>{item.displayName}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <div className="media-viewer-content" ref={contentRef}>
                {error ? <p role="alert">無法載入預覽，請重試。</p> : null}
                {!error && !ticket ? <p>載入預覽中…</p> : null}
                {ticket ? <ViewerContent item={item} ticket={ticket} /> : null}
              </div>
            </Modal.Body>
            <Modal.Footer className="modal-actions">
              {ticket ? (
                <a className="hhc-button hhc-button--outline hhc-button--md" download={item.displayName} href={ticket.contentUrl}>
                  下載
                </a>
              ) : null}
              <Button variant="ghost" onPress={close}>關閉</Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}

function ViewerContent({ item, ticket }: { item: ManagedMediaItem; ticket: ManagedContentTicket }) {
  if (item.mimeType.startsWith('image/')) {
    return <img alt={item.displayName} data-testid="viewer-image" src={ticket.contentUrl} />
  }
  if (item.mimeType.startsWith('video/')) {
    return <video controls data-testid="viewer-video" src={ticket.contentUrl} />
  }
  if (item.mimeType.startsWith('audio/')) {
    return <audio controls data-testid="viewer-audio" src={ticket.contentUrl} />
  }
  if (item.mimeType === 'application/pdf') {
    return <embed data-testid="viewer-pdf" src={ticket.contentUrl} type="application/pdf" />
  }
  return (
    <dl className="detail-list media-viewer-metadata">
      <div><dt>檔案類型</dt><dd>{item.mimeType}</dd></div>
      <div><dt>檔案大小</dt><dd>{formatBytes(item.sizeBytes)}</dd></div>
      <div><dt>建立時間</dt><dd>{new Date(item.createdAt).toLocaleString()}</dd></div>
    </dl>
  )
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${Math.round(bytes / 1024 / 1024)} MB`
}

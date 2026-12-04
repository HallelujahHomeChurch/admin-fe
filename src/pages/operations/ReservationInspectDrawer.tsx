import { Button, Drawer } from '@hallelujahhomechurch/ui'
import { X } from 'lucide-react'
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useLocale } from '../../preferences/locale-context'
import { bookingDetailCopy } from './booking-detail-copy'
import { reservationLabels } from './reservation-labels'
import { reviewCopy } from './reservation-review-copy'
import { reservationDetailPath } from './resource-routes'

const compactQuery = '(max-width: 900px)'
function subscribeCompact(listener: () => void) {
  const media = window.matchMedia?.(compactQuery)
  media?.addEventListener('change', listener)
  return () => media?.removeEventListener('change', listener)
}

export function ReservationInspectDrawer({ id, children, onClose }: { id: string; children: ReactNode; onClose: () => void }) {
  const { locale } = useLocale()
  const location = useLocation()
  const title = reservationLabels[locale].details
  const close = bookingDetailCopy[locale].close
  const compact = useSyncExternalStore(subscribeCompact, () => window.matchMedia?.(compactQuery).matches ?? false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [id, compact])
  const body = <>
    {children}
    <footer className="reservation-inspect-footer">
      <Link className="text-link" state={{ fromReservationList: true }} to={{ pathname: reservationDetailPath(id), search: location.search }}>{reviewCopy[locale].full}</Link>
      <Button size="sm" variant="outline" onPress={onClose}>{close}</Button>
    </footer>
  </>
  if (compact) return <Drawer placement="right" title={title} closeLabel={close} isOpen onOpenChange={open => { if (!open) onClose() }}>
    <div className="reservation-inspect-mobile">{body}</div>
  </Drawer>
  return <aside aria-label={title} className="reservation-inspect-panel" onKeyDown={event => { if (event.key === 'Escape') onClose() }}>
    <header><h2 tabIndex={-1} ref={heading}>{title}</h2><Button size="sm" variant="ghost" aria-label={close} onPress={onClose}><X size={18} /></Button></header>
    {body}
  </aside>
}

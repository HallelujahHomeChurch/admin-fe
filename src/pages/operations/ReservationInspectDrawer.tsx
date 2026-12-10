import { Drawer } from '@hallelujahhomechurch/ui'
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useLocale } from '../../preferences/locale-context'
import { bookingDetailCopy } from './booking-detail-copy'
import { reservationLabels } from './reservation-labels'
import { reviewCopy } from './reservation-review-copy'
import { reservationDetailPath } from './resource-routes'

export function ReservationInspectDrawer({ id, children, onClose }: { id: string; children: ReactNode; onClose: () => void }) {
  const { locale } = useLocale()
  const location = useLocation()
  return <Drawer placement="right" title={reservationLabels[locale].details} closeLabel={bookingDetailCopy[locale].close}
    isOpen onOpenChange={open => { if (!open) onClose() }}>
    <div className="reservation-inspect-content">
      {children}
      <footer className="reservation-inspect-footer">
        <Link className="text-link" state={{ fromReservationList: true }} to={{ pathname: reservationDetailPath(id), search: location.search }}>{reviewCopy[locale].full}</Link>
      </footer>
    </div>
  </Drawer>
}

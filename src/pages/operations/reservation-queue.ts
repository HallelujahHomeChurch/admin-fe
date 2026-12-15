import type { ResourceReservation } from '../../lib/operations-api'

export function reviewTime(reservation: ResourceReservation) {
  return Date.parse(reservation.pendingReschedule?.startsAt ?? reservation.startsAt)
}

export function awaitsReview(reservation: ResourceReservation) {
  return reservation.status === 'requested' || (reservation.status === 'approved' && Boolean(reservation.pendingReschedule))
}

export function reviewDeadline(reservation: ResourceReservation) {
  if (reservation.reviewDeadline) return Date.parse(reservation.reviewDeadline)
  return Math.min(Date.parse(reservation.startsAt), reviewTime(reservation))
}

export function reviewExpired(reservation: ResourceReservation, now: number) {
  if (reservation.reviewOutcome === 'expired' || reservation.reviewOutcome === 'change_expired') return true
  if (!awaitsReview(reservation)) return false
  if (reservation.reviewExpired) return true
  // Only legacy responses lack an Operations decision. A skewed browser clock
  // must never override an explicit action list or authorize an expired review.
  return reservation.availableActions === undefined && reservation.reviewOutcome !== 'pending' && reviewDeadline(reservation) <= now
}

export const queueLabels = {
  'zh-Hant': { view: '預約清單範圍', queue: '待處理', all: '全部', empty: '目前沒有待處理的預約。', expired: '已逾時', changeExpired: '改期申請已逾時' },
  'zh-Hans': { view: '预约列表范围', queue: '待处理', all: '全部', empty: '目前没有待处理的预约。', expired: '已逾时', changeExpired: '改期申请已逾时' },
  en: { view: 'Reservations to show', queue: 'Needs review', all: 'All reservations', empty: 'No reservations need review.', expired: 'Expired', changeExpired: 'Time change expired' },
  ja: { view: '予約の表示範囲', queue: '要対応', all: 'すべての予約', empty: '対応が必要な予約はありません。', expired: '期限切れ', changeExpired: '変更申請は期限切れ' },
  ko: { view: '예약 표시 범위', queue: '검토 필요', all: '전체 예약', empty: '검토할 예약이 없습니다.', expired: '기한 만료', changeExpired: '변경 요청 기한 만료' },
}

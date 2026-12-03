import { Button, DataTableFrame, Modal, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { useEffect, useMemo, useRef, useState } from 'react'

import { useAuth } from '../../auth/auth-context'
import { AdminListPageLayout } from '../../components/patterns'
import { hasPermission } from '../../lib/access-control'
import { operationFailure, type OperationsResource, type ResourceReservation } from '../../lib/operations-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useLocale } from '../../preferences/locale-context'
import { VehicleReturnDetail } from './VehicleReturnDetail'
import { bookingDetailCopy } from './booking-detail-copy'
import { bookingLabels } from './booking-policy-labels'
import { awaitsReview, queueLabels, reviewDeadline, reviewExpired, reviewTime } from './reservation-queue'
import { OperationNotice, type OperationFeedback } from './operation-feedback'

const copy = {
  'zh-Hant': { statuses: { requested: '待審核', approved: '已成立', rejected: '未核准', cancelled: '已取消' }, title: '預約申請', description: '查看場地與車輛的申請人、借用用途與時段，並處理待審核的預約。', resource: '場地或車輛', requester: '申請人', purpose: '用途', time: '時間', status: '狀態', actions: '操作', approve: '核准', reject: '拒絕', cancel: '取消', view: '查看', details: '預約詳細資料', created: '建立時間', updated: '更新時間', close: '關閉', empty: '尚無預約申請。', error: '無法載入預約。' },
  'zh-Hans': { statuses: { requested: '待审核', approved: '已成立', rejected: '未核准', cancelled: '已取消' }, title: '预约申请', description: '查看场地与车辆的申请人、借用用途与时段，并处理待审核的预约。', resource: '场地或车辆', requester: '申请人', purpose: '用途', time: '时间', status: '状态', actions: '操作', approve: '核准', reject: '拒绝', cancel: '取消', view: '查看', details: '预约详细资料', created: '建立时间', updated: '更新时间', close: '关闭', empty: '尚无预约申请。', error: '无法加载预约。' },
  en: { statuses: { requested: 'Awaiting review', approved: 'Confirmed', rejected: 'Rejected', cancelled: 'Cancelled' }, title: 'Booking requests', description: 'Review venue and vehicle booking requests, requesters, purposes, and scheduled times.', resource: 'Venue or vehicle', requester: 'Requester', purpose: 'Purpose', time: 'Time', status: 'Status', actions: 'Actions', approve: 'Approve', reject: 'Reject', cancel: 'Cancel', view: 'View', details: 'Reservation details', created: 'Created', updated: 'Updated', close: 'Close', empty: 'No reservation requests.', error: 'Reservations could not be loaded.' },
  ja: { statuses: { requested: '審査待ち', approved: '予約確定', rejected: '却下', cancelled: '取消済み' }, title: '予約申請', description: '会場・車両の予約申請、申請者、用途、利用時間を確認します。', resource: '会場・車両', requester: '申請者', purpose: '用途', time: '時間', status: '状態', actions: '操作', approve: '承認', reject: '却下', cancel: 'キャンセル', view: '表示', details: '予約の詳細', created: '作成日時', updated: '更新日時', close: '閉じる', empty: '予約申請はありません。', error: '予約を読み込めません。' },
  ko: { statuses: { requested: '검토 대기', approved: '예약 확정', rejected: '거절됨', cancelled: '취소됨' }, title: '예약 신청', description: '장소와 차량 예약 신청, 신청자, 용도, 사용 시간을 검토합니다.', resource: '장소 및 차량', requester: '신청자', purpose: '용도', time: '시간', status: '상태', actions: '작업', approve: '승인', reject: '거절', cancel: '취소', view: '보기', details: '예약 세부 정보', created: '생성', updated: '업데이트', close: '닫기', empty: '예약 신청이 없습니다.', error: '예약을 불러올 수 없습니다.' },
} as const

export function ReservationListPage() {
  const { api, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const details = bookingDetailCopy[locale]
  const policy = bookingLabels[locale]
  const refreshGeneration = useRef(0)
  const [reservations, setReservations] = useState<ResourceReservation[]>([])
  const [resources, setResources] = useState<OperationsResource[]>([])
  const [detail, setDetail] = useState<ResourceReservation | null>(null)
  const [users, setUsers] = useState<Record<string, string>>({})
  const [error, setError] = useState(false)
  const [feedback, setFeedback] = useState<Record<string, OperationFeedback | undefined>>({})
  const acting = useRef(new Set<string>())
  const [loading, setLoading] = useState(true)
  const [sort, setSort] = useState<{ key: 'resource' | 'requester' | 'purpose' | 'time' | 'status'; direction: SortDirection } | null>(null)
  const [scope, setScope] = useState<'queue' | 'all'>('queue')
  const [now, setNow] = useState(Date.now)
  const [lastSaved, setLastSaved] = useState<string | null>(null)
  const queue = queueLabels[locale]
  useEffect(() => {
    const update = () => setNow(Date.now())
    const current = Date.now()
    // A suspended tab may wake after the deadline; refresh both on the timer and on return.
    const deadlines = reservations.filter(awaitsReview).map(reviewDeadline)
    const next = deadlines.reduce((soonest, value) => value > current ? Math.min(soonest, value) : soonest, Infinity)
    if (deadlines.some(value => value > now && value <= current)) update()
    const timer = Number.isFinite(next) ? window.setTimeout(update, Math.min(next - current, 2_147_483_647)) : undefined
    document.addEventListener('visibilitychange', update)
    window.addEventListener('focus', update)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('focus', update)
    }
  }, [reservations, now])
  const globalApproval = hasPermission(profile, 'operations:reservations:approve')
  const canReview = (reservation: ResourceReservation) => globalApproval || reservation.canReview === true

  const rows = useMemo(() => scope === 'all' ? reservations : reservations.filter(item =>
    awaitsReview(item) && !reviewExpired(item, now) || (globalApproval || item.canReview) && item.vehicleReturn?.condition === 'issue' && !item.vehicleReturn.resolvedAt
  ), [scope, reservations, now, globalApproval])
  // Directory entries are scoped to visible requester UUIDs; clock ticks need no extra lookup.
  const visibleRequesterIds = [...new Set(rows.map(item => item.requesterUserId))].sort().join(',')
  useEffect(() => {
    const controller = new AbortController()
    const ids = visibleRequesterIds ? visibleRequesterIds.split(',') : []
    setUsers({})
    void Promise.all(ids.map(async id => {
      try { return [id, (await api.getMembershipDirectoryUser(id, controller.signal)).email] as const }
      catch { return null }
    })).then(entries => {
      if (!controller.signal.aborted) setUsers(Object.fromEntries(entries.filter(entry => entry !== null)))
    })
    return () => controller.abort()
  }, [api, visibleRequesterIds])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(false)
    void Promise.all([operationsApi.listResourceReservations({ signal: controller.signal }), operationsApi.getOperationOptions('reservations', controller.signal)])
      .then(([nextReservations, options]) => {
        if (controller.signal.aborted) return
        setReservations(nextReservations)
        setResources(options.resources)
      })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [api, operationsApi])

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id')
    if (!id) return
    const controller = new AbortController()
    void operationsApi.getResourceReservation(id, controller.signal).then(item => {
      if (!controller.signal.aborted) setDetail(item)
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [operationsApi])

  function replaceReservation(next: ResourceReservation) {
    setReservations((current) => current.map((item) => item.id === next.id ? next : item))
    setDetail((current) => current?.id === next.id ? next : current)
  }

  async function runAction(reservation: ResourceReservation, success: 'saved' | undefined, onFailure: (error: unknown) => OperationFeedback, action: () => Promise<ResourceReservation>) {
    const id = reservation.id
    if (!canReview(reservation) || acting.current.has(id)) return
    acting.current.add(id)
    setLastSaved(null)
    setFeedback((current) => ({ ...current, [id]: success ? 'pending' : 'loading' }))
    try {
      const updated = await action()
      replaceReservation(updated)
      if (success) {
        setLastSaved(id)
        const generation = ++refreshGeneration.current
        // A decision changes conflicts on other pending requests even when their versions stay unchanged.
        try {
          const refreshed = await operationsApi.listResourceReservations({})
          if (generation === refreshGeneration.current) {
            setReservations(current => {
              const byID = new Map(current.map(item => [item.id, item]))
              return refreshed.map(latest => {
                const item = byID.get(latest.id)
                return item && item.version > latest.version ? item : latest
              })
            })
          }
        } catch { setError(true) }
      }
      setFeedback((current) => ({ ...current, [id]: success }))
    } catch (error) {
      setFeedback((current) => ({ ...current, [id]: onFailure(error) }))
    } finally {
      acting.current.delete(id)
    }
  }

  function transition(reservation: ResourceReservation, action: 'approve' | 'reject' | 'cancel') {
    const state = feedback[reservation.id]
    if (state === 'stale' || state === 'reloadFailed' || (action === 'approve' && reviewExpired(reservation, Date.now()))) return
    return runAction(reservation, 'saved', operationFailure, () => operationsApi[`${action}ResourceReservation`](reservation.id, reservation.version))
  }

  async function inspect(reservation: ResourceReservation) {
    try { setDetail(await operationsApi.getResourceReservation(reservation.id)) }
    catch { setError(true) }
  }

  const resourceById = new Map(resources.map((resource) => [resource.id, resource]))
  const visibleReservations = sort ? sortTableRows(rows, (reservation) => ({
    resource: resourceById.get(reservation.resourceId)?.name ?? reservation.resourceId,
    requester: users[reservation.requesterUserId] ?? reservation.requesterUserId, purpose: reservation.purpose,
    time: reviewTime(reservation), status: labels.statuses[reservation.status],
  })[sort.key], sort.direction, locale) : scope === 'queue' ? [...rows].sort((a, b) => reviewTime(a) - reviewTime(b)) : rows
  const header = (key: typeof sort extends { key: infer K } | null ? K : never, label: string, firstDirection: SortDirection = 'asc') => <SortableColumnHeader direction={sort?.key === key ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, key, firstDirection))}>{label}</SortableColumnHeader>
  return (
    <>
      <AdminListPageLayout
        className="operations-reservation-list"
        title={labels.title}
        countLabel={`${visibleReservations.length}`}
        toolbarLeft={(
          <div className="operations-review-toolbar">
            <fieldset className="operations-review-scope"><legend className="sr-only">{queue.view}</legend>
              {(['queue', 'all'] as const).map(value => <label key={value}><input type="radio" name="reservation-scope" checked={scope === value}
                onChange={() => { setScope(value); setSort(null); setLastSaved(null) }} />{queue[value]}</label>)}
            </fieldset>
            {lastSaved && !visibleReservations.some(item => item.id === lastSaved) && <OperationNotice state="saved" />}
          </div>
        )}
        notices={error ? <div className="error-notice" role="alert">{labels.error}</div> : null}
      >
        <DataTableFrame className="cms-list-frame"><table className="data-table" aria-busy={loading}><thead><tr>{header('resource', labels.resource)}{header('requester', labels.requester)}{header('purpose', labels.purpose)}{header('time', labels.time, 'desc')}{header('status', labels.status)}<th data-sort-excluded="action">{labels.actions}</th></tr></thead><tbody>
          {visibleReservations.map((reservation) => {
            const state = feedback[reservation.id]
            const blocked = state === 'pending' || state === 'loading' || state === 'stale' || state === 'reloadFailed'
            const zone = resourceById.get(reservation.resourceId)?.timezone || 'UTC'
            const clock = new Intl.DateTimeFormat(locale, {timeZone: zone, dateStyle: 'medium', timeStyle: 'short'})
            const formatTime = (value: string) => {
              const timestamp = Date.parse(value)
              return Number.isFinite(timestamp) ? clock.format(timestamp) : '—'
            }
            const expired = reviewExpired(reservation, now)
            const proposed = reservation.pendingReschedule
            const approve = proposed ? policy.approveChange : labels.approve
            const reject = proposed ? policy.rejectChange : labels.reject
            return <tr key={reservation.id}>
              <td data-label={labels.resource}>{resourceById.get(reservation.resourceId)?.name ?? reservation.resourceId}</td>
              <td data-label={labels.requester}>{users[reservation.requesterUserId] ?? reservation.requesterUserId}</td>
              <td data-label={labels.purpose}><strong>{reservation.purpose}</strong></td>
              <td data-label={labels.time}>{formatTime(reservation.startsAt)} – {formatTime(reservation.endsAt)} · {zone}
                {proposed && <div>{policy.requestedTime} {formatTime(proposed.startsAt)} – {formatTime(proposed.endsAt)}</div>}
              </td>
              <td data-label={labels.status}><StatusBadge tone={reservation.status === 'approved' ? 'success' : reservation.status === 'requested' ? 'warning' : 'neutral'}>{expired && !proposed ? queue.expired : labels.statuses[reservation.status]}</StatusBadge>
                {canReview(reservation) && reservation.vehicleReturn?.condition === 'issue' && !reservation.vehicleReturn.resolvedAt && <div>{details.attention}</div>}
                {expired && proposed && <div>{queue.changeExpired}</div>}{reservation.hasConflict && <div>{policy.conflict}</div>}</td>
              <td>
                <div className="operations-reservation-actions">
                  <Button size="sm" variant="outline" aria-label={`${labels.view} ${reservation.purpose}`} onPress={() => void inspect(reservation)}>{labels.view}</Button>
                  {canReview(reservation) && (reservation.status === 'requested' || proposed) ? <>
                    {!expired && <Button size="sm" isDisabled={blocked || reservation.hasConflict} aria-label={`${approve} ${reservation.purpose}`} onPress={() => void transition(reservation, 'approve')}>{approve}</Button>}
                    <Button size="sm" isDisabled={blocked} variant="danger" aria-label={`${reject} ${reservation.purpose}`} onPress={() => void transition(reservation, 'reject')}>{reject}</Button>
                  </> : null}
                  {canReview(reservation) && reservation.status === 'approved' && !reservation.vehicleReturn ? <Button size="sm" isDisabled={blocked} variant="danger" aria-label={`${labels.cancel} ${reservation.purpose}`} onPress={() => void transition(reservation, 'cancel')}>{labels.cancel}</Button> : null}
                </div>
                <OperationNotice state={state} onReload={() => void runAction(reservation, undefined, () => 'reloadFailed', () => operationsApi.getResourceReservation(reservation.id))} />
              </td>
            </tr>
          })}
          {!loading && !error && !visibleReservations.length ? <tr><td className="empty-table-cell" colSpan={6}>{scope === 'queue' ? queue.empty : labels.empty}</td></tr> : null}
        </tbody></table></DataTableFrame>
      </AdminListPageLayout>
      {detail && <Modal isOpen onOpenChange={open => { if (!open) setDetail(null) }}>
        <Modal.Backdrop className="modal-backdrop"><Modal.Container className="operations-resource-settings"><Modal.Dialog className="operations-resource-settings-dialog">
          <Modal.Header><Modal.Heading>{labels.details}</Modal.Heading><Button variant="ghost" onPress={() => setDetail(null)}>{labels.close}</Button></Modal.Header>
          <Modal.Body className="operations-resource-settings-body">
            <dl className="data-request-facts">
              <div><dt>{labels.resource}</dt><dd>{resourceById.get(detail.resourceId)?.name ?? detail.resourceName ?? detail.resourceId}</dd></div>
              <div><dt>{labels.requester}</dt><dd>{users[detail.requesterUserId] ?? detail.requesterUserId}</dd></div>
              <div><dt>{labels.purpose}</dt><dd>{detail.purpose}</dd></div>
              <div><dt>{labels.status}</dt><dd>{reviewExpired(detail, now) ? (detail.pendingReschedule ? `${labels.statuses[detail.status]} · ${queue.changeExpired}` : queue.expired) : labels.statuses[detail.status]}</dd></div>
              <div><dt>{labels.created}</dt><dd>{new Date(detail.createdAt).toLocaleString(locale)}</dd></div>
              <div><dt>{labels.updated}</dt><dd>{new Date(detail.updatedAt).toLocaleString(locale)}</dd></div>
            </dl>
            <VehicleReturnDetail key={detail.id} reservation={detail} canReview={canReview(detail)} onUpdated={replaceReservation} />
          </Modal.Body>
        </Modal.Dialog></Modal.Container></Modal.Backdrop>
      </Modal>}
    </>
  )
}

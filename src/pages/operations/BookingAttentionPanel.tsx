import { Button, Select, StatusBadge } from '@hallelujahhomechurch/ui'
import { Building2, CarFront, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useAuth } from '../../auth/auth-context'
import type { BookingQueue, BookingQueueItem, BookingQueueQuery } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { attentionCopy, queueTime } from './booking-attention-copy'
import { bookingDetailCopy } from './booking-detail-copy'
import { ReservationDetail } from './ReservationDetailPage'
import { ReservationInspectDrawer } from './ReservationInspectDrawer'
import { ReservationPeriod } from './ReservationInterval'
import { reservationLabels } from './reservation-labels'
import { queueLabels } from './reservation-queue'
import { reviewCopy } from './reservation-review-copy'
import { resourceLabels } from './resource-labels'
import { ResourceWorkspaceNav } from './ResourceWorkspaceNav'
import { useReservationReview } from './useReservationReview'
import './booking-attention.css'

type Query = BookingQueueQuery & {signal: AbortSignal}
type QueueState = {page?: BookingQueue; asOf?: string; failure?: 'legacy' | 'error'}

export function BookingAttentionPanel({onSearch}: {onSearch: () => void}) {
  const { operationsApi } = useAuth()
  const { locale, messages } = useLocale()
  const t = attentionCopy[locale]
  const queue = queueLabels[locale]
  const labels = reservationLabels[locale]
  const resource = resourceLabels[locale]
  const copy = reviewCopy[locale]
  const [params,setParams] = useSearchParams()
  const scope = params.get('view')
  const view = scope === 'all' || scope === 'changes' ? scope : 'attention'
  const type = params.get('kind')
  const kind = type === 'venue' || type === 'vehicle' ? type : undefined
  const [cursors,setCursors] = useState<string[]>([])
  const [generation,setGeneration] = useState(0)
  const [{page,asOf,failure},setState] = useState<QueueState>({})
  const [selected,setSelected] = useState<string>()
  const list = useRef<HTMLDivElement>(null)
  const cursor = cursors.at(-1)
  // An access denial stays hidden. Version mismatches only set a minimum
  // observed revision. The drawer separately requires an exact match to act.
  // Reread only the queue. Do not start another detail request for the same mismatch.
  const [invalid,setInvalid] = useState(new Map<string,number | null>())
  const invalidate = useCallback((id: string, version: number | null) => {
    setInvalid(previous => previous.get(id) === version ? previous : new Map(previous).set(id,version))
  },[])
  const refresh = () => setGeneration(n => n + 1)
  const rows = page?.items.filter(item => {
    const expected = invalid.get(item.reservationId)
    if (expected === undefined) return true
    if (expected === null) return false
    return item.version >= expected
  })
  const counts = rows?.length === page?.items.length ? page?.counts : undefined
  const selectedRow = rows?.find(item => item.reservationId === selected)
  const controls = useReservationReview(refresh, selectedRow ?? null)
  useEffect(() => {
    const controller = new AbortController()
    const query: Query = {view,kind,cursor,limit:25,signal:controller.signal}
    setState(previous => ({asOf:previous.asOf}))
    void operationsApi.getBookingQueue(query).then(result => {
      if (controller.signal.aborted) return
      if (!result.items.length && cursor) {
        setCursors([])
        return
      }
      setState({page:result,asOf:result.asOf})
      if (list.current) list.current.scrollTop = 0
    }).catch(error => {
      if (controller.signal.aborted) return
      const legacy = error instanceof OperationsApiError && [404,405].includes(error.status)
      setState(previous => ({asOf:previous.asOf,failure:legacy ? 'legacy' : 'error'}))
      setSelected(undefined)
    })
    return () => controller.abort()
  }, [operationsApi,view,kind,cursor,generation,invalid])

  function filter(name: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(name,value)
    else next.delete(name)
    setCursors([])
    setParams(next, {replace:true})
  }
  function close() {
    const previous = selected
    setSelected(undefined)
    requestAnimationFrame(() => {
      const button = Array.from(list.current?.querySelectorAll('button') ?? []).find(button => button.dataset.booking === previous)
      const target = button ?? list.current
      target?.focus()
    })
  }
  return <section className="page-stack cms-list-page operations-reservation-list booking-queue">
    <ResourceWorkspaceNav pendingCount={counts?.attention ?? null}/>
    <div className="booking-queue-summary">
      {([['today',t.today],['urgent',t.urgent],['changes',t.changes],['notificationFailures',t.failed]] as const).map(([key,label]) =>
        <div key={key}><span>{label}</span><b>{counts?.[key] ?? '—'}</b></div>)}
    </div>
    <div className="operations-review-toolbar reservation-review-toolbar">
      <fieldset className="operations-review-scope"><legend className="sr-only">{queue.view}</legend>
        {([['attention',queue.queue],['changes',copy.changes],['all',queue.all]] as const).map(([key,label]) =>
          <label key={key}><input type="radio" name="reservation-scope" aria-label={label} checked={view === key}
            onChange={() => filter('view',key === 'attention' ? '' : key)} />{label}<span>{counts?.[key]}</span></label>)}
      </fieldset>
      <Select hideLabel label={resource.kind} selectedKey={kind ?? 'all'} onSelectionChange={key => filter('kind',key === 'all' ? '' : key)}
        items={[{id:'all',label:copy.allTypes},{id:'venue',label:resource.venue},{id:'vehicle',label:resource.vehicle}]}/>
      {(page || failure === 'legacy') && <Button size="sm" variant="outline" onPress={onSearch}><Search size={16}/>{t.search}</Button>}
    </div>
    <div className="booking-queue-meta">
      <span>{asOf && <>{t.asOf} <time dateTime={asOf}>{queueTime(asOf,locale)} GMT+8</time></>}</span>
      <Button size="sm" variant="ghost" onPress={refresh} isDisabled={!page && !failure}><RefreshCw size={15}/>{failure ? messages.retry : t.refresh}</Button>
    </div>
    <div className="reservation-review-layout" ref={list} tabIndex={-1} aria-busy={!page && !failure}>
      {invalid.size > 0 && <p role="status">{t.accessChanged}</p>}
      {failure ? <p role="alert" className="error-notice">{failure === 'legacy' ? t.unavailable : labels.error}</p>
        : !page ? <p role="status">{messages.loading}</p>
        : !page.items.length ? <p role="status">{kind ? copy.noMatch : view === 'attention' ? queue.empty : labels.empty}</p>
        : !rows?.length ? null : <ul className="booking-queue-cards">{rows.map(item => <BookingCard key={item.reservationId} item={item} asOf={page.asOf}
          active={selected === item.reservationId} onOpen={() => setSelected(item.reservationId)}/>)}</ul>}
    </div>
    {(cursor || page?.nextCursor) && <div className="booking-queue-meta">
      <Button variant="outline" isDisabled={!cursor || (!page && !failure)} onPress={() => setCursors(cursors.slice(0,-1))}>{messages.previous}</Button>
      <span>{cursors.length + 1}</span>
      <Button variant="outline" isDisabled={!page?.nextCursor} onPress={() => page?.nextCursor && setCursors([...cursors,page.nextCursor])}>{messages.next}</Button>
    </div>}
    {selected && <ReservationInspectDrawer id={selected} onClose={close}>
      <ReservationDetail key={selected} id={selected} refreshGeneration={generation} controls={controls} onHold={close} onInvalid={invalidate} />
    </ReservationInspectDrawer>}
  </section>
}

function BookingCard({item,asOf,active,onOpen}: {item:BookingQueueItem; asOf:string; active:boolean; onOpen:()=>void}) {
  const {locale} = useLocale()
  const labels = reservationLabels[locale]
  const t = attentionCopy[locale]
  const copy = reviewCopy[locale]
  const Icon = item.kind === 'vehicle' ? CarFront : Building2
  const reasons: Record<string,string> = {
    vehicle_issue:bookingDetailCopy[locale].attention, handoff_soon:t.soon, return_unconfirmed:t.missing,
    notification_failed:item.noticeState === 'unreachable' ? t.unreachable : item.noticeState === 'expired' ? t.expired : t.failed,
    change_requested:copy.changes, requested:copy.newRequest,
  }
  // Read-only cards omit the review deadline even for future requests.
  const status = item.status === 'requested' && Date.parse(item.startsAt) <= Date.parse(asOf)
    ? queueLabels[locale].expired : labels.statuses[item.status]
  const actions = item.availableActions
  const action = actions.includes('resolve_return') ? t.inspect : actions.includes('confirm_handoff') ? t.verify
    : actions.includes('approve') || actions.includes('reject') ? copy.review : labels.view
  return <li data-active={active}>
    <div>
      <strong><Icon size={17} aria-hidden/>{item.resourceName || item.resourceId}</strong>
      <ReservationPeriod {...item} zone="Asia/Taipei" />
    </div>
    <div>
      <div className="booking-reasons">{item.reasons.length ? item.reasons.map(reason =>
        <StatusBadge key={reason} tone="warning">{reasons[reason] ?? labels.view}</StatusBadge>) : status}</div>
      {item.reviewDeadline && <span>{t.by} {queueTime(item.reviewDeadline,locale)}</span>}
      {!!item.affectedCount && <span>{t.affected} · {item.affectedCount}</span>}
      {item.reasons.includes('notification_failed') && <span>{t.follow}</span>}
    </div>
    <Button variant={action === labels.view ? 'outline' : 'primary'} aria-expanded={active}
      data-booking={item.reservationId} aria-label={action+' '+item.resourceName+' '+queueTime(item.startsAt,locale)} onPress={onOpen}>{action}</Button>
  </li>
}

import { useLayoutEffect, useRef } from 'react'
import { Button, DataTableFrame, Skeleton } from '@hallelujahhomechurch/ui'
import { AdminPageHeader, AdminSectionCard } from '../components/patterns'
import { useRetryCooldown } from '../features/email-correction/useRetryCooldown'
import { emailCorrectionMessages, type EmailCorrectionLocale } from '../features/email-correction/messages'
import '../features/email-correction/styles.css'

export type CorrectionRequestSummary = {
  id: string
  applicantName: string
  applicantId: string
  verifiedAt: string
  expiresAt: string
}
type RequestDetail = CorrectionRequestSummary & {
  currentEmail?: string
  newEmail?: string
  approvedBy?: string
  completedAt?: string
}
export type AdminCorrectionView = 'loading' | 'paused' | 'list' | 'empty' | 'error' | 'detail' | 'completed' | 'cancelled' | 'expired' | 'superseded' | 'invalidated' | 'forbidden' | 'not_found' | 'checking' | 'unknown'
export type AdminCorrectionAction = 'refresh' | 'next' | 'previous' | 'retry' | 'view' | 'back' | 'approve' | 'home'
export type DataRequestsPageProps = {
  locale: EmailCorrectionLocale
  view: AdminCorrectionView
  routeId?: string
  requests?: CorrectionRequestSummary[]
  request?: RequestDetail
  self?: boolean
  canApprove?: boolean
  enabled?: boolean
  retryAt?: number
  busy?: boolean
  approving?: boolean
  hasMore?: boolean
  hasPrevious?: boolean
  focus?: { id?: string; index?: number }
  announcement?: number
  notice?: 'changed' | 'reset'
  error?: 'unavailable' | 'switch'
  onAction: (action: AdminCorrectionAction, requestId?: string) => void
}

export function DataRequestsPage({
  locale, view, routeId, requests = [], request, self, canApprove, enabled, busy, approving, retryAt, hasMore, hasPrevious,
  focus, announcement, notice, error, onAction,
}: DataRequestsPageProps) {
  const t = emailCorrectionMessages[locale]
  const coolingDown = useRetryCooldown(retryAt)
  const detail = view === 'detail' || view === 'completed'
  const terminal = view === 'cancelled' || view === 'expired' || view === 'superseded' || view === 'invalidated'
  const queue = view === 'list' || view === 'empty'
  const showBack = Boolean(routeId) || detail || terminal || ['not_found', 'unknown', 'checking'].includes(view)
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'long' })
  const date = (value: string) => value ? <time dateTime={value}>{format.format(new Date(value))}</time> : null
  const section = useRef<HTMLElement>(null)
  const heading = useRef<HTMLDivElement>(null)
  const focused = useRef<DataRequestsPageProps['focus']>(undefined)
  const restored = useRef<DataRequestsPageProps['focus']>(undefined)
  useLayoutEffect(() => {
    const target = focus && focus !== restored.current ? focus : focused.current
    restored.current = focus
    if (!target) return
    const index = requests.findIndex(row => row.id === target.id)
    const links = section.current?.querySelectorAll<HTMLAnchorElement>('tbody a')
    const link = links?.[index >= 0 ? index : Math.min(target.index ?? -1, requests.length - 1)]
    if (link && link === document.activeElement) {
      focused.current = { id: target.id, index }
      return
    }
    const element = link ?? heading.current
    element?.focus({ preventScroll: true })
    element?.scrollIntoView?.({ block: link ? 'nearest' : 'start' })
    if (!link) focused.current = undefined
  }, [focus, requests])

  return <section ref={section} className="email-correction admin-corrections" aria-label={t.adminTitle}>
    {showBack && <Button variant="ghost" onPress={() => onAction('back')}>{t.backList}</Button>}
    <div tabIndex={-1} ref={heading} className="correction-heading">
      <AdminPageHeader title={t.adminTitle} description={queue ? t.approvalStep : undefined}
        actions={(queue || view === 'paused') && !error &&
          <Button variant="secondary" isDisabled={coolingDown || busy} onPress={() => onAction('refresh')}>{t.refresh}</Button>} />
    </div>
    <span className="sr-only" role="status">{announcement && view === 'list' && !notice ? <span key={announcement}>{t.updated}</span> : null}</span>
    {coolingDown && retryAt ? <p className="notice">{t.retryAvailableAt.replace('{time}', format.format(new Date(retryAt)))}</p> : null}
    {enabled === false && !error && (queue || view === 'detail' || view === 'paused') && <p className="notice" role="status">{t.paused}</p>}
    {notice && !error && <p className="notice" role="status">{t[notice]}</p>}
    {(error || view === 'error' || view === 'unknown') && <div role="alert" className="error-message">
      <p>{view === 'unknown' ? t.unknown : view === 'error' ? t.loadError : error === 'switch' ? t.switchError : t.serviceError}</p>
      <Button variant="secondary" isDisabled={coolingDown || busy} onPress={() => onAction(error === 'switch' ? 'retry' : 'refresh')}>
        {view === 'unknown' ? t.recheck : t.retry}
      </Button>
    </div>}
    {view === 'loading' && !coolingDown && <Skeleton label={t.loading} />}
    {view === 'checking' && <p role="status">{t.checking}</p>}
    {(view === 'forbidden' || view === 'not_found') && <AdminSectionCard>
      <p role="alert">{view === 'forbidden' ? t.forbidden : t.notFound}</p>
      <Button variant="secondary" onPress={() => onAction('home')}>{t.adminHome}</Button>
    </AdminSectionCard>}
    {view === 'empty' && !error && enabled && <AdminSectionCard><p role="status">{t.empty}</p></AdminSectionCard>}
    {view === 'list' && <>
      <DataTableFrame>
        <table className="data-table correction-table">
          <thead><tr>
            <th scope="col" data-sort-excluded="email-correction-queue-order">{t.applicant}</th>
            <th scope="col" data-sort-excluded="email-correction-queue-order">{t.requestType}</th>
            <th scope="col" data-sort-excluded="email-correction-queue-order">{t.verifiedAt}</th>
            <th scope="col" data-sort-excluded="email-correction-queue-order">{t.expires}</th>
            <th scope="col" data-sort-excluded="action"><span className="sr-only">{t.view}</span></th>
          </tr></thead>
          <tbody>{requests.map((row, index) => <tr key={row.id}>
            <td data-label={t.applicant}><strong>{row.applicantName || t.unidentified}</strong><span className="correction-account-id">{row.applicantId}</span></td>
            <td data-label={t.requestType}>{t.emailChange}</td>
            <td data-label={t.verifiedAt}>{date(row.verifiedAt)}</td>
            <td data-label={t.expires}>{date(row.expiresAt)}</td>
            <td><a href={`/data-requests/${encodeURIComponent(row.id)}`}
              aria-label={[t.view, '—', row.applicantName || t.unidentified, row.applicantId].join(' ').trim()}
              onFocus={() => { focused.current = { id: row.id, index } }}
              onBlur={() => { focused.current = undefined }}
              onClick={event => {
                if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return
                event.preventDefault()
                onAction('view', row.id)
              }}>{t.view}</a></td>
          </tr>)}</tbody>
        </table>
      </DataTableFrame>
      {(hasPrevious || hasMore) && <nav aria-label={t.batch} className="correction-batches">
        <Button variant="secondary" isDisabled={coolingDown || !hasPrevious} onPress={() => onAction('previous')}>{t.previous}</Button>
        <Button variant="secondary" isDisabled={coolingDown || !hasMore} onPress={() => onAction('next')}>{t.next}</Button>
      </nav>}
    </>}
    {detail && request && <AdminSectionCard title={t.emailChange} description={view === 'completed' ? t.completed : t.approvalStep}>
      <div className="correction-stack">
        <dl className="correction-summary">
          <div><dt>{t.applicant}</dt><dd>{request.applicantName || t.unidentified}<span className="correction-account-id">{request.applicantId}</span></dd></div>
          {request.currentEmail && <div><dt>{t.originalEmail}</dt><dd dir="ltr">{request.currentEmail}</dd></div>}
          {request.newEmail && <div><dt>{t.newEmail}</dt><dd dir="ltr">{request.newEmail}</dd></div>}
          <div><dt>{t.verifiedAt}</dt><dd>{date(request.verifiedAt)}</dd></div>
          <div><dt>{t.expires}</dt><dd>{date(request.expiresAt)}</dd></div>
          {view === 'completed' && <>
            <div><dt>{t.approvedBy}</dt><dd>{request.approvedBy}</dd></div>
            {request.completedAt && <div><dt>{t.completedAt}</dt><dd>{date(request.completedAt)}</dd></div>}
          </>}
        </dl>
        {view === 'detail' && enabled && (self ? <p role="status">{t.self}</p> : canApprove ? <>
          <p>{t.approveHint}</p>
          <Button isPending={approving} isDisabled={Boolean(error) || coolingDown || busy} onPress={() => onAction('approve', request.id)}>{t.approve}</Button>
        </> : <p role="status">{t.incomplete}</p>)}
      </div>
    </AdminSectionCard>}
    {terminal && <AdminSectionCard title={t[view]}><p role="status">{t.unchanged}</p></AdminSectionCard>}
  </section>
}

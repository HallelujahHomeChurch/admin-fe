import { Button, Card, DataTableFrame, Skeleton } from '@hallelujahhomechurch/ui'
import { useRetryCooldown } from '../features/email-correction/useRetryCooldown'
import { emailCorrectionMessages, type EmailCorrectionLocale } from '../features/email-correction/messages'
import '../features/email-correction/styles.css'

export type CorrectionRequestSummary = {
  id: string
  applicantName: string
  applicantId: string
  currentEmail: string
  newEmail: string
  verifiedAt: string
  expiresAt: string
  approvedBy?: string
  completedAt?: string
}
export type AdminCorrectionView = 'loading' | 'paused' | 'list' | 'empty' | 'error' | 'detail' | 'completed' | 'cancelled' | 'expired' | 'superseded' | 'invalidated' | 'forbidden' | 'not_found' | 'checking'
export type AdminCorrectionAction = 'refresh' | 'more' | 'view' | 'back' | 'approve' | 'home'
export type DataRequestsPageProps = {
  locale: EmailCorrectionLocale
  view: AdminCorrectionView
  requests?: CorrectionRequestSummary[]
  request?: CorrectionRequestSummary
  self?: boolean
  canApprove?: boolean
  enabled?: boolean
  retryAt?: number
  busy?: boolean
  hasMore?: boolean
  error?: 'unavailable' | 'conflict'
  onAction: (action: AdminCorrectionAction, requestId?: string) => void
}

export function DataRequestsPage({ locale, view, requests = [], request, self = false, canApprove = true, enabled = true, busy = false, retryAt, hasMore = false, error, onAction }: DataRequestsPageProps) {
  const t = emailCorrectionMessages[locale]
  const coolingDown = useRetryCooldown(retryAt)
  const detail = ['detail', 'completed', 'checking'].includes(view)
  const terminal = ['cancelled', 'expired', 'superseded', 'invalidated'].includes(view)
  const date = (value: string) => value ? <time dateTime={value}>{new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'long' }).format(new Date(value))}</time> : null
  return <section className="email-correction admin-corrections" aria-labelledby="data-requests-title">
    {detail || terminal || view === 'not_found' ? <Button variant="ghost" onPress={() => onAction('back')}>{t.backList}</Button> : null}
    <header className="page-header"><div><h1 id="data-requests-title">{t.adminTitle}</h1>{view === 'list' || view === 'empty' ? <p>{t.approvalStep}</p> : null}</div>{(view === 'list' || view === 'empty' || view === 'paused') && !error ? <Button variant="secondary" isPending={busy} isDisabled={coolingDown || busy} onPress={() => onAction('refresh')}>{t.refresh}</Button> : null}</header>
    {coolingDown && retryAt ? <p className="notice">{t.retryAvailableAt.replace('{time}', new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'long' }).format(new Date(retryAt)))}</p> : null}
    {!enabled && !error && !['loading','error','forbidden','not_found'].includes(view) ? <p className="notice" role="status">{t.paused}</p> : null}
    {error && view !== 'error' ? <div role="alert" className="error-message"><p>{error === 'unavailable' ? t.serviceError : t.conflict}</p><Button variant="secondary" isDisabled={coolingDown || busy} onPress={() => onAction('refresh')}>{t.retry}</Button></div> : null}
    {view === 'loading' ? <Skeleton label={t.loading} /> : null}
    {view === 'error' ? <div role="alert"><p className="error-message">{t.loadError}</p><Button isDisabled={coolingDown || busy} onPress={() => onAction('refresh')}>{t.retry}</Button></div> : null}
    {view === 'forbidden' || view === 'not_found' ? <Card><Card.Content><p role="alert">{view === 'forbidden' ? t.forbidden : t.notFound}</p><Button variant="secondary" onPress={() => onAction('home')}>{t.adminHome}</Button></Card.Content></Card> : null}
    {view === 'empty' && !error && enabled ? <Card><Card.Content><p role="status">{t.empty}</p></Card.Content></Card> : null}
    {view === 'list' ? <><DataTableFrame><table className="data-table correction-table"><thead><tr><th scope="col" data-sort-excluded="email-correction-queue-order">{t.applicant}</th><th scope="col" data-sort-excluded="email-correction-queue-order">{t.requestType}</th><th scope="col" data-sort-excluded="email-correction-queue-order">{t.verifiedAt}</th><th scope="col" data-sort-excluded="email-correction-queue-order">{t.expires}</th><th scope="col" data-sort-excluded="action"><span className="sr-only">{t.view}</span></th></tr></thead><tbody>{requests.map(row => <tr key={row.id}>
      <td data-label={t.applicant}><strong>{row.applicantName}</strong><span className="correction-account-id">{row.applicantId}</span></td><td data-label={t.requestType}>{t.emailChange}</td><td data-label={t.verifiedAt}>{date(row.verifiedAt)}</td><td data-label={t.expires}>{date(row.expiresAt)}</td><td><a href={`/data-requests/${encodeURIComponent(row.id)}`} onClick={event => { event.preventDefault(); onAction('view', row.id) }}>{t.view}<span className="sr-only"> — {row.applicantName}</span></a></td>
    </tr>)}</tbody></table></DataTableFrame>{hasMore ? <Button variant="secondary" isPending={busy} isDisabled={coolingDown} onPress={() => onAction('more')}>{t.more}</Button> : null}</> : null}
    {detail && request ? <Card><Card.Header><div className="correction-item-heading"><Card.Title>{t.emailChange}</Card.Title><p>{view === 'completed' ? t.completed : t.approvalStep}</p></div></Card.Header><Card.Content className="correction-stack">
      <dl className="correction-summary"><div><dt>{t.applicant}</dt><dd>{request.applicantName}<span className="correction-account-id">{request.applicantId}</span></dd></div>{request.currentEmail ? <div><dt>{t.originalEmail}</dt><dd dir="ltr">{request.currentEmail}</dd></div> : null}{request.newEmail ? <div><dt>{t.newEmail}</dt><dd dir="ltr">{request.newEmail}</dd></div> : null}<div><dt>{t.verifiedAt}</dt><dd>{date(request.verifiedAt)}</dd></div><div><dt>{t.expires}</dt><dd>{date(request.expiresAt)}</dd></div>{view === 'completed' ? <><div><dt>{t.approvedBy}</dt><dd>{request.approvedBy}</dd></div>{request.completedAt ? <div><dt>{t.completedAt}</dt><dd>{date(request.completedAt)}</dd></div> : null}</> : null}</dl>
      {view === 'checking' ? <p role="status">{t.checking}</p> : view === 'detail' ? self ? <p role="status">{t.self}</p> : enabled && canApprove ? <><p>{t.approveHint}</p><Button isPending={busy} isDisabled={Boolean(error) || coolingDown} onPress={() => onAction('approve', request.id)}>{t.approve}</Button></> : null : null}
    </Card.Content></Card> : null}
    {terminal ? <Card><Card.Header><Card.Title>{t[view as 'cancelled' | 'expired' | 'superseded' | 'invalidated']}</Card.Title></Card.Header><Card.Content><p role="status">{t.unchanged}</p></Card.Content></Card> : null}
  </section>
}

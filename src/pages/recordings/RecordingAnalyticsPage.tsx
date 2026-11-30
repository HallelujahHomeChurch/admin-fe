import {Button} from '@hallelujahhomechurch/ui'
import {AccountSessionError} from '@hallelujahhomechurch/account-client'
import type {RecordingAnalyticsQuery, RecordingAnalyticsReport} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react'
import {Link, useSearchParams} from 'react-router-dom'
import {useAuth, type CmsApiClient} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {CmsApiError} from '../../lib/cms-api'
import {useLocale} from '../../preferences/locale-context'
import {analyticsLabels} from './analytics-labels'
import {analyticsDetailHref, analyticsSearch, defaultAnalyticsDates, readAnalyticsQuery, recordingAnalyticsTimezone} from './recording-analytics-query'
import {RecordingNavigation} from './RecordingNavigation'
import './recording-analytics.css'

type Labels = (typeof analyticsLabels)[keyof typeof analyticsLabels]
type QueryError = 'denied' | 'unavailable' | 'error'
type QueryResult = {report: RecordingAnalyticsReport | null; error: QueryError | null; loading: boolean}

export function RecordingAnalyticsPage() {
  const {cmsApi, profile} = useAuth()
  const {locale, messages} = useLocale()
  const labels = analyticsLabels[locale]
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.toString()
  const query = useMemo(() => readAnalyticsQuery(search), [search])
  const canonical = query ? analyticsSearch(query).toString() : null
  const allowed = hasPermission(profile, 'cms:recordings:read')
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (allowed && canonical !== null && canonical !== search) setSearchParams(canonical, {replace: true})
  }, [allowed, canonical, search, setSearchParams])

  const changeQuery = (next: RecordingAnalyticsQuery) => setSearchParams(analyticsSearch(next))
  const changePage = (next: RecordingAnalyticsQuery) => {
    heading.current?.focus()
    changeQuery(next)
  }
  return (
    <RecordingNavigation>
      <section className="recording-analytics" aria-labelledby="recording-analytics-title">
        <h1 id="recording-analytics-title" ref={heading} tabIndex={-1}>{labels.title}</h1>
        {allowed ? <>
          <AnalyticsFilters key={canonical ?? search} query={query} onChange={changeQuery} labels={labels} />
          {query === null ? <p role="alert">{labels.invalidQuery}</p> :
            canonical !== search ? <p role="status">{messages.loading}</p> :
              <AnalyticsResults key={`${profile?.id}:${canonical}`} query={query} onChange={changePage} api={cmsApi} labels={labels} />}
          <details className="recording-analytics__scope">
            <summary>{labels.scopeTitle}</summary>
            <p>{labels.scope}</p>
            <p>{labels.measurement}</p>
          </details>
        </> : <p role="alert">{labels.denied}</p>}
      </section>
    </RecordingNavigation>
  )
}

function AnalyticsFilters({query, onChange, labels}: {
  query: RecordingAnalyticsQuery | null; onChange: (query: RecordingAnalyticsQuery) => void; labels: Labels
}) {
  const [origin, setOrigin] = useState(query?.origin ?? 'all')
  const [unknown, setUnknown] = useState(query?.date === 'unknown')
  const [dates, setDates] = useState(() => query?.from && query.to ? {from: query.from, to: query.to} : defaultAnalyticsDates())
  const [invalid, setInvalid] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const params = new URLSearchParams({origin})
    if (unknown) params.set('date', 'unknown')
    else {
      params.set('from', dates.from)
      params.set('to', dates.to)
    }
    if (query?.limit !== undefined) params.set('limit', String(query.limit))
    const next = readAnalyticsQuery(params)
    setInvalid(next === null)
    if (next) onChange(next)
  }

  return (
    <form aria-label={labels.filters} className="recording-analytics__filters" onSubmit={submit}>
      <label>{labels.origin}
        <select value={origin} onChange={event => {
          const value = event.currentTarget.value
          if (value === 'all' || value === 'live' || value === 'upload') setOrigin(value)
        }}>
          <option value="all">{labels.all}</option>
          <option value="live">{labels.live}</option>
          <option value="upload">{labels.upload}</option>
        </select>
      </label>
      {!unknown ? <>
        <label>{labels.from}
          <input type="date" value={dates.from} required onChange={event => setDates({...dates, from: event.currentTarget.value})} />
        </label>
        <label>{labels.to}
          <input type="date" value={dates.to} required onChange={event => setDates({...dates, to: event.currentTarget.value})} />
        </label>
      </> : null}
      <label className="recording-analytics__checkbox">
        <input type="checkbox" checked={unknown} onChange={event => setUnknown(event.currentTarget.checked)} />
        {labels.unknown}
      </label>
      <Button type="submit">{labels.apply}</Button>
      {invalid ? <p className="recording-analytics__validation" role="alert">{labels.invalidDate}</p> : null}
    </form>
  )
}

function queryError(error: unknown): QueryError {
  if (error instanceof AccountSessionError || error instanceof CmsApiError) {
    if (error.status === 401 || error.status === 403) return 'denied'
    if (error.status === 404 || error.status === 503) return 'unavailable'
  }
  return 'error'
}

function AnalyticsResults({query, onChange, api, labels}: {
  query: RecordingAnalyticsQuery; onChange: (query: RecordingAnalyticsQuery) => void; api: CmsApiClient; labels: Labels
}) {
  const {locale, messages} = useLocale()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<QueryResult>({report: null, error: null, loading: true})

  useEffect(() => {
    const controller = new AbortController()
    setResult(previous => ({...previous, error: null, loading: true}))
    async function load() {
      try {
        const report = await api.listAdminRecordingAnalytics(query, controller.signal)
        if (!controller.signal.aborted) setResult({report, error: null, loading: false})
      } catch (failure) {
        if (controller.signal.aborted) return
        const error = queryError(failure)
        setResult(previous => ({report: error === 'denied' ? null : previous.report, error, loading: false}))
      }
    }
    void load()
    return () => controller.abort()
  }, [api, query, attempt])

  const {report, error, loading} = result
  const retry = () => setAttempt(value => value + 1)
  const time = new Intl.DateTimeFormat(locale, {timeZone: recordingAnalyticsTimezone, dateStyle: 'medium', timeStyle: 'short'})
  const day = new Intl.DateTimeFormat(locale, {timeZone: recordingAnalyticsTimezone, dateStyle: 'medium'})
  const whole = new Intl.NumberFormat(locale)
  const decimal = new Intl.NumberFormat(locale, {maximumFractionDigits: 2})
  const count = (value: number | null) => value === null ? '—' : whole.format(value)
  const hours = (seconds: number | null) => {
    if (seconds === null) return '—'
    const value = seconds / 3600
    return value > 0 && value < 0.01 ? `<${decimal.format(0.01)}` : decimal.format(value)
  }
  return (
    <section className="recording-analytics__results" aria-label={labels.rows} aria-busy={loading}>
      {loading ? <p role="status">{messages.loading}</p> : null}
      {error ? (
        <div className="recording-analytics__feedback">
          <div role="alert">
            <p>{labels[error]}</p>
            {report ? <p>{labels.stale}</p> : null}
          </div>
          {error !== 'denied' ? <Button variant="secondary" onPress={retry}>{messages.retry}</Button> : null}
        </div>
      ) : null}
      {report ? <>
        <div className="recording-analytics__summary-heading">
          <h2>{labels.summary}</h2>
          <p>{labels.updated} <time dateTime={report.measuredAt}>{time.format(new Date(report.measuredAt))}</time></p>
          {!error ? <Button variant="secondary" isDisabled={loading} onPress={retry}>{labels.refresh}</Button> : null}
        </div>
        <dl className="recording-analytics__summary">
          <div><dt>{labels.count}</dt><dd>{count(report.summary.recordingCount)}</dd></div>
          <div><dt>{labels.measured}</dt><dd>{count(report.summary.measuredRecordingCount)}</dd></div>
          <div><dt>{labels.total}</dt><dd>{count(report.summary.totalViews)}</dd></div>
          <div><dt>{labels.hours}</dt><dd>{hours(report.summary.watchSeconds)}</dd></div>
        </dl>
        {report.items.length ? (
          <div className="recording-analytics__table" role="region" aria-label={labels.rows} tabIndex={0}>
            <table aria-label={labels.rows}>
              <thead>
                <tr>{[labels.titleColumn, labels.reportDate, labels.tracked, labels.liveViews, labels.replayViews, labels.total, labels.hours, labels.peak]
                  .map(label => <th key={label} scope="col" data-sort-excluded="recording-analytics-cursor-order">{label}</th>)}</tr>
              </thead>
              <tbody>
                {report.items.map(item => (
                  <tr key={item.recordingId}>
                    <th scope="row" data-sort-excluded="recording-analytics-cursor-order">
                      <Link to={analyticsDetailHref(item, query)}>{item.title}</Link>
                      <small>{labels[item.origin]}{item.metricStatus === 'not_started' ? ` · ${labels.notMeasured}` : ''}</small>
                    </th>
                    <td>{item.reportAt === null ? labels.unknown : <>
                      <time dateTime={item.reportAt}>{day.format(new Date(item.reportAt))}</time>
                      <small>{item.dateBasis === 'broadcast_start' ? labels.started : labels.published}</small>
                    </>}</td>
                    <td>{item.trackingSince === null ? '—' : <time dateTime={item.trackingSince}>{time.format(new Date(item.trackingSince))}</time>}</td>
                    <td>{item.origin === 'upload' ? labels.notApplicable : count(item.liveViews)}</td>
                    <td>{count(item.replayViews)}</td>
                    <td>{count(item.totalViews)}</td>
                    <td>{hours(item.watchSeconds)}</td>
                    <td>{item.peakConcurrent === 0 ? labels.notObserved : count(item.peakConcurrent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p role="status">{labels.empty}</p>}
        {query.cursor || report.nextCursor ? (
          <div className="recording-analytics__pagination">
            {query.cursor ? <Button variant="secondary" onPress={() => onChange({...query, cursor: undefined})}>{labels.first}</Button> : null}
            {report.nextCursor ? <Button variant="secondary" onPress={() => onChange({...query, cursor: report.nextCursor ?? undefined})}>{labels.next}</Button> : null}
          </div>
        ) : null}
      </> : null}
    </section>
  )
}

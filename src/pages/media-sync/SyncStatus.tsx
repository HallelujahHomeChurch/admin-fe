import { Button, Card } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { MediaSyncApiError, type MediaSyncApi, type MediaSyncStatusPage, syncStates } from '../../lib/media-sync-api'
import { useLocale } from '../../preferences/locale-context'

export function SyncStatus({ collectionId, api, allowRetry = false }: { collectionId: string; api: MediaSyncApi; allowRetry?: boolean }) {
  const { locale, messages } = useLocale()
  const retryKeys = useRef(new Map<string, string>())
  const retrying = useRef(false)
  const active = useRef(false)
  const [retryBusy, setRetryBusy] = useState<string | null>(null)
  const [retryError, setRetryError] = useState<'unknown' | 'unavailable' | null>(null)
  useEffect(() => { active.current = true; retryKeys.current.clear(); return () => { active.current = false } }, [collectionId])
  async function retry(workId: string) {
    if (retrying.current || !allowRetry) return
    retrying.current = true; setRetryBusy(workId); setRetryError(null)
    const key = retryKeys.current.get(workId) ?? crypto.randomUUID()
    retryKeys.current.set(workId, key)
    try {
      await api.retryWork(collectionId, workId, key)
      if (!active.current) return
      retryKeys.current.delete(workId); setRefresh(value => value + 1)
    } catch (error) {
      if (!active.current) return
      if (error instanceof MediaSyncApiError && [400, 401, 403, 404, 409].includes(error.status)) {
        retryKeys.current.delete(workId); setRetryError('unavailable'); setRefresh(value => value + 1)
      } else setRetryError('unknown')
    } finally { retrying.current = false; if (active.current) setRetryBusy(null) }
  }
  const [page, setPage] = useState<MediaSyncStatusPage | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [continuation, setContinuation] = useState<{ from: string; until: string; cursor: string } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    let delay = 5_000
    async function load() {
      if (controller.signal.aborted) return
      if (document.hidden) { timer = setTimeout(() => void load(), 60_000); return }
      const until = new Date().toISOString()
      const window = continuation ?? { from: new Date(Date.parse(until) - 86400_000).toISOString(), until }
      try {
        const result = await api.collectionStatus(collectionId, { ...window, signal: controller.signal })
        if (controller.signal.aborted) return
        setPage(result); setError(false)
      } catch {
        if (!controller.signal.aborted) { setPage(null); setError(true) }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
          if (!continuation) { timer = setTimeout(() => void load(), delay); delay = Math.min(delay * 2, 60_000) }
        }
      }
    }
    setLoading(true); setPage(null); setError(false)
    void load()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [api, collectionId, refresh, continuation])
  return <Card className="media-sync-card">
    <Card.Header className="media-sync-status-heading">
      <Card.Title>{messages.syncStatus}</Card.Title>
      <Button variant="ghost" isDisabled={loading} onPress={() => { setContinuation(null); setRefresh(value => value + 1) }}>{messages.syncRefresh}</Button>
    </Card.Header>
    <Card.Content className="media-sync-card-content">
      <p>{messages.syncWindow}</p>
      {retryError ? <p role="alert">{retryError === 'unknown' ? messages.syncRetryUnknown : messages.syncRetryUnavailable}</p> : null}
      {error ? <p role="alert">{messages.syncError}</p> : null}
      {loading ? <p role="status">{messages.loading}</p> : null}
      {page ? <>
        <p>{new Date(page.from).toLocaleString(locale)} – {new Date(page.until).toLocaleString(locale)}</p>
        <p>{messages.syncReceived}: {page.totalReceived}</p>
        <dl className="media-sync-status-counts">{syncStates.map(state => <div key={state}><dt>{messages[`sync_${state}`]}</dt><dd>{page.counts[state]}</dd></div>)}</dl>
        <p>{messages.syncLastPublished}: {page.lastPublishedAt ? new Date(page.lastPublishedAt).toLocaleString(locale) : '—'}</p>
        <ul className="media-sync-status-items" aria-label={messages.syncStatus}>{page.items.map(item => <li key={item.workId}>
          <time dateTime={item.receivedAt}>{new Date(item.receivedAt).toLocaleString(locale)}</time>{' · '}{messages[`sync_${item.status}`]}
          {item.failure ? <p>{messages[`sync_${item.failure}`]}</p> : null}
          {allowRetry && item.failure === 'temporarily_unavailable' ? <Button size="sm" variant="outline" isDisabled={Boolean(retryBusy)} onPress={() => void retry(item.workId)}>{messages.syncRetry}</Button> : null}
        </li>)}</ul>
        {page.hasMore && page.cursor ? <Button className="media-sync-status-more" variant="ghost" isDisabled={loading} onPress={() => setContinuation({ from: page.from, until: page.until, cursor: page.cursor! })}>{messages.syncMore}</Button> : null}
      </> : null}
    </Card.Content>
  </Card>
}

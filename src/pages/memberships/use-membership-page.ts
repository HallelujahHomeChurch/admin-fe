import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useMembershipReview } from './use-membership-review'

type Page<T> = { items: T[]; page: number; nextPage?: number }
type Read<T> = (page: number, signal: AbortSignal) => Promise<Page<T>>

// Each table owns its own read. Only a completed write invalidates both tables.
export function useMembershipPage<T>(read: Read<T>, page: number, returnTo?: (page: number) => void, onResult?: (rows: T[]) => void) {
  const { revision } = useMembershipReview()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ read: Read<T>; page: number; revision: number; attempt: number; data?: Page<T> }>()
  const retreat = useRef<number | undefined>(undefined)
  const complete = useEffectEvent((rows: T[]) => onResult?.(rows))
  const fallback = useEffectEvent((target: number) => returnTo?.(target))
  useEffect(() => {
    const c = new AbortController()
    const current = { read, page, revision, attempt }
    read(page, c.signal).then(data => {
      if (c.signal.aborted) return
      if (page > 1 && !data.items.length) {
        const target = retreat.current === page ? 1 : page - 1
        retreat.current = target
        fallback(target)
        return
      }
      retreat.current = undefined
      complete(data.items)
      setResult({ ...current, data })
    }).catch(() => { if (!c.signal.aborted) { complete([]); setResult(current) } })
    return () => c.abort()
  }, [read, page, revision, attempt])

  const current = result?.read === read && result.page === page && result.revision === revision && result.attempt === attempt
  const data = current ? result.data : undefined
  return { items: data?.items ?? [], next: data?.nextPage, loading: !current, error: current && !data, retry: () => setAttempt(n => n + 1) }
}

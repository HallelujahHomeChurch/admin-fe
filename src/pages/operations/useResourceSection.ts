import { useCallback, useEffect, useRef, useState } from 'react'
import { operationFailure } from '../../lib/operations-api'

/** Edits one independently versioned section. A stale write requires a fresh read. */
export function useResourceSection<T>(read: (signal: AbortSignal) => Promise<T>, onState: (state: {dirty: boolean; busy: boolean}) => void) {
  const [value, setValue] = useState<T | null>(null)
  const [original, setOriginal] = useState<T | null>(null)
  const [state, setState] = useState<'loading'|'ready'|'saving'|'saved'|'error'|'stale'>('loading')
  const [revision, setRevision] = useState(0)
  const active = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    active.current = controller
    setState('loading')
    void Promise.resolve().then(() => read(controller.signal)).then(result => {
      if (controller.signal.aborted) return
      setOriginal(result); setValue(result); setState('ready')
    }).catch(() => { if (!controller.signal.aborted) setState('error') })
    return () => controller.abort()
  }, [read, revision])
  const dirty = JSON.stringify(value) !== JSON.stringify(original)
  useEffect(() => { onState({dirty, busy: state === 'saving'}) }, [dirty, state, onState])
  const writing = useRef(false)
  const save = useCallback(async (write: () => Promise<T>) => {
    const signal = active.current?.signal
    if (!signal || signal.aborted || writing.current) return false
    writing.current = true
    setState('saving')
    try {
      const result = await write()
      if (signal.aborted) return false
      setOriginal(result); setValue(result); setState('saved')
      return true
    } catch (error) {
      if (!signal.aborted) setState(operationFailure(error) === 'stale' || operationFailure(error) === 'conflict' ? 'stale' : 'error')
      return false
    } finally { writing.current = false }
  }, [])
  return {value, state, dirty, save, blocked: state === 'loading' || state === 'saving' || state === 'stale',
    edit: (next: T) => { setValue(next); setState('ready') },
    reset: () => {setValue(original); setState('ready')}, reload: () => setRevision(n => n + 1)}
}

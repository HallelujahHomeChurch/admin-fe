import {useCallback, useEffect, useRef, useState} from 'react'
import {useAuth} from '../../auth/auth-context'
export function useChatSetting(room: string | null) {
  const {cmsApi} = useAuth()
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [error, setError] = useState(false)
  const [saving, setSaving] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const load = useCallback(async (value?: boolean) => {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setSaving(value !== undefined)
    setError(false)
    try {
      const saved = await cmsApi.broadcastChatSetting(room, controller.signal, value)
      if (!controller.signal.aborted) setEnabled(saved)
    } catch {
      if (!controller.signal.aborted) {setEnabled(null); setError(true)}
    } finally {
      if (!controller.signal.aborted) {pending.current = null; setSaving(false)}
    }
  }, [cmsApi, room])
  useEffect(() => {
    void load()
    const refresh = () => { if (document.visibilityState === 'visible') void load() }
    window.addEventListener('focus', refresh)
    const timer = room ? window.setInterval(refresh, 30000) : undefined
    return () => {
      pending.current?.abort(); pending.current = null
      window.removeEventListener('focus', refresh); clearInterval(timer)
    }
  }, [load, room])
  return {enabled, error, saving, load}
}

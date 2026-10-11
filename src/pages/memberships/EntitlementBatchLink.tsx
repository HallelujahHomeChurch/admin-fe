import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { useLocale } from '../../preferences/locale-context'
import type { EntitlementBatchOptions } from '../../lib/operations-api'

const title = { 'zh-Hant': '批次功能授權', 'zh-Hans': '批次功能授权', en: 'Batch feature access', ja: '機能の一括付与', ko: '기능 일괄 부여' }

export function EntitlementBatchLink({ churchId }: { churchId?: string }) {
  const { operationsApi } = useAuth(); const { locale } = useLocale()
  const [options, setOptions] = useState<EntitlementBatchOptions | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    operationsApi.getEntitlementBatchOptions(controller.signal).then(value => { if (!controller.signal.aborted) setOptions(value) }).catch(() => { if (!controller.signal.aborted) setOptions(null) })
    return () => controller.abort()
  }, [operationsApi])
  const allowed = options && options.entitlementCodes.length > 0 && options.audienceKinds.length > 0 && (!churchId || options.audienceKinds.includes('church') && options.units.some(unit => unit.id === churchId && unit.kind === 'church' && unit.entitlementCodes.length > 0))
  return allowed ? <Link className="hhc-button hhc-button--outline hhc-button--md" to={`/memberships/entitlements/batch${churchId ? `?churchId=${encodeURIComponent(churchId)}` : ''}`}>{title[locale]}</Link> : null
}

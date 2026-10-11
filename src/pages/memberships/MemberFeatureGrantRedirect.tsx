import { Navigate, useSearchParams } from 'react-router-dom'

export function MemberFeatureGrantRedirect() {
  const [params] = useSearchParams()
  const next = new URLSearchParams()
  const id = params.get('batchId')
  if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) next.set('grantJob', id)
  else { next.set('grantFeature', '1'); if (params.get('churchId')) next.set('churchId', params.get('churchId')!) }
  return <Navigate to={`/memberships?${next}`} replace />
}

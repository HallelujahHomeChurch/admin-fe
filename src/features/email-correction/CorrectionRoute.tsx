import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { canReviewEmailCorrection } from '../../lib/access-control'
import { useLocale } from '../../preferences/locale-context'
import { DataRequestsPage } from '../../pages/DataRequestsPage'
import { ForbiddenPage } from '../../pages/ForbiddenPage'
import { AdminCorrectionController } from './controller'

export function CorrectionRoute() {
  const auth = useAuth()
  const allowed = auth.status === 'authenticated' && auth.authorizationStatus === 'available' && canReviewEmailCorrection(auth.profile)
  const client = 'dataRequests' in auth.api ? auth.api.dataRequests : undefined
  const controller = useMemo(() => allowed && client ? new AdminCorrectionController(client, auth.profile!.id) : null, [allowed, client, auth.profile?.id])
  const { locale } = useLocale()
  const navigate = useNavigate()
  if (!allowed) return <ForbiddenPage />
  return controller ? <ConnectedCorrection controller={controller} /> : <DataRequestsPage locale={locale} view="error" onAction={() => navigate('/')} />
}
function ConnectedCorrection({ controller }: { controller: AdminCorrectionController }) {
  const { requestId } = useParams()
  const { locale } = useLocale()
  const navigate = useNavigate()
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  useEffect(() => { if (state.signInRequired) navigate('/login', { replace: true, state: { from: { pathname: requestId ? `/data-requests/${encodeURIComponent(requestId)}` : '/data-requests' } } }) }, [state.signInRequired, navigate, requestId])
  useEffect(() => { void controller.load(requestId); return () => controller.dispose() }, [controller, requestId])
  useEffect(() => {
    let lastRefresh = Date.now()
    const refresh = () => { if (document.visibilityState === 'visible' && Date.now() - lastRefresh >= 30000) { lastRefresh = Date.now(); void controller.load(requestId) } }
    if (state.view === 'forbidden') return
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh)
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh) }
  }, [controller, requestId, state.view])
  if (state.view === 'forbidden') return <ForbiddenPage />
  return <DataRequestsPage {...state} locale={locale} onAction={(action, id) => {
    if (action === 'view') navigate(`/data-requests/${encodeURIComponent(id ?? '')}`)
    else if (action === 'back') navigate('/data-requests')
    else if (action === 'home') navigate('/')
    else if (action === 'approve') void controller.approve()
    else void controller.load(requestId, action === 'more')
  }} />
}

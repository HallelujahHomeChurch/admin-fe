import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { canReviewEmailCorrection } from '../../lib/access-control'
import { useLocale } from '../../preferences/locale-context'
import { DataRequestsPage } from '../../pages/DataRequestsPage'
import { ForbiddenPage } from '../../pages/ForbiddenPage'
import { AdminCorrectionController } from './controller'

// Both URL forms belong to this single, reviewer-scoped route. Only the
// connected view remounts when moving between the queue and request details.
export function CorrectionRoute() {
  const { status, authorizationStatus, profile, api } = useAuth()
  const { requestId } = useParams()
  const reviewer = status === 'authenticated' && authorizationStatus === 'available' && canReviewEmailCorrection(profile)
    ? profile?.id : undefined
  const controller = useMemo(() => reviewer ? new AdminCorrectionController(api.dataRequests, reviewer, async () => {
    const current = await api.me()
    return current.id === reviewer && canReviewEmailCorrection(current)
  }) : null, [reviewer, api])
  useLayoutEffect(() => {
    controller?.activate()
    return () => controller?.dispose()
  }, [controller])
  useLayoutEffect(() => { void controller?.load(requestId) }, [controller, requestId])
  if (!controller) return <ForbiddenPage />
  return <ConnectedCorrection key={requestId ? 'detail-' + requestId : 'list'} controller={controller} requestId={requestId} />
}

function ConnectedCorrection({ controller, requestId }: { controller: AdminCorrectionController; requestId?: string }) {
  const { locale } = useLocale()
  const navigate = useNavigate()
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  useEffect(() => {
    if (state.signInRequired) navigate('/login', { replace: true, state: { from: { pathname: requestId ? `/data-requests/${encodeURIComponent(requestId)}` : '/data-requests' } } })
  }, [state.signInRequired, navigate, requestId])
  useEffect(() => {
    let timer: number | undefined
    function schedule() {
      clearTimeout(timer)
      const due = controller.wakeAt()
      if (Number.isFinite(due)) timer = window.setTimeout(refresh, Math.min(2147483647, Math.max(0, due - Date.now())))
    }
    function refresh() {
      controller.tick()
      // A hidden tab skips polling without publishing a new state. Always
      // schedule the next expiry even when no render is triggered.
      schedule()
    }
    schedule()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [controller, state])
  if (state.view === 'forbidden') return <ForbiddenPage />
  if (state.routeId !== requestId) {
    return <DataRequestsPage locale={locale} view="loading" routeId={requestId} onAction={() => navigate('/data-requests')} />
  }
  return <DataRequestsPage {...state} locale={locale} onAction={(action, id) => {
    if (action === 'view' && id) navigate(`/data-requests/${encodeURIComponent(id)}`)
    else if (action === 'back') navigate('/data-requests')
    else if (action === 'home') navigate('/')
    else if (action === 'approve' && id === requestId) void controller.approve(state.request)
    else if (action === 'next' || action === 'previous' || action === 'retry') void controller.switchBatch(action)
    else void controller.load(requestId)
  }} />
}

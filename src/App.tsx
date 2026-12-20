import { MembershipWorkspace } from './pages/memberships/MembershipWorkspace'
import { CorrectionRoute } from './features/email-correction/CorrectionRoute'
import { BrandLoadingScreen, Button, Skeleton, ToastProvider } from '@hallelujahhomechurch/ui'
import { createBrowserRouter, Navigate, Outlet, Route, RouterProvider, Routes, useLocation } from 'react-router-dom'
import { lazy, Suspense, useEffect, useMemo, type ReactNode } from 'react'

import { ResourceAccessBoundary } from './pages/operations/ResourceAccessBoundary'
import { AuthProvider, useAuth } from './auth/auth-context'
import { readRuntimeConfig, recordingTraceEnabled, type RuntimeConfig } from './auth/runtime-config'
import { reservationDetailPath, reservationListPath } from './pages/operations/resource-routes'
import { AppLayout } from './components/AppLayout'
import { ForbiddenPage } from './pages/ForbiddenPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OAuthCallbackPage } from './pages/OAuthCallbackPage'
import { LocaleProvider, useLocale } from './preferences/locale-context'
import { firstAuthorizedAdminRoute, hasCapability, hasConsoleAccess, hasGlobalConsoleAccess, routeCapabilities, type AdminCapability } from './lib/access-control'

const AccessPage = lazy(() => import('./pages/AccessPage').then((module) => ({ default: module.AccessPage })))
const DonationSandboxPage = lazy(() => import('./pages/DonationSandboxPage').then((module) => ({default: module.DonationSandboxPage})))
const ServicePrincipalsPage = lazy(() => import('./pages/ServicePrincipalsPage').then(module => ({ default: module.ServicePrincipalsPage })))
const ServicePrincipalDetailPage = lazy(() => import('./pages/ServicePrincipalsPage').then(module => ({ default: module.ServicePrincipalDetailPage })))
const BulletinDetailPage = lazy(() => import('./pages/BulletinDetailPage').then((module) => ({ default: module.BulletinDetailPage })))
const LineHarnessPage = lazy(() => import('./pages/LineHarnessPage').then(m=>({default:m.LineHarnessPage})))
const OnlineBulletinEditorPage = lazy(() => import('./pages/bulletins/OnlineBulletinEditorPage').then(module=>({default:module.OnlineBulletinEditorPage})))
const BroadcastStudioPage = lazy(() => import('./pages/recordings/BroadcastStudioPage').then(module=>({default:module.BroadcastStudioPage})))
const BroadcastListPage = lazy(() => import('./pages/recordings/BroadcastListPage').then(module=>({default:module.BroadcastListPage})))
const BroadcastControlPage = lazy(() => import('./pages/recordings/BroadcastControlPage').then(module=>({default:module.BroadcastControlPage})))
const RecordingListPage = lazy(() => import('./pages/recordings/RecordingListPage').then((module) => ({ default: module.RecordingListPage })))
const RecordingAnalyticsPage = lazy(() => import('./pages/recordings/RecordingAnalyticsPage').then(module => ({default: module.RecordingAnalyticsPage})))
const RecordingDetailPage = lazy(() => import('./pages/recordings/RecordingDetailPage').then((module) => ({ default: module.RecordingDetailPage })))
const BulletinWatermarkLookup = lazy(() => import('./pages/BulletinWatermarkLookup').then((module) => ({ default: module.BulletinWatermarkLookup })))
const RecordingWatermarkLookup = lazy(() => import('./pages/RecordingWatermarkLookup').then((module) => ({ default: module.RecordingWatermarkLookup })))
const CampaignEditorPage = lazy(() => import('./pages/CampaignPages').then((module) => ({ default: module.CampaignEditorPage })))
const CampaignsPage = lazy(() => import('./pages/CampaignPages').then((module) => ({ default: module.CampaignsPage })))
const CampaignScheduleEditorPage = lazy(() => import('./pages/CampaignSchedulePages').then((module) => ({ default: module.CampaignScheduleEditorPage })))
const CampaignSchedulesPage = lazy(() => import('./pages/CampaignSchedulePages').then((module) => ({ default: module.CampaignSchedulesPage })))
const CmsPage = lazy(() => import('./pages/CmsPage').then((module) => ({ default: module.CmsPage })))
const ContentEditorPage = lazy(() => import('./pages/content/ContentEditorPage').then((module) => ({ default: module.ContentEditorPage })))
const ContentModulePage = lazy(() => import('./pages/content/ContentModulePage').then((module) => ({ default: module.ContentModulePage })))
const PageEditorPage = lazy(() => import('./pages/pages/PageEditorPage').then((module) => ({ default: module.PageEditorPage })))
const LegalPublicationPage = lazy(() => import('./pages/pages/LegalPublicationPage').then(module => ({default:module.LegalPublicationPage})))
const PageListPage = lazy(() => import('./pages/pages/PageListPage').then((module) => ({ default: module.PageListPage })))
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const SecurePage = lazy(() => import('./features/secure-transfer/SecurePage'))
const RegistrationsPage = lazy(() => import('./pages/operations/RegistrationsPage').then(module => ({ default: module.RegistrationsPage })))
const MeetingListPage = lazy(() => import('./pages/operations/MeetingListPage').then((module) => ({ default: module.MeetingListPage })))
const MeetingEditorPage = lazy(() => import('./pages/operations/MeetingEditorPage').then((module) => ({ default: module.MeetingEditorPage })))
const BookingRosterPage = lazy(() => import('./pages/operations/BookingRosterPage').then(module => ({ default: module.BookingRosterPage })))
const ResourceCreatePage = lazy(() => import('./pages/operations/ResourceCreatePage').then(module => ({ default: module.ResourceCreatePage })))
const ResourceDetailPage = lazy(() => import('./pages/operations/ResourceDetailPage').then(module => ({ default: module.ResourceDetailPage })))
const ResourceListPage = lazy(() => import('./pages/operations/ResourceListPage').then((module) => ({ default: module.ResourceListPage })))
const ReservationDetailPage = lazy(() => import('./pages/operations/ReservationDetailPage').then(module => ({ default: module.ReservationDetailPage })))
const ReservationListPage = lazy(() => import('./pages/operations/ReservationListPage').then((module) => ({ default: module.ReservationListPage })))
const RoleDetailPage = lazy(() => import('./pages/RoleDetailPage').then((module) => ({ default: module.RoleDetailPage })))
const UserDetailPage = lazy(() => import('./pages/UserDetailPage').then((module) => ({ default: module.UserDetailPage })))
const UsersPage = lazy(() => import('./pages/UsersPage').then((module) => ({ default: module.UsersPage })))
const AuditLogPage = lazy(() => import('./pages/AuditLogPage').then((module) => ({ default: module.AuditLogPage })))
const MemberFeatureGrantRedirect = lazy(() => import('./pages/memberships/MemberFeatureGrantRedirect').then((module) => ({ default: module.MemberFeatureGrantRedirect })))
const MembershipListPage = lazy(() => import('./pages/memberships/MembershipListPage').then((module) => ({ default: module.MembershipListPage })))
const MembershipCreatePage = lazy(() => import('./pages/memberships/MembershipCreatePage').then((module) => ({ default: module.MembershipCreatePage })))
const MembershipDetailPage = lazy(() => import('./pages/memberships/MembershipDetailPage').then((module) => ({ default: module.MembershipDetailPage })))
const OrgUnitPage = lazy(() => import('./pages/operations/OrgUnitPage').then((module) => ({ default: module.OrgUnitPage })))
const OrgUnitCreatePage = lazy(() => import('./pages/operations/OrgUnitCreatePage').then((module) => ({ default: module.OrgUnitCreatePage })))
const OrgUnitDetailPage = lazy(() => import('./pages/operations/OrgUnitDetailPage').then((module) => ({ default: module.OrgUnitDetailPage })))

type AppProps = {
  config?: Partial<RuntimeConfig>
	navigateExternal?: (url: string, replace?: boolean) => void
}

function App({ config, navigateExternal }: AppProps) {
  const router = useMemo(() => createBrowserRouter([{
    path: '*',
    element: (
      <LocaleProvider>
        <Notifications>
          <AuthProvider config={{ ...readRuntimeConfig(), ...config }} navigateExternal={navigateExternal}>
            <AppRoutes donationSandboxEnabled={config?.donationSandboxEnabled ?? readRuntimeConfig().donationSandboxEnabled === true} />
          </AuthProvider>
        </Notifications>
      </LocaleProvider>
    ),
  }]), [config, navigateExternal])

  return <RouterProvider router={router} />
}

function Notifications({ children }: { children: ReactNode }) {
  const { messages } = useLocale()
  return <ToastProvider dismissLabel={messages.close}>{children}</ToastProvider>
}

function AppRoutes({donationSandboxEnabled}: {donationSandboxEnabled: boolean}) {
  return (
    <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/oauth/callback" element={<OAuthCallbackPage />} />
          <Route element={<MembershipWorkspace />}>
            <Route element={<RequireAdmin />}>
              <Route element={<AppLayout donationSandboxEnabled={donationSandboxEnabled} />}>
                <Route element={<RequireCapability capability={routeCapabilities['/memberships']} />}>
                  <Route path="/memberships" element={<Deferred><MembershipListPage /></Deferred>} />
                  <Route path="/memberships/:memberId" element={<Deferred><MembershipDetailPage /></Deferred>} />
                </Route>
              </Route>
            </Route>
          </Route>
          <Route element={<RequireAdmin />}>
            <Route element={<AppLayout donationSandboxEnabled={donationSandboxEnabled} />}>
              <Route index element={<AdminIndex donationSandboxEnabled={donationSandboxEnabled} />} />
              <Route element={<RequireCapability capability={routeCapabilities['/donations/sandbox']} />}>
                <Route path="/donations/sandbox" element={<Deferred><DonationSandboxPage enabled={donationSandboxEnabled} /></Deferred>} />
                <Route path="/donations/sandbox/result" element={<Deferred><DonationSandboxPage enabled={donationSandboxEnabled} /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/line-harness']} />}>
                <Route path="/line-harness" element={<Deferred><LineHarnessPage /></Deferred>} />
                <Route path="/line-harness/setup" element={<Deferred><LineHarnessPage /></Deferred>} />
              </Route>
              <Route path="/forbidden" element={<ForbiddenPage />} />
              <Route path="/data-requests/:requestId?" element={<CorrectionRoute />} />
              <Route element={<RequireCapability capability={routeCapabilities['/users']} />}>
                <Route path="/users" element={<Deferred><UsersPage /></Deferred>} />
                <Route path="/users/:userId" element={<Deferred><UserDetailPage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/access']} />}>
                <Route path="/access" element={<Deferred><AccessPage /></Deferred>} />
                <Route path="/access/roles/:roleId" element={<Deferred><RoleDetailPage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/service-principals']} />}>
                <Route path="/service-principals" element={<Deferred><ServicePrincipalsPage /></Deferred>} />
                <Route path="/service-principals/:principalId" element={<Deferred><ServicePrincipalDetailPage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/audit']} />}>
                <Route path="/audit" element={<Deferred><AuditLogPage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/memberships']} />}>
                <Route path="/memberships/entitlements/batch" element={<Deferred><MemberFeatureGrantRedirect /></Deferred>} />
                <Route path="/memberships/new" element={<Deferred><MembershipCreatePage /></Deferred>} />
                <Route path="/memberships/organization-units" element={<Deferred><OrgUnitPage /></Deferred>} />
                <Route path="/memberships/organization-units/new" element={<Deferred><OrgUnitCreatePage /></Deferred>} />
                <Route path="/memberships/organization-units/:orgUnitId/members/new" element={<Deferred><MembershipCreatePage /></Deferred>} />
                <Route path="/memberships/organization-units/:orgUnitId" element={<Deferred><OrgUnitDetailPage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/secure']} />}>
                <Route path="/secure" element={<Deferred><SecurePage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/operations/registrations']} />}>
                <Route path="/operations/registrations" element={<Deferred><RegistrationsPage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/operations/meetings']} />}>
                <Route path="/operations/meetings" element={<Deferred><MeetingListPage /></Deferred>} />
                <Route path="/operations/meetings/:meetingId" element={<Deferred><MeetingEditorPage /></Deferred>} />
              </Route>
              <Route element={<ResourceAccessBoundary />}>
                <Route element={<RequireCapability capability="operations:resources:write" />}>
                  <Route path="/operations/resources/new" element={<Deferred><ResourceCreatePage /></Deferred>} />
                  <Route path="/operations/resources/rosters/:rosterId" element={<Deferred><BookingRosterPage /></Deferred>} />
                  <Route path="/operations/resources/rosters" element={<Deferred><BookingRosterPage /></Deferred>} />
                </Route>
                <Route element={<RequireCapability capability={routeCapabilities['/operations/resources']} />}>
                  <Route path="/operations/resources/:resourceId/edit" element={<Deferred><ResourceDetailPage edit /></Deferred>} />
                  <Route path="/operations/resources/:resourceId" element={<Deferred><ResourceDetailPage /></Deferred>} />
                  <Route path="/operations/resources" element={<Deferred><ResourceListPage /></Deferred>} />
                </Route>
                <Route element={<RequireCapability capability={routeCapabilities[reservationListPath]} />}>
                  <Route path="/operations/reservations" element={<LegacyReservationRedirect />} />
                  <Route path={reservationListPath} element={<Deferred><ReservationListPage /></Deferred>} />
                  <Route path={reservationListPath + '/:reservationId'} element={<Deferred><ReservationDetailPage /></Deferred>} />
                </Route>
              </Route>
              <Route path="/operations/helper-search" element={<Navigate to="/line-harness" replace />} />
              <Route path="/operations/media-sync/*" element={<Navigate to="/line-harness" replace />} />
              <Route path="/media-sync/*" element={<Navigate to="/line-harness" replace />} />
              <Route element={<RequireCapability capability={routeCapabilities['/content/bulletins']} />}>
                <Route path="/content/bulletins" element={<Deferred><CmsPage /></Deferred>} />
                <Route path="/content/bulletins/:issueId" element={<Deferred><BulletinDetailPage /></Deferred>} />
                <Route path="/content/bulletins/:issueId/online/:series/:contentLocale" element={<Deferred><OnlineBulletinEditorPage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/content/recordings']} />}>
                <Route path="/content/studio/:mode" element={<Deferred><BroadcastStudioPage /></Deferred>} />
                <Route path="/content/broadcasts" element={<Deferred><BroadcastListPage /></Deferred>} />
                <Route path="/content/broadcasts/:recordingId" element={<Deferred><BroadcastControlPage /></Deferred>} />
                <Route path="/content/recordings" element={<Deferred><RecordingListPage /></Deferred>} />
                <Route path="/content/recordings/analytics" element={<Deferred><RecordingAnalyticsPage /></Deferred>} />
                <Route path="/content/recordings/:recordingId" element={<Deferred><RecordingDetailPage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/content/bulletins/investigations']} />}>
                <Route path="/content/bulletins/investigations" element={<Deferred><BulletinWatermarkLookup /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/content/recordings/investigations']} />}>
                <Route path="/content/recordings/investigations" element={recordingTraceEnabled ? <Deferred><RecordingWatermarkLookup /></Deferred> : <Navigate to="/forbidden" replace />} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/content/news']} />}>
                <Route path="/content/news" element={<Deferred><ContentModulePage module="news" /></Deferred>} />
                <Route path="/content/news/new" element={<Deferred><ContentEditorPage module="news" /></Deferred>} />
                <Route path="/content/news/:contentId" element={<Deferred><ContentEditorPage module="news" /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/content/pages']} />}>
                <Route path="/content/legal/:scope" element={<Deferred><LegalPublicationPage /></Deferred>} />
                <Route path="/content/pages" element={<Deferred><PageListPage /></Deferred>} />
                <Route path="/content/pages/:pageId" element={<Deferred><PageEditorPage /></Deferred>} />
                <Route path="/content/pages/:pageId/history/new" element={<Deferred><ContentEditorPage module="history" /></Deferred>} />
                <Route path="/content/pages/:pageId/history/:contentId" element={<Deferred><ContentEditorPage module="history" /></Deferred>} />
                <Route path="/content/pages/:pageId/videos/new" element={<Deferred><ContentEditorPage module="videos" /></Deferred>} />
                <Route path="/content/pages/:pageId/videos/:contentId" element={<Deferred><ContentEditorPage module="videos" /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/campaigns']} />}>
                <Route path="/campaigns" element={<Deferred><CampaignsPage /></Deferred>} />
                <Route path="/campaigns/new" element={<Deferred><CampaignEditorPage /></Deferred>} />
                <Route path="/campaigns/:campaignId" element={<Deferred><CampaignEditorPage /></Deferred>} />
                <Route path="/campaign-schedules" element={<Deferred><CampaignSchedulesPage /></Deferred>} />
                <Route path="/campaign-schedules/new" element={<Deferred><CampaignScheduleEditorPage /></Deferred>} />
                <Route path="/campaign-schedules/:scheduleId" element={<Deferred><CampaignScheduleEditorPage /></Deferred>} />
              </Route>
              <Route path="/cms" element={<Navigate to="/content/bulletins" replace />} />
              <Route path="*" element={<NotFoundPage donationSandboxEnabled={donationSandboxEnabled} />} />
            </Route>
          </Route>
    </Routes>
  )
}

export function Deferred({ children }: { children: ReactNode }) {
  const { messages } = useLocale()
  return <Suspense fallback={<Skeleton className="route-loading-skeleton" label={messages.loading} />}>{children}</Suspense>
}

function RequireAdmin() {
  const { profile, status, isBootstrapping, authError, authorizationStatus, operationsAccess, navigation, redirectToPublicSite, retrySession } = useAuth()
  const { messages } = useLocale()
  const location = useLocation()

  const cachedShell = Object.values(navigation?.sources ?? {}).some(source => source.ids.includes('shell'))
  const shellPending = isBootstrapping || status === 'unavailable' || authorizationStatus === 'unavailable'
    || (profile && !hasGlobalConsoleAccess(profile) && operationsAccess.status !== 'available')
  if (cachedShell && shellPending) {
    return <AppLayout><Skeleton className="route-loading-skeleton" label={messages.checkingSession} />
      {status === 'unavailable' || authorizationStatus === 'unavailable' || operationsAccess.status === 'unavailable'
        ? <div role="alert"><p>{authError ?? messages.authUnavailable}</p><Button onPress={() => void retrySession()}>{messages.tryAgain}</Button></div> : null}
    </AppLayout>
  }
  if (isBootstrapping) {
    return <BrandLoadingScreen label={messages.checkingSession} />
  }

  if (status === 'unavailable') {
    return (
      <main className="center-screen">
        <div className="loading-panel" role="alert">
          <h1>{messages.cannotSignIn}</h1>
          <p>{authError ?? messages.authUnavailable}</p>
          <Button variant="primary" onPress={() => void retrySession()}>{messages.tryAgain}</Button>
        </div>
      </main>
    )
  }

  if (!profile) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  const globalAccess = hasGlobalConsoleAccess(profile)
  if (authorizationStatus === 'unavailable' || (!globalAccess && operationsAccess.status === 'unavailable')) {
    return <AppLayout><div className="loading-panel" role="alert">
      <h1>{messages.accessUnavailable}</h1>
      <p>{authError ?? messages.authUnavailable}</p>
      <Button variant="primary" onPress={() => void retrySession()}>{messages.tryAgain}</Button>
    </div></AppLayout>
  }

  if (!globalAccess && operationsAccess.status === 'loading') return <BrandLoadingScreen label={messages.checkingSession} />
  if (!hasConsoleAccess(profile, operationsAccess)) return <PublicSiteRedirect redirect={redirectToPublicSite} />

  return <Outlet />
}

function LegacyReservationRedirect() {
  const { search, hash } = useLocation()
  const params = new URLSearchParams(search)
  const id = params.get('id')
  params.delete('id')
  return <Navigate replace to={{ pathname: id ? reservationDetailPath(id) : reservationListPath, search: params.toString(), hash }} />
}

function AdminIndex({donationSandboxEnabled}: {donationSandboxEnabled: boolean}) {
  const { operationsAccess, profile } = useAuth()
  const route = firstAuthorizedAdminRoute(profile, operationsAccess, donationSandboxEnabled)
  if (route === '/') return <Deferred><DashboardPage /></Deferred>
  return <Navigate to={route ?? '/forbidden'} replace />
}

function PublicSiteRedirect({ redirect }: { redirect: () => void }) {
  const { messages } = useLocale()
  useEffect(() => redirect(), [redirect])
  return <BrandLoadingScreen label={messages.checkingSession} />
}

function RequireCapability({ capability }: { capability: AdminCapability }) {
  const { operationsAccess, profile } = useAuth()
  return hasCapability(profile, capability, operationsAccess) ? <Outlet /> : <Navigate to="/forbidden" replace />
}


export default App

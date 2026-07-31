import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { lazy, Suspense, type ReactNode } from 'react'

import { AuthProvider, useAuth } from './auth/auth-context'
import { readRuntimeConfig, type RuntimeConfig } from './auth/runtime-config'
import { AppLayout } from './components/AppLayout'
import { ForbiddenPage } from './pages/ForbiddenPage'
import { LoginPage } from './pages/LoginPage'
import { OAuthCallbackPage } from './pages/OAuthCallbackPage'
import { LocaleProvider, useLocale } from './preferences/locale-context'
import { hasCapability, hasConsoleAccess, routeCapabilities, type AdminCapability } from './lib/access-control'

const AccessPage = lazy(() => import('./pages/AccessPage').then((module) => ({ default: module.AccessPage })))
const CmsPage = lazy(() => import('./pages/CmsPage').then((module) => ({ default: module.CmsPage })))
const ContentModulePage = lazy(() => import('./pages/content/ContentModulePage').then((module) => ({ default: module.ContentModulePage })))
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const OAuthClientsPage = lazy(() => import('./pages/OAuthClientsPage').then((module) => ({ default: module.OAuthClientsPage })))
const UsersPage = lazy(() => import('./pages/UsersPage').then((module) => ({ default: module.UsersPage })))

type AppProps = {
  config?: Partial<RuntimeConfig>
	navigateExternal?: (url: string, replace?: boolean) => void
}

function App({ config, navigateExternal }: AppProps) {
  return (
    <LocaleProvider>
      <BrowserRouter>
        <AuthProvider config={{ ...readRuntimeConfig(), ...config }} navigateExternal={navigateExternal}>
          <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/oauth/callback" element={<OAuthCallbackPage />} />
          <Route element={<RequireAdmin />}>
            <Route element={<AppLayout />}>
              <Route index element={<Deferred><DashboardPage /></Deferred>} />
              <Route path="/forbidden" element={<ForbiddenPage />} />
              <Route element={<RequireCapability capability={routeCapabilities['/users']} />}>
                <Route path="/users" element={<Deferred><UsersPage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/access']} />}>
                <Route path="/access" element={<Deferred><AccessPage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/oauth-clients']} />}>
                <Route path="/oauth-clients" element={<Deferred><OAuthClientsPage /></Deferred>} />
              </Route>
              <Route element={<RequireCapability capability={routeCapabilities['/content/news']} />}>
                <Route path="/content/bulletins" element={<Deferred><CmsPage /></Deferred>} />
                <Route path="/content/news" element={<Deferred><ContentModulePage module="news" /></Deferred>} />
                <Route path="/content/history" element={<Deferred><ContentModulePage module="history" /></Deferred>} />
                <Route path="/content/videos" element={<Deferred><ContentModulePage module="videos" /></Deferred>} />
              </Route>
              <Route path="/cms" element={<Navigate to="/content/bulletins" replace />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </LocaleProvider>
  )
}

function Deferred({ children }: { children: ReactNode }) {
  return <Suspense fallback={null}>{children}</Suspense>
}

function RequireAdmin() {
  const { profile, isBootstrapping } = useAuth()
  const { messages } = useLocale()
  const location = useLocation()

  if (isBootstrapping) {
    return <span className="hhc-sr-only" role="status">{messages.checkingSession}</span>
  }

  if (!profile) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (!hasConsoleAccess(profile) && location.pathname !== '/forbidden') {
    return <Navigate to="/forbidden" replace />
  }

  return <Outlet />
}

function RequireCapability({ capability }: { capability: AdminCapability }) {
  const { profile } = useAuth()
  return hasCapability(profile, capability) ? <Outlet /> : <Navigate to="/forbidden" replace />
}

export default App

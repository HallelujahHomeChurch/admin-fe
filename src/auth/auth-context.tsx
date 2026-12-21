/* oxlint-disable react/only-export-components */
import {
  AccountSessionError,
  createAccountSessionClient,
  createBrowserAccountAuthRuntime,
  safeReturnTo,
  type AccountAuthState,
  type NavigationPresentation,
} from '@hallelujahhomechurch/account-client'
import { createOperationsClient, createRegistrationWindowsClient, type OperationsAccessState } from '@hallelujahhomechurch/operations-client'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'

import { createAdminNavigationPresentation, accountNavigation, operationsNavigation } from '../lib/navigation-presentation'
import { AdminApi, type Profile } from '../lib/api'
import { AuditApi, MockAuditApi } from '../lib/audit-api'
import { CmsApi } from '../lib/cms-api'
import { MockAdminApi } from '../lib/mock-api'
import { MockCmsApi } from '../lib/mock-cms-api'
import { OperationsApi } from '../lib/operations-api'
import {PrivateCoverProvider} from '../lib/use-private-cover'
import {privateCoverCache} from '../lib/private-cover-cache'
import {hasPermission} from '../lib/access-control'
import { syncOnlineRecoveryAccount } from '../lib/online-bulletin-recovery'
import { accountAuthorizeBaseUrl, readRuntimeConfig, type RuntimeConfig } from './runtime-config'

export type AdminApiClient = AdminApi | MockAdminApi
export type CmsApiClient = CmsApi | MockCmsApi
export type OperationsApiClient = OperationsApi | MockCmsApi
export type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'unavailable'

type AuthContextValue = {
  navigation: NavigationPresentation
  api: AdminApiClient
  auditApi: AuditApi | MockAuditApi
  cmsApi: CmsApiClient
  operationsApi: OperationsApiClient
  profile: Profile | null
  operationsAccess: OperationsAccessState
  authorizationStatus: 'available' | 'unavailable'
  getAccessToken: () => string | null
  refreshAccessToken: (rejectedToken?: string) => Promise<string | null>
  status: AuthStatus
  isCheckingSession?: boolean
  isBootstrapping: boolean
  authError: string | null
  logoutError: string | null
  signIn: (returnTo?: string) => Promise<string | null>
  completeOAuthCallback: () => Promise<string>
  logout: () => Promise<void>
  refreshProfile: (signal?: AbortSignal) => Promise<Profile>
  retrySession: () => Promise<void>
  redirectToPublicSite: () => void
}

type AuthState = {
  status: AuthStatus
  profile: Profile | null
  accessToken: string | null
  authError: string | null
  logoutError: string | null
  operationsAccess: OperationsAccessState
  authorizationStatus: 'available' | 'unavailable'
}

const emptyState: AuthState = {
  status: 'loading', profile: null, accessToken: null, authError: null, logoutError: null,
  operationsAccess: { status: 'loading' },
  authorizationStatus: 'available',
}
const AuthContext = createContext<AuthContextValue | null>(null)

function defaultNavigateExternal(url: string, replace = false) {
  if (replace) window.location.replace(url)
  else window.location.assign(url)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function hasSharedSignOut() {
  return document.cookie.split(';').some((cookie) => cookie.trim() === 'hhc_sso_hint=0')
}

export function AuthProvider({ children, config = readRuntimeConfig(), navigateExternal = defaultNavigateExternal }: {
  children: ReactNode
  config?: RuntimeConfig
  navigateExternal?: (url: string, replace?: boolean) => void
}) {
  const presentation = useMemo(createAdminNavigationPresentation, [])
  const navigation = useSyncExternalStore(presentation.subscribe, presentation.getSnapshot)
  const tokenRef = useRef<string | null>(null)
  const stateRef = useRef<AuthState>(emptyState)
  const revisionRef = useRef(0)
  const operationsAccessRequestRef = useRef(0)
  const callbackRef = useRef<Promise<string> | null>(null)
  const hydrationRef = useRef<Promise<void> | null>(null)
  const [isCheckingSession, setCheckingSession] = useState(false)
  const [state, setState] = useState<AuthState>(emptyState)

  const commitState = useCallback((next: AuthState) => {
    if (next.status === 'authenticated') syncOnlineRecoveryAccount(next.profile?.id ?? null)
    else if (next.status === 'anonymous') syncOnlineRecoveryAccount(null)
    tokenRef.current = next.accessToken
    stateRef.current = next
    setState(next)
  }, [])
  const patchState = useCallback((patch: Partial<AuthState>) => commitState({ ...stateRef.current, accessToken: tokenRef.current, ...patch }), [commitState])
  const getAccessToken = useCallback(() => tokenRef.current, [])

  const sessionClient = useMemo(() => createAccountSessionClient({ baseUrl: config.accountApiBaseUrl }), [config.accountApiBaseUrl])
  const authRuntime = useMemo(() => createBrowserAccountAuthRuntime({
    client: sessionClient,
    onEvent: ({stage, outcome}) => {
      if (stage === 'session') setCheckingSession(outcome === 'started')
    },
    presentation,
    oauth: {
      authorizeBaseUrl: accountAuthorizeBaseUrl(config.accountSiteUrl),
      tokenBaseUrl: config.accountApiBaseUrl,
      clientId: config.adminClientId,
      redirectUri: config.redirectUri,
      scope: config.oauthScope,
    },
  }), [config.accountApiBaseUrl, config.accountSiteUrl, config.adminClientId, config.oauthScope, config.redirectUri, presentation, sessionClient])

  const runtimeRefresh = useCallback(async (rejectedToken: string) => {
    const token = await authRuntime.refreshAfterUnauthorized(rejectedToken)
    if (token) tokenRef.current = token
    return token
  }, [authRuntime])

  const api = useMemo<AdminApiClient>(() => config.mockApi ? new MockAdminApi() : new AdminApi({
    baseUrl: config.accountApiBaseUrl,
    getAccessToken: () => tokenRef.current,
    setAccessToken: (token) => { tokenRef.current = token },
    refreshAfterUnauthorized: runtimeRefresh,
  }), [config.accountApiBaseUrl, config.mockApi, runtimeRefresh])

  const refreshAccessToken = useCallback(async (rejectedToken = tokenRef.current ?? undefined) => {
    if (config.mockApi) {
      const token = await api.refreshAccessToken()
      tokenRef.current = token
      return token
    }
    const token = rejectedToken ? await runtimeRefresh(rejectedToken) : await authRuntime.getAccessToken()
    if (token) tokenRef.current = token
    return token
  }, [api, authRuntime, config.mockApi, runtimeRefresh])


  const cmsApi = useMemo<CmsApiClient>(() => config.mockApi ? new MockCmsApi() : new CmsApi({
    baseUrl: config.hhcWebApiBaseUrl, getAccessToken: () => tokenRef.current, refreshAccessToken,
  }), [config.hhcWebApiBaseUrl, config.mockApi, refreshAccessToken])
  const auditApi = useMemo(() => config.mockApi ? new MockAuditApi() : new AuditApi({
    getAccessToken: () => tokenRef.current, refreshAfterUnauthorized: runtimeRefresh,
  }), [config.mockApi, runtimeRefresh])
  const operationsOptions = useMemo(() => ({
    baseUrl: config.operationsApiBaseUrl,
    getAccessToken: async () => tokenRef.current,
    refreshAfterUnauthorized: async (rejectedToken: string) => {
      const reviewer = stateRef.current.profile?.id
      if (!reviewer || !/^\/memberships(?:\/|$)/.test(window.location.pathname)) return runtimeRefresh(rejectedToken)
      // A refreshed token may belong to a different browser session. Never
      // replay the previous reviewer's search with that token.
      const token = await authRuntime.refreshAfterUnauthorized(rejectedToken)
      const session = token && await sessionClient.getSession().catch(() => null)
      if (!session || !session.authenticated || session.user.id !== reviewer ||
        session.permission_availability.status !== 'available' || stateRef.current.profile?.id !== reviewer) {
        await authRuntime.revalidate()
        return null
      }
      tokenRef.current = token
      return token
    },
  }), [config.operationsApiBaseUrl, runtimeRefresh, authRuntime, sessionClient])
  const operationsClient = useMemo(() => createOperationsClient(operationsOptions), [operationsOptions])
  const operationsApi = useMemo<OperationsApiClient>(() => config.mockApi ? new MockCmsApi()
    : new OperationsApi(operationsClient, createRegistrationWindowsClient(operationsOptions).admin),
  [config.mockApi, operationsClient, operationsOptions])

  const loadOperationsAccess = useCallback(async (): Promise<OperationsAccessState> => {
    if (config.mockApi) return { status: 'available', snapshot: { memberDetailsEligible: false, memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: 'mock' } }
    try {
      const snapshot = await operationsClient.getMyAccess()
      if (!Array.isArray(snapshot.orgRoles) || !snapshot.orgRoles.every((grant) =>
        isNonEmptyString(grant?.role) && isNonEmptyString(grant.assignmentId) && isNonEmptyString(grant.orgUnit?.id),
      ) || !Array.isArray(snapshot.responsibilities) || !snapshot.responsibilities.every((responsibility) =>
        isNonEmptyString(responsibility?.responsibilityId) && isNonEmptyString(responsibility.orgUnit?.id),
      )) return { status: 'unavailable' }
      return { status: 'available', snapshot }
    }
    catch { return { status: 'unavailable' } }
  }, [config.mockApi, operationsClient])

  const loadProfile = useCallback(async (signal?: AbortSignal): Promise<Profile> => {
    signal?.throwIfAborted()
    const profile = signal ? await api.me(signal) : await api.me()
    signal?.throwIfAborted()
    if (!('windows' in operationsApi) || !operationsApi.windows || profile.permissions?.includes('operations:registrations:manage')) return profile
    try {
      const timeout = AbortSignal.timeout(5000)
      const result = await operationsApi.windows.query({}, signal ? AbortSignal.any([signal, timeout]) : timeout)
      signal?.throwIfAborted()
      if (('annualFees' in result && result.annualFees === true) || result.globalAdmin || result.rows.some(row => row.authorityId && (row.globalAdmin || ((row.eventAdmin || ('ticketOperator' in row && row.ticketOperator === true)) && row.assignmentId)))) {
        return {...profile, annualDesk:true}
      }
    } catch {
      // Only the optional office lookup may fail without invalidating the profile.
      signal?.throwIfAborted()
    }
    return profile
  }, [api, operationsApi])

  const hydrate = useCallback((snapshot: AccountAuthState = authRuntime.getSnapshot()) => {
    if (snapshot.status === 'anonymous') {
      revisionRef.current += 1
      hydrationRef.current = null
      commitState({ ...emptyState, status: 'anonymous' })
      return Promise.resolve()
    }
    if (snapshot.status === 'authenticated' && stateRef.current.profile && stateRef.current.profile.id !== snapshot.session.user.id) {
      revisionRef.current += 1
      hydrationRef.current = null
      commitState({ ...emptyState })
    }
    if (hydrationRef.current) return hydrationRef.current
    const revision = revisionRef.current
    // A same-account revalidation can start while the previous Operations request is still pending.
    const accessRequest = ++operationsAccessRequestRef.current
    const pending = (async () => {
      if (snapshot.status === 'checking') { patchState({ status: 'loading' }); return }
      if (snapshot.status === 'unavailable') {
        commitState({ ...stateRef.current, status: 'unavailable', accessToken: null, authError: authMessage(snapshot.error) })
        return
      }
      const identityProfile: Profile = {
        id: snapshot.session.user.id,
        email: snapshot.session.user.email,
        avatar_url: snapshot.session.user.avatar_url ?? undefined,
        permissions: [...snapshot.session.permissions],
      }
      if (snapshot.session.permissionAvailability.status === 'unavailable') {
        commitState({ ...emptyState, status: 'authenticated', profile: identityProfile, authorizationStatus: 'unavailable', operationsAccess: { status: 'unavailable' }, authError: 'Unable to check account permissions. Try again.' })
        return
      }
      if (stateRef.current.operationsAccess.status !== 'loading') patchState({ operationsAccess: { status: 'loading' } })
      try {
        const token = await authRuntime.getAccessToken()
        if (!token) throw new AccountSessionError(401, 'ACCESS_TOKEN_REQUIRED')
        tokenRef.current = token
        const commitNavigation = presentation.capture(snapshot.session.user.id)
        const profile = await loadProfile()
        if (revision !== revisionRef.current) return
        if (profile.id !== snapshot.session.user.id) { authRuntime.clear(); return }
        commitNavigation('account', accountNavigation(profile))
        commitState({ ...emptyState, status: 'authenticated', accessToken: tokenRef.current, profile })
        void loadOperationsAccess().then((operationsAccess) => {
          if (revision !== revisionRef.current || accessRequest !== operationsAccessRequestRef.current
            || stateRef.current.status !== 'authenticated' || stateRef.current.profile?.id !== profile.id
            || stateRef.current.authorizationStatus !== 'available') return
          commitNavigation('operations', operationsNavigation(operationsAccess))
          patchState({ operationsAccess })
        })
      } catch (error) {
        if (revision !== revisionRef.current) return
        if (error instanceof AccountSessionError && (error.status === 400 || error.status === 401)) {
          authRuntime.clear()
          commitState({ ...emptyState, status: 'anonymous' })
          return
        }
        commitState({ ...stateRef.current, status: 'unavailable', accessToken: null, authError: authMessage(error) })
      }
    })().finally(() => { if (hydrationRef.current === pending) hydrationRef.current = null })
    hydrationRef.current = pending
    return pending
  }, [authRuntime, commitState, loadOperationsAccess, loadProfile, patchState, presentation])

  const bootstrapMock = useCallback(async () => {
    const token = await api.issueAccessToken()
    if (!token) { commitState({ ...emptyState, status: 'anonymous' }); return }
    tokenRef.current = token
    const [profile, operationsAccess] = await Promise.all([api.me(), loadOperationsAccess()])
    presentation.identify(profile.id)
    presentation.capture(profile.id)('account', accountNavigation(profile))
    if (operationsAccess.status === 'available') presentation.capture(profile.id)('operations', operationsNavigation(operationsAccess))
    commitState({ ...emptyState, status: 'authenticated', accessToken: token, profile, operationsAccess })
  }, [api, commitState, loadOperationsAccess, presentation])

  const revalidateMock = useCallback(async () => {
    const [profile, operationsAccess] = await Promise.all([api.me(), loadOperationsAccess()])
    presentation.identify(profile.id)
    presentation.capture(profile.id)('account', accountNavigation(profile))
    if (operationsAccess.status === 'available') presentation.capture(profile.id)('operations', operationsNavigation(operationsAccess))
    patchState({ status: 'authenticated', profile, operationsAccess, authError: null })
  }, [api, loadOperationsAccess, patchState, presentation])

  useEffect(() => {
    if (config.mockApi) {
      void bootstrapMock()
      const onActivity = () => { void revalidateMock() }
      window.addEventListener('focus', onActivity)
      window.addEventListener('pageshow', onActivity)
      document.addEventListener('visibilitychange', onActivity)
      return () => {
        window.removeEventListener('focus', onActivity)
        window.removeEventListener('pageshow', onActivity)
        document.removeEventListener('visibilitychange', onActivity)
      }
    }
    if (window.location.pathname === '/login' && new URLSearchParams(window.location.search).get('signed_out') === '1') {
      commitState({ ...emptyState, status: 'anonymous' })
      return
    }
    const unsubscribe = authRuntime.subscribe(() => { if (!hasSharedSignOut()) void hydrate() })
    const onSharedSignOut = () => {
      if (!hasSharedSignOut()) return
      void sessionClient.logoutAll().then(() => {
        authRuntime.clear()
        commitState({ ...emptyState, status: 'anonymous' })
      }).catch(() => patchState({ logoutError: 'Unable to sign out. Try again.' }))
    }
    window.addEventListener('focus', onSharedSignOut)
    void (async () => {
      if (hasSharedSignOut()) {
        try { await sessionClient.logoutAll() } catch { /* runtime check reports availability */ }
      }
      await authRuntime.start()
      await hydrate()
    })()
    return () => { window.removeEventListener('focus', onSharedSignOut); unsubscribe(); authRuntime.dispose() }
  }, [authRuntime, bootstrapMock, commitState, config.mockApi, hydrate, patchState, revalidateMock, sessionClient])

  const signIn = useCallback(async (returnTo = '/') => {
    patchState({ authError: null })
    if (config.mockApi) { await bootstrapMock(); return returnTo }
    await authRuntime.beginSignIn(returnTo)
    return null
  }, [authRuntime, bootstrapMock, config.mockApi, patchState])

  const completeOAuthCallback = useCallback(() => {
    if (callbackRef.current) return callbackRef.current
    const returnTo = callbackReturnTo(config.adminClientId)
    const pending = (config.mockApi ? bootstrapMock().then(() => ({ status: 'authenticated' as const })) : authRuntime.completeSignIn(window.location.href))
      .then(async (snapshot) => {
        if (!config.mockApi) await hydrate(snapshot as AccountAuthState)
        if (snapshot.status !== 'authenticated') throw new Error('OAuth callback did not create a session.')
        return returnTo
      })
      .finally(() => { callbackRef.current = null })
    callbackRef.current = pending
    return pending
  }, [authRuntime, bootstrapMock, config.adminClientId, config.mockApi, hydrate])

  const refreshProfile = useCallback(async (signal?: AbortSignal) => {
    const revision = revisionRef.current
    const profile = await loadProfile(signal)
    signal?.throwIfAborted()
    if (revision !== revisionRef.current) return profile
    presentation.identify(profile.id)
    presentation.capture(profile.id)('account', accountNavigation(profile))
    patchState({ status: 'authenticated', profile, authError: null })
    return profile
  }, [loadProfile, patchState, presentation])

  const retrySession = useCallback(async () => {
    if (config.mockApi) return bootstrapMock()
    await hydrate(await authRuntime.revalidate())
  }, [authRuntime, bootstrapMock, config.mockApi, hydrate])

  const logout = useCallback(async () => {
    revisionRef.current += 1
    patchState({ logoutError: null })
    try {
      await privateCoverCache.setAccount(null)
      if (config.mockApi) await api.logoutAll()
      else await authRuntime.signOut()
      authRuntime.clear()
      presentation.clear()
      commitState({ ...emptyState, status: 'anonymous' })
      navigateExternal('/login?signed_out=1', true)
    } catch { patchState({ logoutError: 'Unable to sign out. Try again.' }) }
  }, [api, authRuntime, commitState, config.mockApi, navigateExternal, patchState, presentation])

  const redirectToPublicSite = useCallback(() => navigateExternal(config.publicSiteUrl, true), [config.publicSiteUrl, navigateExternal])
  const value = useMemo<AuthContextValue>(() => ({
    navigation, api, auditApi, cmsApi, operationsApi, getAccessToken, refreshAccessToken,
    profile: state.profile, operationsAccess: state.operationsAccess, authorizationStatus: state.authorizationStatus,
    status: state.status, authError: state.authError, logoutError: state.logoutError,
    isCheckingSession, isBootstrapping: state.status === 'loading', signIn, completeOAuthCallback, logout,
    refreshProfile, retrySession, redirectToPublicSite,
  }), [isCheckingSession, navigation, api, auditApi, cmsApi, completeOAuthCallback, getAccessToken, logout, operationsApi, redirectToPublicSite, refreshAccessToken, refreshProfile, retrySession, signIn, state])

  return <AuthContext.Provider value={value}><PrivateCoverProvider accountId={state.status==='anonymous'?null:state.status==='authenticated'&&state.authorizationStatus==='available'?(hasPermission(state.profile,'cms:recordings:read')?state.profile?.id:null):undefined}>{children}</PrivateCoverProvider></AuthContext.Provider>
}

function callbackReturnTo(clientId: string) {
  try {
    const transaction = JSON.parse(sessionStorage.getItem(`hhc:oauth:${clientId}`) ?? '{}') as { returnTo?: unknown }
    return safeReturnTo(typeof transaction.returnTo === 'string' ? transaction.returnTo : '/')
  } catch { return '/' }
}

function authMessage(error: unknown) {
  return error instanceof AccountSessionError && error.status === 429
    ? 'Account access is temporarily rate limited. Try again later.'
    : 'Unable to check your HHC account. Try again.'
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}

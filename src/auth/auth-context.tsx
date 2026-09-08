/* oxlint-disable react/only-export-components */
import { canAccessAdmin, isPermissionList, currentReturnTo, resolveAccountAuth } from '@hallelujahhomechurch/account-client'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { AdminApi, ApiError, type AdminCapabilities, type Profile } from '../lib/api'
import { CmsApi } from '../lib/cms-api'
import { MockAdminApi } from '../lib/mock-api'
import { MockCmsApi } from '../lib/mock-cms-api'
import {
  buildAuthorizeUrl,
  clearOAuthTransaction,
  createOAuthTransactionOnce,
  readOAuthTransaction,
  validateOAuthState,
} from './pkce'
import { readRuntimeConfig, type RuntimeConfig } from './runtime-config'

export type AdminApiClient = AdminApi | MockAdminApi
export type CmsApiClient = CmsApi | MockCmsApi

type AuthContextValue = {
  api: AdminApiClient
  cmsApi: CmsApiClient
  profile: Profile | null
  capabilities: AdminCapabilities
  getAccessToken: () => string | null
  refreshAccessToken: () => Promise<string | null>
  status: AuthStatus
  isBootstrapping: boolean
  authError: string | null
  logoutError: string | null
  signIn: (returnTo?: string) => Promise<string | null>
  completeOAuthCallback: (code: string, state: string) => Promise<string>
  logout: () => Promise<void>
  refreshProfile: () => Promise<Profile>
  retrySession: () => Promise<void>
  redirectToPublicSite: () => void
}

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'denied' | 'unavailable'

type AuthState = {
  status: AuthStatus
  profile: Profile | null
  accessToken: string | null
  authError: string | null
  logoutError: string | null
  capabilities: AdminCapabilities
}

const emptyState: AuthState = {
  status: 'loading',
  profile: null,
  accessToken: null,
  authError: null,
  logoutError: null,
  capabilities: { dsr: { enabled: false } },
}

const AuthContext = createContext<AuthContextValue | null>(null)

function defaultNavigateExternal(url: string, replace = false) {
  if (replace) window.location.replace(url)
  else window.location.assign(url)
}

function hasSharedSignOut() {
  return document.cookie.split(';').some((cookie) => cookie.trim() === 'hhc_sso_hint=0')
}

export function AuthProvider({
  children,
  config = readRuntimeConfig(),
  navigateExternal = defaultNavigateExternal,
}: {
  children: ReactNode
  config?: RuntimeConfig
  navigateExternal?: (url: string, replace?: boolean) => void
}) {
  const tokenRef = useRef<string | null>(null)
  const [state, setState] = useState<AuthState>(emptyState)
  const stateRef = useRef<AuthState>(emptyState)
  const revisionRef = useRef(0)
  const authorizationRef = useRef<Promise<void> | null>(null)
  const callbackRef = useRef<{ key: string; promise: Promise<string> } | null>(null)
  const revalidationRef = useRef<Promise<void> | null>(null)
  const initialReturnToRef = useRef(currentReturnTo(window.location))
  const shouldAuthorizeInitialRef = useRef(
    window.location.pathname !== '/oauth/callback'
      && !(window.location.pathname === '/login' && new URLSearchParams(window.location.search).get('signed_out') === '1'),
  )
  const bootstrapRef = useRef<{ revision: number; promise: Promise<AuthState> } | null>(null)
  const capabilitiesRef = useRef<Promise<AdminCapabilities> | null>(null)

  const setTokenRef = useCallback((token: string | null) => {
    tokenRef.current = token
  }, [])
  const syncAccessToken = useCallback((token: string | null) => {
    tokenRef.current = token
    if (stateRef.current.status !== 'authenticated' && stateRef.current.status !== 'unavailable') return
    const next = { ...stateRef.current, accessToken: token }
    stateRef.current = next
    setState(next)
  }, [])
  const getAccessToken = useCallback(() => tokenRef.current, [])

  const commitState = useCallback((next: AuthState) => {
    tokenRef.current = next.accessToken
    stateRef.current = next
    setState(next)
  }, [])

  const patchState = useCallback((patch: Partial<AuthState>) => {
    commitState({ ...stateRef.current, ...patch })
  }, [commitState])

  const api = useMemo<AdminApiClient>(() => {
    if (config.mockApi) return new MockAdminApi()
    return new AdminApi({
      baseUrl: config.accountApiBaseUrl,
      getAccessToken: () => tokenRef.current,
      setAccessToken: syncAccessToken,
    })
  }, [config.accountApiBaseUrl, config.mockApi, syncAccessToken])

  const refreshAccessToken = useCallback(async () => {
    const previousToken = tokenRef.current
    const token = await api.refreshAccessToken()
    if (!token || (tokenRef.current !== previousToken && tokenRef.current !== token)) return null
    syncAccessToken(token)
    return token
  }, [api, syncAccessToken])

  const discoverCapabilities = useCallback(() => {
    capabilitiesRef.current ??= api.getCapabilities().catch(() => ({ dsr: { enabled: false } }))
    return capabilitiesRef.current
  }, [api])

  const cmsApi = useMemo<CmsApiClient>(() => {
    if (config.mockApi) return new MockCmsApi()
    return new CmsApi({
      baseUrl: config.hhcWebApiBaseUrl,
      getAccessToken: () => tokenRef.current,
      refreshAccessToken,
    })
  }, [config.hhcWebApiBaseUrl, config.mockApi, refreshAccessToken])

  const refreshProfile = useCallback(async () => {
    const revision = revisionRef.current
    const nextProfile = await api.me()
    if (revision === revisionRef.current) {
      patchState({ status: 'authenticated', profile: nextProfile, authError: null })
    }
    return nextProfile
  }, [api, patchState])

  const beginAuthorization = useCallback((returnTo: string, prompt?: 'none') => {
    if (authorizationRef.current) return authorizationRef.current
    const request = (async () => {
      const transaction = await createOAuthTransactionOnce(returnTo)
      navigateExternal(buildAuthorizeUrl(config, transaction, prompt ? { prompt } : {}).toString())
    })()
    authorizationRef.current = request
    void request.catch(() => {
      authorizationRef.current = null
    })
    return request
  }, [config, navigateExternal])

  const redirectToPublicSite = useCallback(() => {
    navigateExternal(config.publicSiteUrl, true)
  }, [config.publicSiteUrl, navigateExternal])

  const signIn = useCallback(async (returnTo = currentReturnTo(window.location)) => {
    patchState({ authError: null })
    if (config.mockApi) {
      revisionRef.current += 1
      const revision = revisionRef.current
      const token = await api.refreshAccessToken()
      if (!token) {
        commitState({ ...emptyState, status: 'anonymous' })
        return returnTo
      }
      setTokenRef(token)
      const [nextProfile, capabilities] = await Promise.all([api.me(), discoverCapabilities()])
      if (revision === revisionRef.current) {
        commitState({ ...emptyState, status: 'authenticated', accessToken: token, profile: nextProfile, capabilities })
      }
      return returnTo
    }

    await beginAuthorization(returnTo)
    return null
  }, [api, beginAuthorization, commitState, config.mockApi, discoverCapabilities, patchState, setTokenRef])

  const completeOAuthCallback = useCallback(async (code: string, state: string) => {
    const key = `${code}:${state}`
    if (callbackRef.current?.key === key) return callbackRef.current.promise
    const promise = (async () => {
      const transaction = readOAuthTransaction()
      if (!validateOAuthState(transaction, state)) {
        throw new Error('OAuth state did not match this browser session.')
      }

      const session = await resolveAccountAuth(api)
      if (session.status === 'unavailable' || (session.status === 'authenticated' && !isPermissionList(session.user.permissions))) {
        throw new Error('Unable to check account permissions. Try again.')
      }
      if (session.status === 'authenticated' && !canAccessAdmin(session.user.permissions!)) {
        revisionRef.current += 1
        commitState({ ...emptyState, status: 'denied' })
        clearOAuthTransaction()
        return transaction.returnTo
      }

      revisionRef.current += 1
      const revision = revisionRef.current
      const response = await api.exchangeCode({
        code,
        codeVerifier: transaction.codeVerifier,
        clientId: config.adminClientId,
        redirectUri: config.redirectUri,
      })
      const token = response.access_token ?? null
      if (!token) throw new Error('OAuth token exchange returned no access token.')
      const previousToken = tokenRef.current
      setTokenRef(token)
      let nextProfile: Profile
      let capabilities: AdminCapabilities
      try {
        [nextProfile, capabilities] = await Promise.all([api.me(), discoverCapabilities()])
      } catch (error) {
        if (revision === revisionRef.current) setTokenRef(previousToken)
        throw error
      }
      if (revision !== revisionRef.current) {
        setTokenRef(stateRef.current.accessToken)
        return transaction.returnTo
      }
      commitState({ ...emptyState, status: 'authenticated', accessToken: token, profile: nextProfile, capabilities })
      clearOAuthTransaction()
      return transaction.returnTo
    })()
    callbackRef.current = { key, promise }
    return promise
  }, [api, commitState, config.adminClientId, config.redirectUri, discoverCapabilities, setTokenRef])

  const logout = useCallback(async () => {
    revisionRef.current += 1
    patchState({ logoutError: null })
    try {
      await api.logoutAll()
      commitState({ ...emptyState, status: 'anonymous' })
      navigateExternal('/login?signed_out=1', true)
    } catch {
      const session = await resolveAccountAuth(api)
      if (session.status === 'anonymous') {
        commitState({ ...emptyState, status: 'anonymous' })
        navigateExternal('/login?signed_out=1', true)
        return
      }
      patchState({ logoutError: 'Unable to sign out. Try again.' })
    }
  }, [api, commitState, navigateExternal, patchState])

  const resolveSharedSignOut = useCallback(async (): Promise<AuthState | null> => {
    if (config.mockApi || !hasSharedSignOut()) return null
    try {
      await api.logoutAll()
      return { ...emptyState, status: 'anonymous' }
    } catch {
      return {
        ...stateRef.current,
        status: 'unavailable',
        accessToken: null,
        authError: 'Unable to check your HHC account. Try again.',
      }
    }
  }, [api, config.mockApi])

  const resolveState = useCallback(async (revision: number): Promise<AuthState> => {
    const session = await resolveAccountAuth(api)
    if (session.status === 'anonymous') return { ...emptyState, status: 'anonymous' }
    if (session.status === 'unavailable') {
      return { ...stateRef.current, status: 'unavailable', authError: 'Unable to check your HHC account. Try again.' }
    }
    const sharedSignOut = await resolveSharedSignOut()
    if (sharedSignOut) return sharedSignOut
    if (!isPermissionList(session.user.permissions)) return { ...emptyState, status: 'unavailable', authError: 'Unable to check account permissions. Try again.' }
    if (!canAccessAdmin(session.user.permissions)) return { ...emptyState, status: 'denied' }

    try {
      const token = await api.issueAccessToken()
      if (!token) return { ...emptyState, status: 'anonymous' }
      if (revision !== revisionRef.current) {
        setTokenRef(stateRef.current.accessToken)
        return stateRef.current
      }
      setTokenRef(token)
      const [nextProfile, capabilities] = await Promise.all([api.me(), discoverCapabilities()])
      if (revision !== revisionRef.current) {
        setTokenRef(stateRef.current.accessToken)
        return stateRef.current
      }
      return { ...emptyState, status: 'authenticated', accessToken: token, profile: nextProfile, capabilities }
    } catch (error) {
      if (error instanceof ApiError && (
        error.status === 401
        || error.status === 409
        || (error.status === 400 && error.code === 'ACC_AUTH_REFRESH_TOKEN_REQUIRED')
      )) {
        return { ...emptyState, status: 'anonymous' }
      }
      return { ...stateRef.current, status: 'unavailable', authError: 'Unable to check your HHC account. Try again.' }
    }
  }, [api, discoverCapabilities, resolveSharedSignOut, setTokenRef])

  const revalidateSession = useCallback(() => {
    if (revalidationRef.current) return revalidationRef.current
    const revision = revisionRef.current
    const resolveRevalidation = async (): Promise<AuthState> => {
      if (stateRef.current.status === 'loading' && bootstrapRef.current) {
        return bootstrapRef.current.promise
      }
      if (stateRef.current.status !== 'authenticated' || !tokenRef.current) {
        return resolveState(revision)
      }
      const sharedSignOut = await resolveSharedSignOut()
      if (sharedSignOut) return sharedSignOut
      try {
        const profile = await api.me()
        return { ...stateRef.current, profile, authError: null }
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) {
          return { ...stateRef.current, status: 'unavailable', authError: 'Unable to check your HHC account. Try again.' }
        }
      }

      try {
        const token = await refreshAccessToken()
        if (!token) return { ...emptyState, status: 'anonymous' }
        const profile = await api.me()
        return { ...emptyState, status: 'authenticated', accessToken: token, profile }
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 409)) {
          return { ...emptyState, status: 'anonymous' }
        }
        return { ...stateRef.current, status: 'unavailable', authError: 'Unable to check your HHC account. Try again.' }
      }
    }
    const request = resolveRevalidation()
      .then((next) => {
        if (revision !== revisionRef.current) return
        if (
          next.status === 'anonymous'
          && !config.mockApi
          && !hasSharedSignOut()
          && window.location.pathname !== '/oauth/callback'
          && !(window.location.pathname === '/login' && new URLSearchParams(window.location.search).get('signed_out') === '1')
        ) {
          return beginAuthorization(currentReturnTo(window.location), 'none')
        }
        commitState(next)
      })
      .finally(() => {
        revalidationRef.current = null
      })
    revalidationRef.current = request
    return request
  }, [api, beginAuthorization, commitState, config.mockApi, refreshAccessToken, resolveSharedSignOut, resolveState])

  useEffect(() => {
    let alive = true

    if (!bootstrapRef.current) {
      const revision = revisionRef.current
      bootstrapRef.current = {
        revision,
        promise: (async (): Promise<AuthState> => {
          if (window.location.pathname === '/oauth/callback') return { ...emptyState, status: 'anonymous' }
          if (
            window.location.pathname === '/login' &&
            new URLSearchParams(window.location.search).get('signed_out') === '1'
          ) {
            return { ...emptyState, status: 'anonymous' }
          }
          return resolveState(revision)
        })(),
      }
    }

    bootstrapRef.current.promise
      .then(async (result) => {
        if (!alive || bootstrapRef.current?.revision !== revisionRef.current) return
        if (result.status === 'anonymous' && !config.mockApi && !hasSharedSignOut() && shouldAuthorizeInitialRef.current) {
          await beginAuthorization(initialReturnToRef.current, 'none')
          return
        }
        if (alive && bootstrapRef.current?.revision === revisionRef.current) commitState(result)
      })

    return () => {
      alive = false
    }
  }, [beginAuthorization, commitState, config.mockApi, resolveState])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void revalidateSession(), 150)
    }
    const onFocus = () => {
      if (document.visibilityState === 'visible') schedule()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') schedule()
    }
    window.addEventListener('focus', onFocus)
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) schedule()
    }
    window.addEventListener('pageshow', onPageShow)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('pageshow', onPageShow)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [revalidateSession])

  const value = useMemo(() => ({
    api,
    cmsApi,
    getAccessToken,
    refreshAccessToken,
    profile: state.profile,
    capabilities: state.capabilities,
    status: state.status,
    authError: state.authError,
    logoutError: state.logoutError,
    isBootstrapping: state.status === 'loading',
    signIn,
    completeOAuthCallback,
    logout,
    refreshProfile,
    retrySession: revalidateSession,
    redirectToPublicSite,
  }), [api, cmsApi, completeOAuthCallback, getAccessToken, logout, redirectToPublicSite, refreshAccessToken, refreshProfile, revalidateSession, signIn, state])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}

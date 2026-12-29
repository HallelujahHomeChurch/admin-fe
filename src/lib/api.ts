import {
  AccountSessionError,
  createAccountDataRequestsClient,
  createAccountFamilyClient,
  createRegistrationOfficeClient,
  isPermissionList,
  createAccountSessionClient,
  createRefreshCoordinator,
  retrySupersededRefresh,
  type AccountSession,
  type EmailCorrectionVersionInput,
} from '@hallelujahhomechurch/account-client'
import { recordRequestId } from '../observability'

export type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

export type RecordingServicePermission = 'cms:recordings:read' | 'cms:recordings:write' | 'cms:recordings:publish'
export type ServicePrincipal = { id: string; name: string; active: boolean; client_id: string; oauth_client_id: string; permissions: RecordingServicePermission[]; created_by: string; created_at: string; updated_at: string }
export type ServiceCredential = { id: string; created_by: string; created_at: string; expires_at: string; revoked_at?: string; last_used_at?: string }
export type ServicePrincipalInput = { name: string; permissions: RecordingServicePermission[] }
export type ServicePrincipalPage = { principals: ServicePrincipal[]; page: number; per_page: number; has_more: boolean }
export type ServiceCredentialPage = { credentials: ServiceCredential[]; page: number; per_page: number; has_more: boolean }

const refreshCoordinator = createRefreshCoordinator()

export type Profile = {
  annualDesk?: boolean
  is_active?: boolean
  is_email_verified?: boolean
  id: string
  email: string
  nickname?: string
  first_name?: string
  last_name?: string
  avatar_url?: string
  roles?: string[]
  permissions?: string[]
}

export type TokenResponse = {
  access_token?: string
  token_type?: string
  expires_in?: number
  refresh_token?: string
  scope?: string
}

export type AdminUserSummary = {
  id: string
  email: string
  nickname?: string
  first_name?: string
  last_name?: string
  avatar_url?: string
  is_email_verified: boolean
  has_password: boolean
  is_active: boolean
  mfa_enabled: boolean
  roles: string[]
  linked_providers: string[]
  created_at?: string
  updated_at?: string
  deletionStatus?: 'processing' | 'retrying' | 'processing_failed'
  finalizeAfter?: string
  lastErrorCode?: string
}

export type ForceDeletionState = {
  status: 'processing' | 'retrying' | 'processing_failed'
  finalizeAfter: string
}

export type AdminUserDetail = AdminUserSummary & {
  deletion_eligible_at?: string
  direct_permissions: string[]
  effective_permissions?: string[]
  linked_identities: Array<{ provider: string; created_at?: string }>
  mfa: { enabled: boolean; methods: Array<{ type: string; created_at?: string }> }
}

export type AdminUserListResponse = {
  users: AdminUserSummary[]
  total: number
  page: number
  per_page: number
}

export type MembershipDirectoryUser = Pick<AdminUserSummary, 'id' | 'email' | 'nickname' | 'first_name' | 'last_name'>
export type MembershipDirectoryUserList = {
  users: MembershipDirectoryUser[]
  total: number
  page: number
  per_page: number
}

export type Role = {
  id: string
  name: string
  description?: string
  permissions?: Permission[]
}

export type Permission = {
  id: string
  code: string
  description?: string
}

export type AdminApiOptions = {
  baseUrl: string
  fetcher?: Fetcher
  getAccessToken?: () => string | null
  setAccessToken?: (token: string | null) => void
  refreshAfterUnauthorized?: (rejectedToken: string) => Promise<string | null>
}

type RequestOptions = {
  zip?: Blob
  method?: string
  body?: unknown
  auth?: boolean
  retry?: boolean
  csrfRetry?: boolean
  csrf?: boolean
  credentials?: RequestCredentials
  redirect?: RequestRedirect
  recoverWithoutReplay?: boolean
  form?: URLSearchParams
  signal?: AbortSignal
  cache?: RequestCache
}

export class ApiError extends Error {
  status: number
  code?: string
  data: unknown
  retryAfter?: string | null
  // The original mutation was rejected; recovery succeeded but no write was replayed.
  authRecovered = false

  constructor(status: number, message: string, code?: string, data?: unknown, retryAfter?: string | null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.data = data
    this.retryAfter = retryAfter
  }
}

export class AdminApi {
  private readonly baseUrl: string
  private readonly fetcher: Fetcher
  private readonly getAccessToken?: () => string | null
  private readonly setAccessToken?: (token: string | null) => void
  private readonly refreshAfterUnauthorized?: (rejectedToken: string) => Promise<string | null>
  private csrfToken: string | null = null
  overseas(body: unknown,signal: AbortSignal) {
    const photo = ['passportPhotoStatus','passportPhotoRead','passportCorrect','passportCreate','passportAddPhoto'].includes((body as {Action?: string})?.Action ?? '')
    return this.request<unknown>('/admin/registrations/overseas' + (photo ? '/passport-photo' : ''), {
      body, signal, method:'POST', cache:'no-store', redirect:'error', retry:false, csrfRetry:false,
    })
  }
  annualWorkbook(body: unknown,signal: AbortSignal) {
    return this.request<unknown>('/admin/registrations/annual-workbook', {
      body, signal, method:'POST', cache:'no-store', redirect:'error', retry:false, csrfRetry:false,
    })
  }
  readonly registrationOffice = createRegistrationOfficeClient((path, options) => this.request<unknown>(path, {
    ...options, retry: false, csrfRetry: false,
  }))
  readonly family = createAccountFamilyClient((path, options) => this.request<unknown>(path, {
    ...options, cache: 'no-store', retry: false, csrfRetry: false,
  }))
  private dataRequestsClient(signal?: AbortSignal) {
    return createAccountDataRequestsClient((path, options) => this.request<unknown>(path, {
      ...options, signal,
      // Writes reconcile their nonce/version in the controller; never replay a lost response.
      ...(options.method !== 'GET' ? { retry: false, csrfRetry: false, recoverWithoutReplay: options.auth !== false } : {}),
    }))
  }
  readonly dataRequests = {
    ...this.dataRequestsClient(),
    // Capture cancellation per approval without changing the SDK request body.
    approve: (id: string, input: EmailCorrectionVersionInput, signal?: AbortSignal) =>
      this.dataRequestsClient(signal).approve(id, input),
  }

  constructor(options: AdminApiOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '')
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
    this.getAccessToken = options.getAccessToken
    this.setAccessToken = options.setAccessToken
    this.refreshAfterUnauthorized = options.refreshAfterUnauthorized
  }

  exchangeCode(input: {
    code: string
    codeVerifier: string
    clientId: string
    redirectUri: string
  }) {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code: input.code,
      redirect_uri: input.redirectUri,
      client_id: input.clientId,
      code_verifier: input.codeVerifier,
    })
    return this.request<TokenResponse>('/oauth/token', { method: 'POST', auth: false, form })
  }

  getSession(): Promise<AccountSession> {
    return createAccountSessionClient({
      baseUrl: this.baseUrl,
      fetcher: this.fetcher as typeof fetch,
    }).getSession()
  }

  async issueAccessToken() {
    try {
      const result = await createAccountSessionClient({
        baseUrl: this.baseUrl,
        fetcher: this.fetcher as typeof fetch,
      }).issueAccessToken()
      return result.accessToken
    } catch (error) {
      if (error instanceof AccountSessionError) {
        throw new ApiError(error.status, error.message, error.code)
      }
      throw error
    }
  }

  refreshAccessToken() {
    return refreshCoordinator.run(this.baseUrl, () => retrySupersededRefresh(() => this.performRefresh()))
  }

  private async performRefresh() {
    try {
      const response = await this.request<TokenResponse>('/refresh', {
        method: 'POST',
        auth: false,
        retry: false,
        body: {},
      })
      const token = response.access_token ?? null
      return token
    } catch (error) {
      if (error instanceof ApiError && (
        error.status === 401
        || (error.status === 400 && error.code === 'ACC_AUTH_REFRESH_TOKEN_REQUIRED')
      )) {
        return null
      }
      throw error
    }
  }

  async me(signal?: AbortSignal) {
    const profile = await this.request<Profile>('/me', { signal })
    if (!isPermissionList(profile.permissions)) throw new Error('Invalid account permissions')
    return profile
  }

  logout() {
    return this.request<void>('/logout', { method: 'POST', body: {} })
  }

  logoutAll() {
    return createAccountSessionClient({
      baseUrl: this.baseUrl,
      fetcher: this.fetcher as typeof fetch,
    }).logoutAll()
  }

  listUsers(params: {
    page?: number
    perPage?: number
    search?: string
    role?: string
    provider?: string
    emailVerified?: boolean
    mfaEnabled?: boolean
    sort?: 'email' | 'name' | 'roles' | 'mfa' | 'status' | 'updated'
    direction?: 'asc' | 'desc'
    signal?: AbortSignal
  } = {}) {
    const query = new URLSearchParams()
    if (params.page) query.set('page', String(params.page))
    if (params.perPage) query.set('per_page', String(params.perPage))
    if (params.search) query.set('search', params.search)
    if (params.role) query.set('role', params.role)
    if (params.provider) query.set('provider', params.provider)
    if (params.emailVerified !== undefined) query.set('email_verified', String(params.emailVerified))
    if (params.mfaEnabled !== undefined) query.set('mfa_enabled', String(params.mfaEnabled))
    if (params.sort) query.set('sort', params.sort)
    if (params.direction) query.set('direction', params.direction)

    return this.request<AdminUserListResponse>(`/admin/users${query.size ? `?${query}` : ''}`, { signal: params.signal })
  }

  listMembershipDirectoryUsers(params: { page?: number; perPage?: number; search?: string; signal?: AbortSignal } = {}) {
    const query = new URLSearchParams()
    if (params.page) query.set('page', String(params.page))
    if (params.perPage) query.set('per_page', String(params.perPage))
    if (params.search) query.set('search', params.search)
    return this.request<MembershipDirectoryUserList>(`/admin/membership-directory/users${query.size ? `?${query}` : ''}`, { signal: params.signal })
  }

  getMembershipDirectoryUser(userID: string, signal?: AbortSignal) {
    return this.request<MembershipDirectoryUser>(`/admin/membership-directory/users/${encodeURIComponent(userID)}`, { signal })
  }

  getUser(userID: string, signal?: AbortSignal) {
    return this.request<AdminUserDetail>(`/admin/users/${encodeURIComponent(userID)}`, { signal })
  }

  setUserStatus(userID: string, isActive: boolean) {
    return this.request<{ is_active: boolean }>(`/admin/users/${encodeURIComponent(userID)}/status`, {
      method: 'PATCH',
      body: { is_active: isActive },
    })
  }

  deleteUser(userID: string, confirmationEmail: string) {
    return this.request<ForceDeletionState>(`/admin/users/${encodeURIComponent(userID)}`, {
      method: 'DELETE',
      body: { confirmation_email: confirmationEmail },
    })
  }

  assignRolesToUser(userID: string, roleIDs: string[]) {
    return this.request<{ message?: string }>(`/admin/users/${encodeURIComponent(userID)}/roles`, {
      method: 'POST',
      body: { role_ids: roleIDs },
    })
  }

  removeRolesFromUser(userID: string, roleIDs: string[]) {
    return this.request<void>(`/admin/users/${encodeURIComponent(userID)}/roles`, {
      method: 'DELETE',
      body: { role_ids: roleIDs },
    })
  }

  addDirectPermissionsToUser(userID: string, permissions: string[]) {
    return this.request<{ message?: string }>(`/admin/users/${encodeURIComponent(userID)}/permissions`, {
      method: 'POST',
      body: { permissions },
    })
  }

  removeDirectPermissionsFromUser(userID: string, permissions: string[]) {
    return this.request<void>(`/admin/users/${encodeURIComponent(userID)}/permissions`, {
      method: 'DELETE',
      body: { permissions },
    })
  }

  listRoles(signal?: AbortSignal) {
    return this.request<Role[]>('/admin/rbac/roles', { signal })
  }

  listServicePrincipals(page = 1, signal?: AbortSignal) {
    return this.request<ServicePrincipalPage>(`/admin/service-principals?page=${page}&per_page=20`, { signal })
  }

  getServicePrincipal(id: string, signal?: AbortSignal) {
    return this.request<ServicePrincipal>(`/admin/service-principals/${encodeURIComponent(id)}`, { signal })
  }

  createServicePrincipal(input: ServicePrincipalInput) {
    return this.request<ServicePrincipal>('/admin/service-principals', { method: 'POST', body: input, retry: false })
  }

  updateServicePrincipal(id: string, input: ServicePrincipalInput & { active: boolean }) {
    return this.request<void>(`/admin/service-principals/${encodeURIComponent(id)}`, { method: 'PUT', body: input })
  }

  listServiceCredentials(id: string, page = 1, signal?: AbortSignal) {
    return this.request<ServiceCredentialPage>(`/admin/service-principals/${encodeURIComponent(id)}/credentials?page=${page}&per_page=20`, { signal })
  }

  createServiceCredential(id: string) {
    return this.request<{ credential: ServiceCredential; client_secret: string }>(`/admin/service-principals/${encodeURIComponent(id)}/credentials`, { method: 'POST', body: {}, retry: false, csrfRetry: false })
  }

  revokeServiceCredential(id: string, credentialId: string) {
    return this.request<void>(`/admin/service-principals/${encodeURIComponent(id)}/credentials/${encodeURIComponent(credentialId)}`, { method: 'DELETE' })
  }

  createRole(input: { name: string; description?: string }) {
    return this.request<Role>('/admin/rbac/roles', { method: 'POST', body: input })
  }

  listPermissions() {
    return this.request<Permission[]>('/admin/rbac/permissions')
  }

  createPermission(input: { code: string; description?: string }) {
    return this.request<Permission>('/admin/rbac/permissions', { method: 'POST', body: input })
  }

  assignPermissionsToRole(roleID: string, permissionIDs: string[]) {
    return this.request<{ message?: string }>(`/admin/rbac/roles/${encodeURIComponent(roleID)}/permissions`, {
      method: 'POST',
      body: { permission_ids: permissionIDs },
    })
  }

  removePermissionsFromRole(roleID: string, permissionIDs: string[]) {
    return this.request<void>(`/admin/rbac/roles/${encodeURIComponent(roleID)}/permissions`, {
      method: 'DELETE',
      body: { permission_ids: permissionIDs },
    })
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const method = options.method ?? 'GET'
    const headers = new Headers()
    const requestToken = options.auth === false ? null : this.getAccessToken?.() ?? null

    if (options.auth !== false) {
      if (requestToken) headers.set('Authorization', `Bearer ${requestToken}`)
    }

    let body: BodyInit | undefined
    if (options.zip) {
      headers.set('Content-Type', 'application/zip')
      body = options.zip
    } else if (options.form) {
      headers.set('Content-Type', 'application/x-www-form-urlencoded')
      body = options.form
    } else if (options.body !== undefined) {
      headers.set('Content-Type', 'application/json')
      body = JSON.stringify(options.body)
    }

    if (options.csrf !== false && method !== 'GET' && !options.form) {
      headers.set('X-CSRF-Token', await this.getCSRFToken(options.signal))
    }

    // A timeout can fire while awaiting CSRF, even with a non-cancellable fetcher.
    options.signal?.throwIfAborted()
    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      method,
      headers,
      body,
      credentials: options.credentials ?? 'include',
      ...(options.redirect ? { redirect: options.redirect } : {}),
      ...(options.cache ? { cache: options.cache } : {}),
      signal: options.signal,
    })
    recordRequestId(response)

    if (response.status === 403 && options.csrf !== false && method !== 'GET' && !options.form) {
      const data = await response.clone().json().catch(() => undefined) as { error_code?: string } | undefined
      if (['ACC_AUTH_CSRF_INVALID', 'ACC_CSRF_TOKEN_INVALID', 'ACC_CSRF_TOKEN_MISSING'].includes(data?.error_code ?? '')) {
        this.csrfToken = null
        if (options.csrfRetry !== false) return this.request<T>(path, { ...options, csrfRetry: false })
      }
    }

    let authRecovered = false
    if (response.status === 401 && options.auth !== false && options.recoverWithoutReplay) {
      const token = requestToken && this.refreshAfterUnauthorized
        ? await this.refreshAfterUnauthorized(requestToken)
        : await this.refreshAccessToken()
      const currentToken = this.getAccessToken?.() ?? null
      if (token && (currentToken === requestToken || currentToken === token)) {
        this.setAccessToken?.(token)
        authRecovered = true
      }
    }

    if (response.status === 401 && options.auth !== false && options.retry !== false) {
      const token = requestToken && this.refreshAfterUnauthorized
        ? await this.refreshAfterUnauthorized(requestToken)
        : await this.refreshAccessToken()
      const currentToken = this.getAccessToken?.() ?? null
      if (token && (currentToken === requestToken || currentToken === token)) {
        this.setAccessToken?.(token)
        return this.request<T>(path, { ...options, retry: false })
      }
    }

    if (!response.ok) {
      const error = await this.toApiError(response)
      error.authRecovered = authRecovered
      throw error
    }

    if (response.status === 204) return undefined as T
    const text = await response.text()
    return text ? JSON.parse(text) as T : undefined as T
  }

  private async getCSRFToken(signal?: AbortSignal) {
    signal?.throwIfAborted()
    if (this.csrfToken) return this.csrfToken
    const response = await this.fetcher(`${this.baseUrl}/csrf-token`, {
      credentials: 'include',
      ...(signal ? { signal } : {}),
    })
    recordRequestId(response)
    if (!response.ok) throw await this.toApiError(response)
    const data = await response.json() as { csrf_token?: string }
    signal?.throwIfAborted()
    this.csrfToken = data.csrf_token ?? ''
    return this.csrfToken
  }

  private async toApiError(response: Response) {
    let data: unknown
    try {
      data = await response.json()
    } catch {
      data = undefined
    }

    const record = data && typeof data === 'object' ? data as Record<string, unknown> : {}
    return new ApiError(
      response.status,
      typeof record.message === 'string' ? record.message : response.statusText,
      typeof record.errorCode === 'string' ? record.errorCode : typeof record.error_code === 'string' ? record.error_code : undefined,
      data,
      response.headers.get('Retry-After'),
    )
  }
}

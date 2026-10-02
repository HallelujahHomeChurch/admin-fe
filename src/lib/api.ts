import {
  AccountSessionError,
  isPermissionList,
  createAccountSessionClient,
  createRefreshCoordinator,
  retrySupersededRefresh,
  type AccountSession,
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

export type AdminCapabilities = { dsr: { enabled: boolean } }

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

export type DSRRequestType = 'access_export' | 'correction' | 'restrict_processing' | 'erasure'
export type DSRRequestStatus = 'submitted' | 'in_review' | 'processing' | 'action_required' | 'completed' | 'rejected' | 'cancelled'
export type DSRExecutionStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'manual' | 'not_applicable'
export type DSROwner = 'account' | 'engagement' | 'notification' | 'asset' | 'website_manual' | 'operations' | 'website_watermark'
export type DSRAction = 'export' | 'correct' | 'restrict_processing' | 'erase' | 'withdraw_restriction'

export type DSRWithdrawalOwner = 'operations' | 'website_watermark'
export type DSRWithdrawalPreview = {version:number;owner:DSRWithdrawalOwner;can_submit:boolean;retry_original:boolean;state:{canWithdraw:boolean;activeRestrictions:number;fencePresent:boolean;stateToken:string;reasonCodes:string[]}}
export type DSRWithdrawalInput = {version:number;owner:DSRWithdrawalOwner;expected_state:string;evidence_ref:string;confirmed:boolean}

export type DSRExecution = {
  owner: DSROwner
  action: DSRAction
  status: DSRExecutionStatus
  attempt_count: number
  result_summary: { required_datasets?: string[]; covered_datasets?: string[]; coverage_state?: 'complete' | 'partial' | 'unavailable'; review_outcome?: 'no_records' | 'fulfilled' | 'retained' | 'out_of_scope' | 'unresolved'; record_count?: number; checksum?: string; reason_codes?: string[]; review_scope?: string; public_response?: string; supplement?: string }
  last_error_code?: string
  started_at?: string
  completed_at?: string
  updated_at?: string
}

export type DSRPublicSupplement = { description: string; current_value: string; requested_value: string }
export type DSRNotificationHistory = { id: string; event: string; case_version?: number; created_at: string; accepted_at?: string; delivery_state?: 'queued' | 'sending' | 'sent' | 'failed' | 'unknown'; last_checked_at?: string; check_failed: boolean; archived_at: string }
export type DSRNotificationHistoryPage = { notifications: DSRNotificationHistory[]; next_cursor?: string }

export type DSREvent = {
  case_version?: number
  public_message?: string
  public_supplement?: DSRPublicSupplement
  actor_type: 'administrator' | 'subject' | 'system'
  actor_id?: string
  assignee_from?: string
  assignee_to?: string
  action: string
  reason_code?: string
  created_at: string
}

export type DSRAttachment = {
 id: string; request_id: string; owner: string; uploader_id: string | null; reviewer_id?: string
 checksum: string; size_bytes: number; status: string; scan_status?: string; review_scope: string; created_at: string; expires_at: string
}

export type DSRAssignee = { id: string; name: string }

export type DSRReviewSourceObservation = { key: 'provider-profile'; state: 'checked' | 'unavailable'; case_version: number; observed_at?: string; profile_count?: number; additional_payload_count?: number; source_boundary: string }
export type DSRReviewRequirement = { key: string; execution_owner: 'account' | 'website_manual'; dataset_keys?: string[]; source_boundary?: string }
export type DSRChecklistItemInput = {
  key: string
  coverage_state: 'complete' | 'partial' | 'unavailable'
  outcome: 'no_records' | 'fulfilled' | 'retained' | 'out_of_scope' | 'unresolved'
  evidence_ref: string
  reason?: string
  public_response?: string
  observed_at?: string
}
export type DSRReviewItem = DSRChecklistItemInput & { execution_owner: 'account' | 'website_manual'; dataset_keys?: string[]; recorded_at: string; reviewed_by: string; recorded_version: number }

export type DSRWithdrawalEvidence = { command_id: string; actor_id: string; recorded_at: string; evidence_ref: string }
export type DSRDeadlinePreview = {
  request_id: string
  version: number
  received_at: string
  policy_version: string
  policy_hash: string
  original_due_at: string
  maximum_due_at: string
}
export type DSRDeadlineConfirmation = {
  preview: DSRDeadlinePreview
  received_source: NonNullable<DSRRequest['received_source']>
  receipt_evidence_ref: string
  confirmed: true
}
export type DSRDeadlineExtensionInput = {
  version: number
  new_due_at: string
  public_reason: string
  external_notice_ref?: string
  confirmed: true
}
export type DSRDeadlineRecord = {
  policy_hash: string
  original_due_at: string
  maximum_due_at: string
  confirmed_at: string
  confirmed_by?: string
  receipt_evidence_ref?: string
  extension?: {
    from_due_at: string
    new_due_at: string
    public_reason?: string
    recorded_at: string
    recorded_by: string
    notice_id?: string
    external_notice_ref?: string
  }
}
export type DSRDeadlineSummary = {
  policy_enabled: boolean
  observed_at: string
  needs_review: number
  due_soon: number
  due_tomorrow: number
  overdue: number
}
export type DSRRequest = {
  deadline_policy_enabled?: boolean
  deadline?: DSRDeadlineRecord
  withdrawal_evidence?: { owner: DSRWithdrawalOwner; current: DSRWithdrawalEvidence; previous: DSRWithdrawalEvidence[] }[]
  follow_up_required?: boolean
  review_source_observations?: DSRReviewSourceObservation[]
  review_requirements?: DSRReviewRequirement[]
  review_items?: DSRReviewItem[]
  reviewers?: DSRAssignee[]
  received_at?: string
  received_source?: 'unknown' | 'portal' | 'email' | 'offline'
  decision_at?: string
  decision_due_at?: string
  deadline_state?: 'needs_review' | 'confirmed'
  policy_version?: string
  scope_targets?: string[]
  plan_version?: number
  assignee?: DSRAssignee | null
  notifications?: { can_resend?: boolean; event: string; state: 'queued' | 'pending' | 'retrying' | 'expired' | 'superseded'; retry_at?: string; delivery_state?: 'queued' | 'sending' | 'sent' | 'failed' | 'unknown'; last_checked_at?: string; check_failed?: boolean }[]
  requester?: { id: string; name: string; email: string } | null
  assigned_to?: string
  internal_note?: string
  description?: string
  current_value?: string
  requested_value?: string
  information_requested?: string

  id: string
  request_type: DSRRequestType
  status: DSRRequestStatus
  identity_verified_at?: string
  account_correction_profile?: { first_name: string; last_name: string; nickname?: string | null; nickname_write_enabled?: boolean; updated_at: string }
  external_intake?: { requester_kind: 'self' | 'proxy'; requester_label: string; evidence_ref: string; identity_state: 'pending' | 'verified'; authority_state: 'not_required' | 'pending' | 'verified'; created_by: string; fulfilment?: Omit<DSRExternalFulfilmentInput, 'version'> & { recorded_by: string; recorded_at: string }; verification?: { identity_evidence_ref: string; subject_evidence_ref: string; authority_evidence_ref?: string; verified_by: string; verified_at: string } }
  approved_at?: string
  decision_public_response?: string
  rejected_reason_code?: string
  export_expires_at?: string
  submitted_at: string
  started_at?: string
  completed_at?: string
  version: number
  executions?: DSRExecution[]
  events?: DSREvent[]
}

export type DSRExternalFulfilmentInput = { version: number; coverage_state: 'complete'; outcome: 'no_records' | 'fulfilled' | 'retained' | 'out_of_scope'; review_scope: string; action_evidence_ref: string; reason_ref?: string; public_response: string; delivery_evidence_ref: string; safe_delivery_confirmed: true }

export type DSRExternalVerificationInput = { version: number; identity_evidence_ref: string; subject_evidence_ref: string; authority_evidence_ref?: string }

export type DSRExternalIntakeInput = { creation_key: string; request_type: DSRRequestType; source: 'email' | 'offline'; received_at: string; requester_kind: 'self' | 'proxy'; requester_label: string; evidence_ref: string; description?: string; current_value?: string; requested_value?: string }

export type DSRAccountProfileCorrectionInput = { version: number; expected_updated_at: string; purpose_confirmed: true } & ({ expected_first_name: string; expected_last_name: string; first_name: string; last_name: string } | { expected_nickname: string; nickname: string })

export type DSRAdminRequestList = {
  requests: DSRRequest[]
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
  form?: URLSearchParams
  signal?: AbortSignal
}

export class ApiError extends Error {
  status: number
  code?: string
  data: unknown

  constructor(status: number, message: string, code?: string, data?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.data = data
  }
}

export class AdminApi {
  private readonly baseUrl: string
  private readonly fetcher: Fetcher
  private readonly getAccessToken?: () => string | null
  private readonly setAccessToken?: (token: string | null) => void
  private readonly refreshAfterUnauthorized?: (rejectedToken: string) => Promise<string | null>
  private csrfToken: string | null = null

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

  async me() {
    const profile = await this.request<Profile>('/me')
    if (!isPermissionList(profile.permissions)) throw new Error('Invalid account permissions')
    return profile
  }

  async getCapabilities(): Promise<AdminCapabilities> {
    const response = await this.request<{ dsr?: { enabled?: boolean } }>('/oauth-providers', { auth: false })
    return { dsr: { enabled: response.dsr?.enabled === true } }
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

  listDSRRequests(params: {
    workState?: 'active' | 'all' | 'manual' | 'information' | 'notification' | 'follow_up' | 'withdrawal' | 'due' | 'overdue' | 'deadline_review'
    assignee?: 'me' | 'unassigned'
    search?: string
    requestType?: DSRRequestType
    status?: DSRRequestStatus
    page?: number
    perPage?: number
    sort?: 'type' | 'status' | 'submitted' | 'due'
    direction?: 'asc' | 'desc'
    signal?: AbortSignal
  } = {}) {
    const query = new URLSearchParams()
    if (params.workState) query.set('work_state', params.workState)
    if (params.assignee) query.set('assignee', params.assignee)
    if (params.search) query.set('search', params.search)
    if (params.requestType) query.set('request_type', params.requestType)
    if (params.status) query.set('status', params.status)
    if (params.page) query.set('page', String(params.page))
    if (params.perPage) query.set('per_page', String(params.perPage))
    if (params.sort) query.set('sort', params.sort)
    if (params.direction) query.set('direction', params.direction)
    return this.request<DSRAdminRequestList>(`/admin/dsr/requests${query.size ? `?${query}` : ''}`, { signal: params.signal })
  }

  getDSRDeadlineSummary(signal?: AbortSignal) {
    return this.request<DSRDeadlineSummary>('/admin/dsr/deadline-summary', { signal })
  }

  previewDSRDeadline(id: string, version: number, received_at?: string) {
    return this.request<DSRDeadlinePreview>(`/admin/dsr/requests/${encodeURIComponent(id)}/deadline/preview`, {
      method: 'POST', body: { version, received_at },
    })
  }

  confirmDSRDeadline(id: string, input: DSRDeadlineConfirmation) {
    return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(id)}/deadline/confirm`, {
      method: 'POST', body: input,
    })
  }

  extendDSRDeadline(id: string, input: DSRDeadlineExtensionInput) {
    return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(id)}/deadline/extend`, {
      method: 'POST', body: input,
    })
  }

  async listDSRAssignees(signal?: AbortSignal) {
    const result = await this.request<{ assignees: DSRAssignee[] }>('/admin/dsr/assignees', { signal })
    return result.assignees
  }

  fulfilExternalDSRRequest(requestID: string, input: DSRExternalFulfilmentInput) {
 return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/external-fulfilment`, { method: 'POST', body: input })
 }
  previewDSRRestrictionWithdrawal(requestID:string,owner:DSRWithdrawalOwner,version:number){return this.request<DSRWithdrawalPreview>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/restriction-withdrawal/preview`,{method:'POST',body:{owner,version}})}
  queueDSRRestrictionWithdrawal(requestID:string,input:DSRWithdrawalInput){return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/restriction-withdrawal`,{method:'POST',body:input})}
  correctDSRAccountProfile(requestID: string, input: DSRAccountProfileCorrectionInput) {
    return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/account-profile-correction`, { method: 'POST', body: input })
  }

  createExternalDSRRequest(input: DSRExternalIntakeInput) {
    return this.request<DSRRequest>('/admin/dsr/requests', { method: 'POST', body: input })
  }

  verifyExternalDSRRequest(requestID: string, input: DSRExternalVerificationInput) {
 return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/external-verification`, { method: 'POST', body: input })
 }

  assignDSRRequest(requestID: string, version: number, assignedTo: string | null) {
    return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/assign`, { method: 'POST', body: { version, assigned_to: assignedTo } })
  }

  getDSRRequest(requestID: string, signal?: AbortSignal) {
    return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(requestID)}`, { signal })
  }

  resendDSRNotification(requestID: string, event: string, version: number) {
    return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/notifications/resend`, { method: 'POST', body: { event, version } })
  }

  listDSRNotificationHistory(requestID: string, cursor?: string) {
    const query = new URLSearchParams()
    if (cursor) query.set('cursor', cursor)
    return this.request<DSRNotificationHistoryPage>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/notifications/history${query.size ? `?${query}` : ''}`)
  }

  listDSRAttachments(requestID: string, signal?: AbortSignal) {
    return this.request<DSRAttachment[]>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/attachments`, { signal })
  }

  uploadDSRAttachment(requestID: string, version: number, zip: Blob) {
    return this.request<DSRAttachment>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/attachments?version=${version}`, { method: 'POST', zip })
  }

  approveDSRAttachment(requestID: string, attachmentID: string, version: number, reviewScope: string) {
    return this.request<DSRAttachment>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/attachments/${encodeURIComponent(attachmentID)}/approve`, { method: 'POST', body: { version, review_scope: reviewScope } })
  }

  discardDSRAttachment(requestID: string, attachmentID: string, version: number) {
    return this.request<{ discarded: boolean }>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/attachments/${encodeURIComponent(attachmentID)}/discard`, { method: 'POST', body: { version } })
  }

  saveDSRChecklist(requestID: string, owner: 'account' | 'website_manual', version: number, items: DSRChecklistItemInput[]) {
    return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/checklist`, { method: 'POST', body: { owner, version, items } })
  }

  reviewDSRRequest(requestID: string, input: { version: number; internal_note: string; information_requested: string; claim: boolean; acknowledge_follow_up?: boolean }) {
    return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/review`, { method: 'POST', body: input })
  }

  approveDSRRequest(requestID: string, version: number) {
    return this.dsrMutation(requestID, 'approve', { version })
  }

  rejectDSRRequest(requestID: string, version: number, reasonCode: string, publicResponse: string) {
    return this.dsrMutation(requestID, 'reject', { version, reason_code: reasonCode, public_response: publicResponse })
  }

  retryDSRExecution(requestID: string, owner: DSROwner, version: number) {
    return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/executions/${encodeURIComponent(owner)}/retry`, {
      method: 'POST', body: { version },
    })
  }

  resolveDSRExecution(requestID: string, owner: DSROwner, input: {
    version: number
    action: DSRAction
    expectedAttempt: number
    status: Extract<DSRExecutionStatus, 'succeeded' | 'failed' | 'not_applicable'>
    reasonCodes: string[]
    reviewScope?: string
    publicResponse?: string
    supplement?: string
    errorCode?: string
  }) {
    return this.request<{ resolved: boolean; request_completed: boolean }>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/executions/${encodeURIComponent(owner)}/resolve`, {
      method: 'POST',
      body: {
        version: input.version,
        action: input.action,
        expected_attempt: input.expectedAttempt,
        status: input.status,
        reason_codes: input.reasonCodes,
        review_scope: input.reviewScope,
        public_response: input.publicResponse,
        supplement: input.supplement,
        ...(input.errorCode ? { error_code: input.errorCode } : {}),
      },
    })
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

  private dsrMutation(requestID: string, action: 'approve' | 'reject', body: { version: number; reason_code?: string; public_response?: string }) {
    return this.request<DSRRequest>(`/admin/dsr/requests/${encodeURIComponent(requestID)}/${action}`, { method: 'POST', body })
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

    if (method !== 'GET' && !options.form) {
      headers.set('X-CSRF-Token', await this.getCSRFToken())
    }

    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      method,
      headers,
      body,
      credentials: 'include',
      signal: options.signal,
    })
    recordRequestId(response)

    if (response.status === 403 && method !== 'GET' && !options.form) {
      const data = await response.clone().json().catch(() => undefined) as { error_code?: string } | undefined
      if (['ACC_AUTH_CSRF_INVALID', 'ACC_CSRF_TOKEN_INVALID', 'ACC_CSRF_TOKEN_MISSING'].includes(data?.error_code ?? '')) {
        this.csrfToken = null
        if (options.csrfRetry !== false) return this.request<T>(path, { ...options, csrfRetry: false })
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
      throw await this.toApiError(response)
    }

    if (response.status === 204) return undefined as T
    const text = await response.text()
    return text ? JSON.parse(text) as T : undefined as T
  }

  private async getCSRFToken() {
    if (this.csrfToken) return this.csrfToken
    const response = await this.fetcher(`${this.baseUrl}/csrf-token`, {
      credentials: 'include',
    })
    recordRequestId(response)
    if (!response.ok) throw await this.toApiError(response)
    const data = await response.json() as { csrf_token?: string }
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
      typeof record.error_code === 'string' ? record.error_code : undefined,
      data,
    )
  }
}

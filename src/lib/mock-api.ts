import type { AccountSession } from '@hallelujahhomechurch/account-client'
import type { ServicePrincipal, ServicePrincipalInput, ServiceCredential } from './api'
import {
  ApiError,
  type AdminUserDetail,
  type AdminUserListResponse,
  type AdminUserSummary,
  type AdminCapabilities,
  type MembershipDirectoryUserList,
  type DSRAction,
  type DSRDeadlineSummary,
  type DSRDeadlinePreview,
 type DSRWithdrawalPreview,
 type DSRWithdrawalInput,
 type DSRWithdrawalOwner,
  type DSRChecklistItemInput,
  type DSRReviewRequirement,
  type DSRAttachment,
  type DSRAdminRequestList,
  type DSRRequest,
  type DSROwner,
  type Permission,
  type Profile,
  type Role,
  type TokenResponse,
} from './api'

const now = new Date().toISOString()

const permissions: Permission[] = [
  { id: 'perm-wildcard', code: '*', description: 'Full platform access' },
  { id: 'perm-users-manage', code: 'users:manage', description: 'Manage account users' },
  { id: 'perm-rbac-manage', code: 'rbac:manage', description: 'Manage roles and permissions' },
  { id: 'perm-oauth-manage', code: 'oauth:manage', description: 'Manage OAuth clients' },
  { id: 'perm-pages-read', code: 'cms:pages:read', description: 'View page settings' },
  { id: 'perm-pages-write', code: 'cms:pages:write', description: 'Edit page settings' },
]

const roles: Role[] = [
  {
    id: 'role-admin',
    name: 'admin',
    description: 'Full administrator',
    permissions: [permissions[0]],
  },
  {
    id: 'role-editor',
    name: 'page_settings_editor',
    description: 'Edit page settings',
    permissions: [permissions[4], permissions[5]],
  },
  {
    id: 'role-user',
    name: 'user',
    description: 'Default account user',
    permissions: [],
  },
]

const users: AdminUserDetail[] = [
  {
    id: '018f0c1f-18d0-7e81-9f6f-69c456db7001',
    email: 'admin@alive.org.tw',
    first_name: 'HHC',
    last_name: 'Admin',
    is_email_verified: true,
    has_password: true,
    is_active: true,
    mfa_enabled: true,
    roles: ['admin'],
    direct_permissions: [],
    effective_permissions: ['*'],
    linked_providers: ['google', 'microsoft'],
    linked_identities: [
      { provider: 'google', created_at: now },
      { provider: 'line', created_at: now },
      { provider: 'microsoft', created_at: now },
    ],
    mfa: { enabled: true, methods: [{ type: 'totp', created_at: now }] },
    created_at: now,
    updated_at: now,
  },
  {
    id: '018f0c1f-18d0-7e81-9f6f-69c456db7002',
    email: 'editor@alive.org.tw',
    first_name: 'Content',
    last_name: 'Editor',
    is_email_verified: true,
    has_password: false,
    is_active: true,
    mfa_enabled: false,
    roles: ['page_settings_editor'],
    direct_permissions: ['oauth:manage'],
    effective_permissions: ['oauth:manage', 'rbac:manage', 'users:manage'],
    linked_providers: ['google'],
    linked_identities: [{ provider: 'google', created_at: now }],
    mfa: { enabled: false, methods: [] },
    created_at: now,
    updated_at: now,
  },
  {
    id: '018f0c1f-18d0-7e81-9f6f-69c456db7003',
    email: 'member@alive.org.tw',
    first_name: 'Church',
    last_name: 'Member',
    is_email_verified: false,
    has_password: true,
    is_active: true,
    mfa_enabled: false,
    roles: ['user'],
    direct_permissions: [],
    effective_permissions: [],
    linked_providers: [],
    linked_identities: [],
    mfa: { enabled: false, methods: [] },
    created_at: now,
    updated_at: now,
  },
]

function createDSRRequests(): DSRRequest[] {
  const base = () => ({ identity_verified_at: now, submitted_at: now, version: 1, events: [{ actor_type: 'subject' as const, action: 'submitted', created_at: now }] })
  return [
    { ...base(), id: '019c0000-0000-7000-8000-000000000001', request_type: 'correction', status: 'in_review', executions: [{ owner: 'website_manual', action: 'correct', status: 'manual', attempt_count: 0, result_summary: { reason_codes: ['DSR_WEBSITE_MANUAL_REVIEW_REQUIRED'] }, updated_at: now }] },
    { ...base(), id: '019c0000-0000-7000-8000-000000000002', request_type: 'erasure', status: 'submitted', executions: [{ owner: 'account', action: 'erase', status: 'pending', attempt_count: 0, result_summary: {}, updated_at: now }] },
    { ...base(), id: '019c0000-0000-7000-8000-000000000003', request_type: 'access_export', status: 'action_required', executions: [{ owner: 'engagement', action: 'export', status: 'failed', attempt_count: 2, result_summary: {}, last_error_code: 'DSR_OWNER_ACTION_REQUIRED', updated_at: now }] },
    { ...base(), id: '019c0000-0000-7000-8000-000000000004', request_type: 'correction', status: 'processing', executions: [{ owner: 'account', action: 'correct', status: 'succeeded', attempt_count: 1, result_summary: {}, updated_at: now }, { owner: 'website_manual', action: 'correct', status: 'manual', attempt_count: 0, result_summary: { reason_codes: ['DSR_WEBSITE_MANUAL_REVIEW_REQUIRED'] }, updated_at: now }] },
    { ...base(), id: '019c0000-0000-7000-8000-000000000005', request_type: 'access_export', status: 'processing', requester: { id: 'example-member', name: 'Example Member', email: 'member@example.test' }, description: 'Website records linked to this account', executions: [{ owner: 'website_manual', action: 'export', status: 'manual', attempt_count: 0, result_summary: { reason_codes: ['DSR_WEBSITE_MANUAL_REVIEW_REQUIRED'] }, updated_at: now }] },
  ]
}

export class MockAdminApi {
  private servicePrincipals: ServicePrincipal[] = []
  private serviceCredentials = new Map<string, ServiceCredential[]>()

  async listServicePrincipals(page = 1, _signal?: AbortSignal) {
    return { principals: this.servicePrincipals.slice((page - 1) * 20, page * 20), page, per_page: 20, has_more: this.servicePrincipals.length > page * 20 }
  }
  async getServicePrincipal(id: string, _signal?: AbortSignal) {
    const value = this.servicePrincipals.find(item => item.id === id)
    if (!value) throw new ApiError(404, 'Not found')
    return value
  }
  async createServicePrincipal(input: ServicePrincipalInput) {
    const id = crypto.randomUUID()
    const value: ServicePrincipal = { ...input, id, client_id: `sp_${id.replaceAll('-', '')}`, oauth_client_id: crypto.randomUUID(), active: true, created_by: 'mock-admin', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
    this.servicePrincipals.push(value)
    return value
  }
  async updateServicePrincipal(id: string, input: ServicePrincipalInput & { active: boolean }) {
    const value = await this.getServicePrincipal(id)
    Object.assign(value, input, { updated_at: new Date().toISOString() })
  }
  async listServiceCredentials(id: string, page = 1, _signal?: AbortSignal) {
    const values = this.serviceCredentials.get(id) ?? []
    return { credentials: values.slice((page - 1) * 20, page * 20), page, per_page: 20, has_more: values.length > page * 20 }
  }
  async createServiceCredential(id: string) {
    const values = this.serviceCredentials.get(id) ?? []
    if (values.filter(item => !item.revoked_at && Date.parse(item.expires_at) > Date.now()).length >= 2) throw new ApiError(409, 'At most two active credentials')
    const credential: ServiceCredential = { id: crypto.randomUUID(), created_by: 'mock-admin', created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 90 * 86400000).toISOString() }
    this.serviceCredentials.set(id, [credential, ...values])
    return { credential, client_secret: 'mock-only-not-a-real-credential' }
  }
  async revokeServiceCredential(id: string, credentialId: string) {
    const value = this.serviceCredentials.get(id)?.find(item => item.id === credentialId)
    if (value) value.revoked_at = new Date().toISOString()
  }
  private readonly dsrRequests = createDSRRequests()
  private readonly dsrAttachments: DSRAttachment[] = []

  async getSession(): Promise<AccountSession> {
    return {
      authenticated: true,
      user: {
        id: users[0].id,
        email: users[0].email,
        display_name: `${users[0].first_name} ${users[0].last_name}`,
        avatar_url: users[0].avatar_url ?? null,
      },
      permissions: ['*'],
      permission_availability: { status: 'available' },
    }
  }

  async exchangeCode(): Promise<TokenResponse> {
    return { access_token: 'mock-admin-access-token', token_type: 'Bearer', expires_in: 3600 }
  }

  async refreshAccessToken() {
    return 'mock-admin-access-token'
  }

  async issueAccessToken() {
    return 'mock-admin-access-token'
  }

  async me(): Promise<Profile> {
    return {
      id: users[0].id,
      email: users[0].email,
      first_name: users[0].first_name,
      last_name: users[0].last_name,
      roles: ['admin'],
      permissions: ['*'],
    }
  }

  async getCapabilities(): Promise<AdminCapabilities> {
    return { dsr: { enabled: true } }
  }

  async logout() {
    return undefined
  }

  async logoutAll() {
    return undefined
  }

  async listUsers(params: { page?: number; perPage?: number; search?: string; role?: string; signal?: AbortSignal } = {}): Promise<AdminUserListResponse> {
    let filtered = [...users]
    if (params.search) {
      const q = params.search.toLowerCase()
      filtered = filtered.filter((user) => {
        const values = [user.email, user.first_name, user.last_name].filter((value): value is string => Boolean(value))
        return values.some((value) => value.toLowerCase().includes(q))
      })
    }
    if (params.role) {
      filtered = filtered.filter((user) => user.roles.includes(params.role ?? ''))
    }

    const page = params.page ?? 1
    const perPage = params.perPage ?? 20
    const start = (page - 1) * perPage
    return {
      users: filtered.slice(start, start + perPage).map(summaryFromDetail),
      total: filtered.length,
      page,
      per_page: perPage,
    }
  }

  async listMembershipDirectoryUsers(params: { page?: number; perPage?: number; search?: string; signal?: AbortSignal } = {}): Promise<MembershipDirectoryUserList> {
    const result = await this.listUsers(params)
    return { ...result, users: result.users.map(({ id, email, first_name, last_name }) => ({ id, email, first_name, last_name })) }
  }

  async getMembershipDirectoryUser(userID: string, signal?: AbortSignal) {
    const { id, email, first_name, last_name } = await this.getUser(userID, signal)
    return { id, email, first_name, last_name }
  }

  async getUser(userID: string, _signal?: AbortSignal) {
    const user = users.find((item) => item.id === userID)
    if (!user) throw new Error('User not found')
    return structuredClone(user)
  }

  async setUserStatus(userID: string, isActive: boolean) {
    const user = mustFindUser(userID)
    user.is_active = isActive
    return { is_active: isActive }
  }

  async deleteUser(userID: string, confirmationEmail: string) {
    const index = users.findIndex((item) => item.id === userID && item.email === confirmationEmail)
    if (index < 0) throw new Error('User not found')
    users.splice(index, 1)
  }

  async listDSRRequests(params: { workState?: 'active' | 'all' | 'manual' | 'information' | 'notification' | 'follow_up' | 'withdrawal' | 'due' | 'overdue' | 'deadline_review'; assignee?: 'me' | 'unassigned'; search?: string; requestType?: DSRRequest['request_type']; status?: DSRRequest['status']; page?: number; perPage?: number; signal?: AbortSignal } = {}): Promise<DSRAdminRequestList> {
    const page = params.page ?? 1
    const perPage = params.perPage ?? 20
    const filtered = this.dsrRequests.filter(request => {
      const active = !['completed', 'rejected', 'cancelled'].includes(request.status)
      return (!params.requestType || request.request_type === params.requestType) && (!params.status || request.status === params.status)
        && (!params.assignee || (params.assignee === 'me' ? request.assigned_to === users[0].id : !request.assigned_to))
        && (!params.search || [request.id, request.requester?.name, request.requester?.email].some(value => value?.toLowerCase().includes(params.search!.toLowerCase())))
        && (!params.workState || params.workState === 'all' || (params.workState === 'due' || params.workState === 'overdue' ? false : params.workState === 'deadline_review' ? active && !request.decision_at && request.deadline_state !== 'confirmed' : params.workState === 'withdrawal' ? request.executions?.some(e=>e.action==='withdraw_restriction'&&['pending','running','failed'].includes(e.status)) : params.workState === 'follow_up' ? Boolean(request.follow_up_required) && active : params.workState === 'notification' ? request.notifications?.some(n => n.can_resend) : params.workState === 'active' ? active || request.executions?.some(e=>e.action==='withdraw_restriction'&&['pending','running','failed'].includes(e.status)) : params.workState === 'information' ? Boolean(request.information_requested) && active : request.status === 'processing' && !request.information_requested && request.executions?.some(execution => execution.status === 'manual')))
    })
    const start = (page - 1) * perPage
    return { requests: structuredClone(filtered.slice(start, start + perPage)), page, per_page: perPage }
  }

  async getDSRDeadlineSummary():Promise<DSRDeadlineSummary>{return {policy_enabled:false,observed_at:new Date().toISOString(),needs_review:this.dsrRequests.filter(r=>!r.decision_at&&!['completed','rejected','cancelled'].includes(r.status)&&r.deadline_state!=='confirmed').length,due_soon:0,due_tomorrow:0,overdue:0}}
  async previewDSRDeadline():Promise<DSRDeadlinePreview>{throw new ApiError(409,'Policy not configured','ACC_DSR_DEADLINE_POLICY_REQUIRED')}
  async confirmDSRDeadline():Promise<DSRRequest>{throw dsrConflict()}
  async extendDSRDeadline():Promise<DSRRequest>{throw dsrConflict()}
  async listDSRAssignees() { return [{ id: users[0].id, name: `${users[0].first_name} ${users[0].last_name}` }] }

  async fulfilExternalDSRRequest(): Promise<DSRRequest> { throw dsrConflict() }
  async previewDSRRestrictionWithdrawal(requestID:string,owner:DSRWithdrawalOwner,version:number):Promise<DSRWithdrawalPreview>{
 const r=this.dsrRequests.find(r=>r.id===requestID);if(!r||r.version!==version||r.status!=='completed'||r.plan_version!==1||r.request_type!=='restrict_processing')throw dsrConflict()
 return {version,owner,can_submit:false,retry_original:false,state:{canWithdraw:false,activeRestrictions:0,fencePresent:true,stateToken:'a'.repeat(64),reasonCodes:['restriction_origin_unverified']}}
 }
 async queueDSRRestrictionWithdrawal(_requestID:string,_input:DSRWithdrawalInput):Promise<DSRRequest>{throw dsrConflict()}
  async correctDSRAccountProfile(): Promise<DSRRequest> { throw dsrConflict() }

  async createExternalDSRRequest(): Promise<DSRRequest> { throw dsrConflict() }

  async verifyExternalDSRRequest(): Promise<DSRRequest> { throw dsrConflict() }

  async assignDSRRequest(requestID: string, version: number, assignedTo: string | null) {
    const request = this.findDSRRequest(requestID)
    if (request.version !== version || ['completed', 'rejected', 'cancelled'].includes(request.status)) throw dsrConflict()
    if (assignedTo && assignedTo !== users[0].id) throw dsrInvalid()
    const from = request.assigned_to
    if (assignedTo && assignedTo !== from) request.follow_up_required = true
    request.assigned_to = assignedTo ?? undefined
    request.assignee = assignedTo ? { id: assignedTo, name: `${users[0].first_name} ${users[0].last_name}` } : null
    request.version++
    request.events?.push({ actor_type: 'administrator', actor_id: users[0].id, action: 'case_assigned', assignee_from: from, assignee_to: assignedTo ?? undefined, created_at: new Date().toISOString() })
    return structuredClone(request)
  }

  async getDSRRequest(requestID: string) {
    const request = structuredClone(this.findDSRRequest(requestID))
    request.review_requirements = (request.executions ?? []).flatMap<DSRReviewRequirement>(execution => {
      if (execution.owner === 'account' && execution.action === 'correct') return [{ key: 'account-correction', execution_owner: 'account' as const }]
      if (execution.owner !== 'website_manual') return []
      const keys = execution.action === 'export' ? ['website-content', 'provider-profile', 'session-history', 'case-audit-history', 'avatar-bytes'] : ['website-content']
      return keys.map(key => ({ key, execution_owner: 'website_manual' as const }))
    })
    return request
  }

  async saveDSRChecklist(requestID: string, owner: 'account' | 'website_manual', version: number, items: DSRChecklistItemInput[]) {
    const request = this.findDSRRequest(requestID)
    if (request.version !== version || request.status !== 'processing' || !request.executions?.some(e => e.owner === owner && e.status === 'manual')) throw dsrConflict()
    const allowed = (await this.getDSRRequest(requestID)).review_requirements?.filter(r => r.execution_owner === owner) ?? []
    const keys = new Set<string>()
    if (items.length > 32) throw dsrInvalid()
    for (const item of items) {
      if (!allowed.some(r => r.key === item.key) || keys.has(item.key) || !item.evidence_ref.trim() || !['complete','partial','unavailable'].includes(item.coverage_state) || !['no_records','fulfilled','retained','out_of_scope','unresolved'].includes(item.outcome)
        || (['no_records','fulfilled'].includes(item.outcome) && item.coverage_state !== 'complete') || (['retained','out_of_scope'].includes(item.outcome) && (!item.reason?.trim() || !item.public_response?.trim()))) throw dsrInvalid()
      keys.add(item.key)
    }
    const now = new Date().toISOString()
    request.review_items = [...(request.review_items ?? []).filter(i => i.execution_owner !== owner), ...items.map(item => ({ ...item, execution_owner: owner, observed_at: item.observed_at ?? now, reviewed_by: users[0].id, recorded_at: now, recorded_version: version }))]
    request.reviewers = [{ id: users[0].id, name: `${users[0].first_name} ${users[0].last_name}` }]
    request.version++
    request.events?.push({ actor_type: 'administrator', actor_id: users[0].id, action: 'review_checklist_updated', created_at: now })
    return this.getDSRRequest(requestID)
  }

  async resendDSRNotification(requestID: string, event: string, version: number) {
    const request = this.findDSRRequest(requestID)
    if (request.version !== version) throw dsrConflict()
    const notice = request.notifications?.find(n => n.event === event && n.can_resend)
    if (!notice) throw dsrConflict()
    notice.can_resend = false
    notice.state = 'pending'
    notice.delivery_state = undefined
    request.version++
    return this.getDSRRequest(requestID)
  }

  async listDSRNotificationHistory(requestID: string) {
    this.findDSRRequest(requestID)
    return { notifications: [] }
  }

  async listDSRAttachments(requestID: string) {
    this.findDSRRequest(requestID)
    return structuredClone(this.dsrAttachments.filter(attachment => attachment.request_id === requestID && attachment.status !== 'discarded'))
  }

  async uploadDSRAttachment(requestID: string, version: number, zip: Blob) {
    if (zip.size === 0 || zip.size > 10 * 1024 * 1024) throw dsrInvalid()
    const checksum = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await zip.arrayBuffer())), byte => byte.toString(16).padStart(2, '0')).join('')
    const request = this.attachmentRequest(requestID, version)
    if (this.dsrAttachments.filter(attachment => attachment.request_id === requestID && attachment.status !== 'discarded').length >= 4) throw dsrConflict()
    const attachment: DSRAttachment = { id: crypto.randomUUID(), request_id: requestID, owner: 'website_manual', uploader_id: users[0].id, checksum, size_bytes: zip.size, status: 'uploaded', scan_status: 'clean', review_scope: '', created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 7 * 86400_000).toISOString() }
    this.dsrAttachments.push(attachment)
    request.version++
    return structuredClone(attachment)
  }

  async approveDSRAttachment(requestID: string, attachmentID: string, version: number, reviewScope: string) {
    const request = this.attachmentRequest(requestID, version)
    const attachment = this.dsrAttachments.find(item => item.request_id === requestID && item.id === attachmentID && item.status === 'uploaded')
    if (!attachment || !reviewScope.trim() || Date.parse(attachment.expires_at) <= Date.now() || attachment.scan_status !== 'clean') throw dsrConflict()
    Object.assign(attachment, { status: 'approved', reviewer_id: users[0].id, review_scope: reviewScope })
    request.version++
    return structuredClone(attachment)
  }

  async discardDSRAttachment(requestID: string, attachmentID: string, version: number) {
    const request = this.attachmentRequest(requestID, version)
    const attachment = this.dsrAttachments.find(item => item.request_id === requestID && item.id === attachmentID && item.status !== 'discarded')
    if (!attachment) throw dsrConflict()
    attachment.status = 'discarded'
    request.version++
    return { discarded: true }
  }

  private attachmentRequest(requestID: string, version: number) {
    const request = this.findDSRRequest(requestID)
    if (request.version !== version || request.status !== 'processing' || request.request_type !== 'access_export' || !request.executions?.some(execution => execution.owner === 'website_manual' && execution.action === 'export' && execution.status === 'manual')) throw dsrConflict()
    return request
  }

  async reviewDSRRequest(requestID: string, input: { version: number; internal_note: string; information_requested: string; claim: boolean; acknowledge_follow_up?: boolean }) {
    const request = this.findDSRRequest(requestID)
    if (request.version !== input.version) throw dsrConflict()
    if (input.acknowledge_follow_up) {
      if (!request.follow_up_required || input.claim || input.internal_note || input.information_requested || ['completed', 'cancelled', 'rejected'].includes(request.status)) throw dsrConflict()
      request.follow_up_required = false
      request.version++
      request.events?.push({ actor_type: 'administrator', action: 'follow_up_acknowledged', created_at: new Date().toISOString() })
      return structuredClone(request)
    }
    if (input.claim) request.assigned_to = users[0].id
    request.internal_note = input.internal_note
    request.information_requested = input.information_requested
    request.version++
    return structuredClone(request)
  }

  async approveDSRRequest(requestID: string, version: number) {
    const request = this.findDSRRequest(requestID)
    const validState = request.request_type === 'correction' && ['submitted', 'in_review'].includes(request.status) || request.request_type === 'erasure' && request.status === 'in_review'
    if (request.version !== version || !validState) throw dsrConflict()
    request.status = 'processing'
    request.version++
    request.approved_at = now
    request.started_at = now
    request.events?.push({ actor_type: 'administrator', action: 'approved', created_at: now })
    return structuredClone(request)
  }

  async rejectDSRRequest(requestID: string, version: number, reasonCode: string, publicResponse: string) {
    if (!['DSR_IDENTITY_UNVERIFIED', 'DSR_REQUEST_OUT_OF_SCOPE', 'DSR_REQUEST_DUPLICATE', 'DSR_REQUEST_INVALID'].includes(reasonCode)) throw dsrInvalid()
    if (!publicResponse.trim() || [...publicResponse].length > 4000 || publicResponse.includes('\0')) throw dsrInvalid()
    const request = this.findDSRRequest(requestID)
    if (request.version !== version || !['submitted', 'in_review'].includes(request.status)) throw dsrConflict()
    request.decision_at = new Date().toISOString()
    request.status = 'rejected'
    request.version++
    request.decision_public_response = publicResponse.trim()
    request.rejected_reason_code = reasonCode
    request.events?.push({ actor_type: 'administrator', action: 'rejected', reason_code: reasonCode, created_at: now })
    return structuredClone(request)
  }

  async retryDSRExecution(requestID: string, owner: DSROwner, version: number) {
    const request = this.findDSRRequest(requestID)
    if (request.version !== version || request.status !== 'action_required') throw dsrConflict()
    const execution = request.executions?.find((candidate) => candidate.owner === owner && candidate.status === 'failed')
    if (!execution) throw dsrInvalid()
    execution.status = 'pending'
    delete execution.last_error_code
    execution.updated_at = now
    request.status = 'processing'
    request.version++
    request.events?.push({ actor_type: 'administrator', action: 'execution_retried', reason_code: 'DSR_EXECUTION_RETRY_REQUESTED', created_at: now })
    return structuredClone(request)
  }

  async resolveDSRExecution(requestID: string, owner: DSROwner, input: { version: number; action: DSRAction; expectedAttempt: number; status: 'succeeded' | 'failed' | 'not_applicable'; reasonCodes: string[]; errorCode?: string; reviewScope?: string; publicResponse?: string; supplement?: string }) {
    const request = this.findDSRRequest(requestID)
    if (!['succeeded', 'failed', 'not_applicable'].includes(input.status) || input.reasonCodes.length === 0 || input.reasonCodes.length > 20 || !input.reasonCodes.every(validReasonCode) || input.errorCode && !validReasonCode(input.errorCode)) throw dsrInvalid()
    if (request.version !== input.version || request.status !== 'processing') throw dsrConflict()
    const execution = request.executions?.find((candidate) => candidate.owner === owner && candidate.action === input.action && candidate.attempt_count === input.expectedAttempt && candidate.status === 'manual')
    if (!execution) throw dsrConflict()
    if (input.status !== 'failed') {
      const required = (await this.getDSRRequest(requestID)).review_requirements?.filter(r => r.execution_owner === owner) ?? []
      if (!required.length || required.some(r => !request.review_items?.some(item => item.execution_owner === owner && item.key === r.key && item.coverage_state === 'complete' && item.outcome !== 'unresolved' && item.evidence_ref.trim() && item.reviewed_by))) throw dsrInvalid()
    }
    execution.status = input.status
    execution.result_summary = { reason_codes: [...input.reasonCodes], review_scope: input.reviewScope, public_response: input.publicResponse, supplement: input.supplement }
    execution.last_error_code = input.errorCode
    execution.completed_at = now
    execution.updated_at = now
    request.events?.push({ actor_type: 'administrator', action: 'execution_resolved', reason_code: input.errorCode ?? input.reasonCodes[0], created_at: now })
    const completed = input.status !== 'failed' && request.executions?.every((candidate) => ['succeeded', 'not_applicable'].includes(candidate.status)) === true
    if (input.status === 'failed' || completed) {
      request.status = input.status === 'failed' ? 'action_required' : 'completed'
      request.version++
      if (completed) request.completed_at = now
    }
    return { resolved: true, request_completed: completed }
  }

  private findDSRRequest(requestID: string) {
    const request = this.dsrRequests.find((candidate) => candidate.id === requestID)
    if (!request) throw new ApiError(404, 'DSR request not found', 'ACC_DSR_NOT_FOUND')
    return request
  }

  async assignRolesToUser(userID: string, roleIDs: string[]) {
    const user = mustFindUser(userID)
    const roleNames = roleIDs.map((roleID) => roles.find((role) => role.id === roleID)?.name).filter(Boolean) as string[]
    user.roles = Array.from(new Set([...user.roles, ...roleNames]))
    return { message: 'Roles assigned' }
  }

  async removeRolesFromUser(userID: string, roleIDs: string[]) {
    const roleNames = roleIDs.map((roleID) => roles.find((role) => role.id === roleID)?.name).filter(Boolean)
    const user = mustFindUser(userID)
    user.roles = user.roles.filter((role) => !roleNames.includes(role))
  }

  async addDirectPermissionsToUser(userID: string, nextPermissions: string[]) {
    const user = mustFindUser(userID)
    user.direct_permissions = Array.from(new Set([...user.direct_permissions, ...nextPermissions]))
    return { message: 'Permissions added' }
  }

  async removeDirectPermissionsFromUser(userID: string, nextPermissions: string[]) {
    const user = mustFindUser(userID)
    user.direct_permissions = user.direct_permissions.filter((permission) => !nextPermissions.includes(permission))
  }

  async listRoles(_signal?: AbortSignal) {
    return structuredClone(roles)
  }

  async createRole(input: { name: string; description?: string }) {
    const role = { id: `role-${input.name}`, name: input.name, description: input.description ?? '', permissions: [] }
    roles.push(role)
    return role
  }

  async listPermissions() {
    return structuredClone(permissions)
  }

  async createPermission(input: { code: string; description?: string }) {
    const permission = { id: `perm-${input.code}`, code: input.code, description: input.description ?? '' }
    permissions.push(permission)
    return permission
  }

  async assignPermissionsToRole(roleID: string, permissionIDs: string[]) {
    const role = mustFindRole(roleID)
    role.permissions = permissions.filter((permission) => permissionIDs.includes(permission.id))
    return { message: 'Permissions assigned' }
  }

  async removePermissionsFromRole(roleID: string, permissionIDs: string[]) {
    const role = mustFindRole(roleID)
    role.permissions = role.permissions?.filter((permission) => !permissionIDs.includes(permission.id)) ?? []
  }

}

function dsrConflict() { return new ApiError(409, 'DSR request changed', 'ACC_DSR_CONFLICT') }
function dsrInvalid() { return new ApiError(400, 'Invalid DSR request', 'ACC_DSR_INVALID') }
function validReasonCode(value: string) { return /^[A-Z][A-Z0-9_]{2,63}$/.test(value) }

function summaryFromDetail(user: AdminUserDetail): AdminUserSummary {
  const {
    direct_permissions: _directPermissions,
    effective_permissions: _effectivePermissions,
    linked_identities: _linkedIdentities,
    mfa: _mfa,
    ...summary
  } = user
  return summary
}

function mustFindUser(userID: string) {
  const user = users.find((item) => item.id === userID)
  if (!user) throw new Error('User not found')
  return user
}

function mustFindRole(roleID: string) {
  const role = roles.find((item) => item.id === roleID)
  if (!role) throw new Error('Role not found')
  return role
}

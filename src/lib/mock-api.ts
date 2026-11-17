import { createAccountDataRequestsClient, type AccountSession } from '@hallelujahhomechurch/account-client'
import type { ServicePrincipal, ServicePrincipalInput, ServiceCredential } from './api'
import {
  ApiError,
  type AdminUserDetail,
  type AdminUserListResponse,
  type AdminUserSummary,
  type MembershipDirectoryUserList,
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

export class MockAdminApi {
  readonly dataRequests = createAccountDataRequestsClient(async (path) => {
    if (path === '/oauth-providers') return { dataRequests: { emailCorrection: { enabled: false } } }
    throw new ApiError(503, 'Mock email correction unavailable', 'ACC_SERVICE_UNAVAILABLE')
  })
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
      is_active: true,
      is_email_verified: true,
      permissions: ['*'],
    }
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

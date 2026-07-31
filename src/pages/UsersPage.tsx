import { Button, Card, Modal } from '@hallelujahhomechurch/ui'
import { Pagination as SharedPagination, Select as SharedSelect } from '@hallelujahhomechurch/ui'
import { Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { StatusBadge } from '../components/StatusBadge'
import type { AdminUserDetail, AdminUserSummary, Permission, Role } from '../lib/api'

const DEFAULT_USERS_PER_PAGE = 20
const PAGE_SIZES = [20, 50, 100]
type UserTarget = { userID: string; email: string }
type RoleAction = UserTarget & { role: Role; remove: boolean }
type StatusAction = UserTarget & { isActive: boolean }
type PermissionAction = UserTarget & { code: string }

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

function providerLabel(provider: string) {
  if (provider.toLowerCase() === 'line') return 'LINE'
  if (provider.toLowerCase() === 'microsoft') return 'Microsoft'
  if (provider.toLowerCase() === 'google') return 'Google'
  return provider
}

export function UsersPage() {
  const { api } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const querySearch = searchParams.get('search')?.trim() ?? ''
  const roleFilter = searchParams.get('role')?.trim() ?? ''
  const page = positiveInteger(searchParams.get('page'), 1)
  const requestedPageSize = positiveInteger(searchParams.get('per_page'), DEFAULT_USERS_PER_PAGE)
  const perPage = PAGE_SIZES.includes(requestedPageSize) ? requestedPageSize : DEFAULT_USERS_PER_PAGE
  const [users, setUsers] = useState<AdminUserSummary[]>([])
  const [roles, setRoles] = useState<Role[]>([])
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [selectedUserID, setSelectedUserID] = useState<string | null>(null)
  const [detail, setDetail] = useState<AdminUserDetail | null>(null)
  const [search, setSearch] = useState(querySearch)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isDetailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [retryKey, setRetryKey] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  const [mutationError, setMutationError] = useState<string | null>(null)
  const [isMutating, setMutating] = useState(false)
  const [roleAction, setRoleAction] = useState<RoleAction | null>(null)
  const [statusAction, setStatusAction] = useState<StatusAction | null>(null)
  const [permissionToRemove, setPermissionToRemove] = useState<PermissionAction | null>(null)
  const requestSequence = useRef(0)
  const detailRequestSequence = useRef(0)

  const updateSearchParams = useCallback((updates: { search?: string; role?: string; page?: number; perPage?: number }) => {
    const next = new URLSearchParams(searchParams)
    if (updates.search !== undefined) setOptionalParam(next, 'search', updates.search)
    if (updates.role !== undefined) setOptionalParam(next, 'role', updates.role)
    if (updates.page !== undefined) setOptionalParam(next, 'page', updates.page === 1 ? '' : String(updates.page))
    if (updates.perPage !== undefined) setOptionalParam(next, 'per_page', updates.perPage === DEFAULT_USERS_PER_PAGE ? '' : String(updates.perPage))
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const selectedUser = useMemo(
    () => users.find((user) => user.id === selectedUserID) ?? users[0] ?? null,
    [selectedUserID, users],
  )
  const selectedDetailID = selectedUser?.id ?? null

  useEffect(() => {
    if (search.trim() === querySearch) return
    const timer = window.setTimeout(() => updateSearchParams({ search: search.trim(), page: 1 }), 300)
    return () => window.clearTimeout(timer)
  }, [querySearch, search, updateSearchParams])

  useEffect(() => {
    setSearch(querySearch)
  }, [querySearch])

  useEffect(() => {
    let active = true
    async function loadReferenceData() {
      try {
        const [nextRoles, nextPermissions] = await Promise.all([api.listRoles(), api.listPermissions()])
        if (!active) return
        setRoles(nextRoles)
        setPermissions(nextPermissions)
      } catch {
        if (active) setMessage('Unable to load access options.')
      }
    }
    void loadReferenceData()
    return () => { active = false }
  }, [api])

  useEffect(() => {
    const controller = new AbortController()
    const sequence = ++requestSequence.current
    async function loadUsers() {
      setIsLoading(true)
      setError(null)
      try {
        const response = await api.listUsers({
          page,
          perPage,
          search: querySearch,
          role: roleFilter || undefined,
          signal: controller.signal,
        })
        if (sequence !== requestSequence.current) return
        const lastPage = Math.max(1, Math.ceil(response.total / perPage))
        if (page > lastPage) {
          updateSearchParams({ page: lastPage })
          return
        }
        setUsers(response.users)
        setTotal(response.total)
        setSelectedUserID((current) => response.users.some((user) => user.id === current) ? current : response.users[0]?.id ?? null)
      } catch (nextError) {
        if (sequence === requestSequence.current && !isAbortError(nextError)) setError('Unable to load users.')
      } finally {
        if (sequence === requestSequence.current && !controller.signal.aborted) setIsLoading(false)
      }
    }
    void loadUsers()
    return () => controller.abort()
  }, [api, page, perPage, querySearch, retryKey, roleFilter, updateSearchParams])

  useEffect(() => {
    const controller = new AbortController()
    const sequence = ++detailRequestSequence.current
    async function loadDetail() {
      setDetail(null)
      setDetailError(null)
      if (!selectedDetailID) {
        setDetailLoading(false)
        return
      }
      setDetailLoading(true)
      try {
        const nextDetail = await api.getUser(selectedDetailID, controller.signal)
        if (sequence === detailRequestSequence.current) setDetail(nextDetail)
      } catch (nextError) {
        if (sequence === detailRequestSequence.current && !isAbortError(nextError)) {
          setDetailError('Unable to load user details.')
        }
      } finally {
        if (sequence === detailRequestSequence.current && !controller.signal.aborted) {
          setDetailLoading(false)
        }
      }
    }
    void loadDetail()
    return () => controller.abort()
  }, [api, selectedDetailID])

  async function refreshCurrentPage() {
    setRetryKey((current) => current + 1)
  }

  async function changeRole() {
    if (!roleAction) return
    const target = roleAction
    setMutating(true)
    setMutationError(null)
    try {
      if (target.remove) await api.removeRolesFromUser(target.userID, [target.role.id])
      else await api.assignRolesToUser(target.userID, [target.role.id])
      const nextDetail = await api.getUser(target.userID)
      setDetail((current) => current?.id === target.userID ? nextDetail : current)
      await refreshCurrentPage()
      setMessage('User roles updated.')
      setRoleAction(null)
    } catch {
      setMutationError('Unable to update this role. The last active administrator cannot be removed.')
    } finally {
      setMutating(false)
    }
  }

  async function addPermission(userID: string, code: string) {
    setMutating(true)
    setMutationError(null)
    try {
      await api.addDirectPermissionsToUser(userID, [code])
      const nextDetail = await api.getUser(userID)
      setDetail((current) => current?.id === userID ? nextDetail : current)
      setMessage('Direct permission added.')
    } catch {
      setMutationError('Unable to add this direct permission.')
    } finally {
      setMutating(false)
    }
  }

  async function removePermission() {
    if (!permissionToRemove) return
    const target = permissionToRemove
    setMutating(true)
    setMutationError(null)
    try {
      await api.removeDirectPermissionsFromUser(target.userID, [target.code])
      const nextDetail = await api.getUser(target.userID)
      setDetail((current) => current?.id === target.userID ? nextDetail : current)
      setMessage('Direct permission removed.')
      setPermissionToRemove(null)
    } catch {
      setMutationError('Unable to remove this direct permission.')
    } finally {
      setMutating(false)
    }
  }

  async function changeStatus() {
    if (!statusAction) return
    const target = statusAction
    setMutating(true)
    setMutationError(null)
    try {
      await api.setUserStatus(target.userID, target.isActive)
      const nextDetail = await api.getUser(target.userID)
      setDetail((current) => current?.id === target.userID ? nextDetail : current)
      await refreshCurrentPage()
      setMessage(target.isActive ? 'User enabled.' : 'User disabled and active sessions revoked.')
      setStatusAction(null)
    } catch {
      setMutationError('Unable to change this user status. At least one active administrator is required.')
    } finally {
      setMutating(false)
    }
  }

  return (
    <section className="page-stack">
      <header className="page-header">
        <div>
          <h1>Users</h1>
        </div>
      </header>

      <div className="toolbar">
        <label className="search-field">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Search users</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search email or name" />
        </label>
        <SharedSelect
          label="Filter by role"
          items={[{id: 'all', label: 'All roles'}, ...roles.map((role) => ({id: role.name, label: role.name}))]}
          selectedKey={roleFilter || 'all'}
          onSelectionChange={(key) => updateSearchParams({role: key === 'all' ? '' : key, page: 1})}
        />
        <SharedSelect
          label="Rows per page"
          items={PAGE_SIZES.map((size) => ({ id: String(size), label: String(size) }))}
          selectedKey={String(perPage)}
          onSelectionChange={(key) => updateSearchParams({ perPage: Number(key), page: 1 })}
        />
      </div>

      {message ? <p className="notice">{message}</p> : null}
      {mutationError ? <p className="error-notice" role="alert">{mutationError}</p> : null}
      {error ? (
        <div className="error-notice" role="alert">
          <span>{error}</span>
          <Button size="sm" variant="outline" onPress={() => void refreshCurrentPage()}>Retry</Button>
        </div>
      ) : null}

      <div className="split-view">
        <Card className="table-card">
          <Card.Header>
            <Card.Title>Directory</Card.Title>
            <Card.Description>{isLoading ? 'Loading users' : `${total} users`}</Card.Description>
          </Card.Header>
          <Card.Content>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Roles</th>
                  <th>MFA</th>
                </tr>
              </thead>
              <tbody aria-busy={isLoading}>
                {!isLoading && !error && users.length === 0 ? (
                  <tr><td colSpan={3} className="empty-table-cell">No users match these filters.</td></tr>
                ) : null}
                {users.map((user) => (
                  <tr key={user.id} className={user.id === selectedUser?.id ? 'is-selected' : undefined}>
                    <td>
                      <button className="table-row-action" type="button" onClick={() => setSelectedUserID(user.id)} aria-label={`View ${user.email}`}>
                        <strong>{user.email}</strong>
                        <span>{[user.first_name, user.last_name].filter(Boolean).join(' ') || 'No name'}</span>
                      </button>
                    </td>
                    <td>{user.roles.join(', ') || 'none'}</td>
                    <td>
                      <StatusBadge tone={user.mfa_enabled ? 'success' : 'warning'}>
                        {user.mfa_enabled ? 'Enabled' : 'Off'}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <SharedPagination
              page={page}
              totalPages={Math.ceil(total / perPage)}
              onPageChange={(nextPage) => updateSearchParams({ page: nextPage })}
              labels={{ previous: 'Previous', next: 'Next' }}
            />
          </Card.Content>
        </Card>

        <Card className="inspector-card">
          <Card.Header>
            <Card.Title>User detail</Card.Title>
            <Card.Description>{detail?.email ?? selectedUser?.email ?? 'Select a user'}</Card.Description>
          </Card.Header>
          <Card.Content>
            {detailError ? <p className="error-copy" role="alert">{detailError}</p> : isDetailLoading ? (
              <p className="muted-copy">Loading user details</p>
            ) : detail ? (
              <div className="inspector-stack">
                <dl className="detail-list">
                  <div>
                    <dt>Status</dt>
                    <dd>
                      {detail.is_active ? 'Active' : 'Inactive'}
                      <Button size="sm" variant={detail.is_active ? 'danger' : 'outline'} isDisabled={isMutating} onPress={() => setStatusAction({userID: detail.id, email: detail.email, isActive: !detail.is_active})}>
                        {detail.is_active ? 'Disable' : 'Enable'}
                      </Button>
                    </dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>{detail.is_email_verified ? 'Verified' : 'Not verified'}</dd>
                  </div>
                  <div>
                    <dt>MFA</dt>
                    <dd>{detail.mfa.enabled ? detail.mfa.methods.map((method) => method.type).join(', ') : 'Off'}</dd>
                  </div>
                </dl>

                <section>
                  <h3>Linked accounts</h3>
                  {detail.linked_identities.length ? (
                    <div className="chip-row">
                      {detail.linked_identities.map((identity) => (
                        <StatusBadge key={identity.provider}>
                          {providerLabel(identity.provider)}
                        </StatusBadge>
                      ))}
                    </div>
                  ) : (
                    <p className="muted-copy">No linked accounts.</p>
                  )}
                </section>

                <section>
                  <h3>Roles</h3>
                  <div className="chip-row">
                    {roles.map((role) => (
                      <Button
                        key={role.id}
                        size="sm"
                        variant={detail.roles.includes(role.name) ? 'primary' : 'outline'}
                        isDisabled={isMutating}
                        onPress={() => setRoleAction({userID: detail.id, email: detail.email, role, remove: detail.roles.includes(role.name)})}
                      >
                        {role.name}
                      </Button>
                    ))}
                  </div>
                </section>

                <section>
                  <h3>Effective permissions</h3>
                  <div className="chip-row">
                    {(detail.effective_permissions ?? []).map((code) => {
                      const description = permissions.find((permission) => permission.code === code)?.description
                      return (
                        <StatusBadge key={code}>
                          {description ? `${description} (${code})` : code}
                        </StatusBadge>
                      )
                    })}
                  </div>
                </section>

                <section>
                  <h3>Direct permissions</h3>
                  <div className="chip-row">
                    {detail.direct_permissions.map((permission) => (
                      <Button
                        key={permission}
                        aria-label={`Remove permission ${permission}`}
                        size="sm"
                        variant="secondary"
                        onPress={() => setPermissionToRemove({userID: detail.id, email: detail.email, code: permission})}
                      >
                        {permission}
                      </Button>
                    ))}
                  </div>
                  <SharedSelect
                    label="Add permission"
                    items={permissions.map((permission) => ({id: permission.code, label: permission.code}))}
                    isDisabled={isMutating}
                    onSelectionChange={(key) => void addPermission(detail.id, key)}
                  />
                </section>
              </div>
            ) : (
              <p>No user selected.</p>
            )}
          </Card.Content>
        </Card>
      </div>

      <Modal isOpen={Boolean(permissionToRemove)} onOpenChange={(open) => setPermissionToRemove(open ? permissionToRemove : null)}>
        <Modal.Backdrop className="modal-backdrop">
          <Modal.Container className="modal-container" placement="center">
            <Modal.Dialog className="modal-dialog">
              <Modal.Header>
                <Modal.Heading>Remove direct permission</Modal.Heading>
              </Modal.Header>
              <Modal.Body className="modal-form-grid">
                <p className="modal-copy">Remove {permissionToRemove?.code} from {permissionToRemove?.email}.</p>
              </Modal.Body>
              <Modal.Footer className="modal-actions">
                <Button variant="ghost" onPress={() => setPermissionToRemove(null)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  onPress={async () => {
                    await removePermission()
                  }}
                  isDisabled={isMutating}
                >
                  {isMutating ? 'Removing' : 'Remove permission'}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      <Modal isOpen={Boolean(roleAction)} onOpenChange={(open) => setRoleAction(open ? roleAction : null)}>
        <Modal.Backdrop className="modal-backdrop">
          <Modal.Container className="modal-container" placement="center">
            <Modal.Dialog className="modal-dialog">
              <Modal.Header>
                <Modal.Heading>{roleAction?.remove ? 'Remove role' : 'Assign role'}</Modal.Heading>
              </Modal.Header>
              <Modal.Body className="modal-form-grid">
                <p className="modal-copy">
                  {roleAction?.remove ? 'Remove' : 'Assign'} {roleAction?.role.name} {roleAction?.remove ? 'from' : 'to'} {roleAction?.email}.
                </p>
              </Modal.Body>
              <Modal.Footer className="modal-actions">
                <Button variant="ghost" onPress={() => setRoleAction(null)}>Cancel</Button>
                <Button variant={roleAction?.remove ? 'danger' : 'primary'} isDisabled={isMutating} onPress={() => void changeRole()}>
                  {isMutating ? 'Updating' : roleAction?.remove ? 'Remove role' : 'Assign role'}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      <Modal isOpen={statusAction !== null} onOpenChange={(open) => setStatusAction(open ? statusAction : null)}>
        <Modal.Backdrop className="modal-backdrop">
          <Modal.Container className="modal-container" placement="center">
            <Modal.Dialog className="modal-dialog">
              <Modal.Header>
                <Modal.Heading>{statusAction?.isActive ? 'Enable user' : 'Disable user'}</Modal.Heading>
              </Modal.Header>
              <Modal.Body className="modal-form-grid">
                <p className="modal-copy">
                  {statusAction?.isActive ? `Allow ${statusAction.email} to sign in again.` : `Disable ${statusAction?.email} and revoke all active sessions.`}
                </p>
              </Modal.Body>
              <Modal.Footer className="modal-actions">
                <Button variant="ghost" onPress={() => setStatusAction(null)}>Cancel</Button>
                <Button variant={statusAction?.isActive ? 'primary' : 'danger'} isDisabled={isMutating} onPress={() => void changeStatus()}>
                  {isMutating ? 'Updating' : statusAction?.isActive ? 'Enable user' : 'Disable user'}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </section>
  )
}

function positiveInteger(value: string | null, fallback: number) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function setOptionalParam(params: URLSearchParams, key: string, value: string) {
  if (value) params.set(key, value)
  else params.delete(key)
}

import { NoFilterMatches } from '../components/patterns/NoFilterMatches'
import '../styles/directory-tables.css'
import { displayAccountName } from '../lib/account-display'
import { Button, DataTableFrame, PaginationBar, Select as SharedSelect, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Pencil, Star } from 'lucide-react'

import { useAuth } from '../auth/auth-context'
import { AdminListPageLayout } from '../components/patterns'
import type { AdminUserSummary, Role } from '../lib/api'
import { roleLabel } from '../lib/rbac-catalog'
import { nextSort, type SortDirection } from '../lib/table-sort'
import { useLocale } from '../preferences/locale-context'

const DEFAULT_USERS_PER_PAGE = 20
const PAGE_SIZES = [20, 50, 100]

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

export function UsersPage() {
  const { api, operationsApi } = useAuth()
  const { locale, messages } = useLocale()
  const [searchParams, setSearchParams] = useSearchParams()
  const querySearch = searchParams.get('search')?.trim() ?? ''
  const roleFilter = searchParams.get('role')?.trim() ?? ''
  const page = positiveInteger(searchParams.get('page'), 1)
  const requestedPageSize = positiveInteger(searchParams.get('per_page'), DEFAULT_USERS_PER_PAGE)
  const perPage = PAGE_SIZES.includes(requestedPageSize) ? requestedPageSize : DEFAULT_USERS_PER_PAGE
  const sortKey = userSortKey(searchParams.get('sort'))
  const sortDirection: SortDirection = searchParams.get('direction') === 'desc' ? 'desc' : 'asc'
  const [users, setUsers] = useState<AdminUserSummary[]>([])
  const [effectiveMembers, setEffectiveMembers] = useState<Set<string>>(new Set())
  const [roles, setRoles] = useState<Role[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [memberVerificationWarning, setMemberVerificationWarning] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [retryKey, setRetryKey] = useState(0)
  const requestSequence = useRef(0)

  const updateSearchParams = useCallback((updates: { search?: string; role?: string; page?: number; perPage?: number; sort?: string; direction?: SortDirection }) => {
    const next = new URLSearchParams(searchParams)
    if (updates.search !== undefined) setOptionalParam(next, 'search', updates.search)
    if (updates.role !== undefined) setOptionalParam(next, 'role', updates.role)
    if (updates.page !== undefined) setOptionalParam(next, 'page', updates.page === 1 ? '' : String(updates.page))
    if (updates.perPage !== undefined) setOptionalParam(next, 'per_page', updates.perPage === DEFAULT_USERS_PER_PAGE ? '' : String(updates.perPage))
    if (updates.sort !== undefined) setOptionalParam(next, 'sort', updates.sort)
    if (updates.direction !== undefined) setOptionalParam(next, 'direction', updates.direction)
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  useEffect(() => {
    let active = true
    void api.listRoles()
      .then((nextRoles) => {
        if (active) setRoles(nextRoles)
      })
      .catch(() => {
        if (active) setMessage(messages.loadAccessOptionsError)
      })
    return () => { active = false }
  }, [api, messages.loadAccessOptionsError])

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
          sort: sortKey ?? undefined,
          direction: sortKey ? sortDirection : undefined,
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
        setEffectiveMembers(new Set())
        setMemberVerificationWarning(null)
        try {
          const ids = response.users.map((user) => user.id)
          const results = await Promise.all(Array.from({ length: Math.ceil(ids.length / 50) }, (_, index) =>
            operationsApi.listEffectiveVerifiedMemberAccountIDs(ids.slice(index * 50, index * 50 + 50), controller.signal)))
          if (sequence === requestSequence.current) setEffectiveMembers(new Set(results.flatMap((result) => result.accountUserIds)))
        } catch (nextError) {
          if (isAbortError(nextError)) throw nextError
          if (sequence === requestSequence.current) setMemberVerificationWarning(messages.loadMemberVerificationError)
        }
      } catch (nextError) {
        if (sequence === requestSequence.current && !isAbortError(nextError)) setError(messages.loadUsersError)
      } finally {
        if (sequence === requestSequence.current && !controller.signal.aborted) setIsLoading(false)
      }
    }
    void loadUsers()
    return () => controller.abort()
  }, [api, messages.loadMemberVerificationError, messages.loadUsersError, operationsApi, page, perPage, querySearch, retryKey, roleFilter, sortDirection, sortKey, updateSearchParams])

  function changeSort(key: NonNullable<ReturnType<typeof userSortKey>>, firstDirection: SortDirection = 'asc') {
    const next = nextSort(sortKey ? { key: sortKey, direction: sortDirection } : null, key, firstDirection)
    updateSearchParams({ sort: next.key, direction: next.direction, page: 1 })
  }

  return (
    <AdminListPageLayout className="user-directory"
      title={messages.users}
      countLabel={`${total} ${messages.users}`}
      toolbarLeft={(
        <>
          <SharedSelect
            label={messages.filterByRole}
            items={[{ id: 'all', label: messages.allRoles }, ...roles.map((role) => ({ id: role.name, label: `${roleLabel(messages, role.name)} · ${role.name}` }))]}
            selectedKey={roleFilter || 'all'}
            onSelectionChange={(key) => updateSearchParams({ role: key === 'all' ? '' : key, page: 1 })}
          />
          <SharedSelect
            label={messages.rowsPerPage}
            items={PAGE_SIZES.map((size) => ({ id: String(size), label: String(size) }))}
            selectedKey={String(perPage)}
            onSelectionChange={(key) => updateSearchParams({ perPage: Number(key), page: 1 })}
          />
        </>
      )}
      notices={message || memberVerificationWarning || error ? (
        <>
          {message ? <p className="notice">{message}</p> : null}
          {memberVerificationWarning ? <p className="notice">{memberVerificationWarning}</p> : null}
          {error ? (
            <div className="error-notice" role="alert">
              <span>{error}</span>
              <Button size="sm" variant="outline" onPress={() => setRetryKey((current) => current + 1)}>{messages.retry}</Button>
            </div>
          ) : null}
        </>
      ) : null}
    >
      <DataTableFrame className="cms-list-frame" footer={<PaginationBar countLabel={`${total} ${messages.users}`} page={page} totalPages={Math.max(1, Math.ceil(total / perPage))} onPageChange={(nextPage) => updateSearchParams({ page: nextPage })} labels={{ previous: messages.previous, next: messages.next }} />}>
          <table className="data-table">
            <thead>
              <tr>
                <SortableColumnHeader direction={sortKey === 'email' ? sortDirection : undefined} onSort={() => changeSort('email')}>{messages.email}</SortableColumnHeader>
                <SortableColumnHeader direction={sortKey === 'name' ? sortDirection : undefined} onSort={() => changeSort('name')}>{messages.name}</SortableColumnHeader>
                <SortableColumnHeader direction={sortKey === 'roles' ? sortDirection : undefined} onSort={() => changeSort('roles')}>{messages.roles}</SortableColumnHeader>
                <SortableColumnHeader direction={sortKey === 'mfa' ? sortDirection : undefined} onSort={() => changeSort('mfa')}>{messages.mfa}</SortableColumnHeader>
                <SortableColumnHeader direction={sortKey === 'status' ? sortDirection : undefined} onSort={() => changeSort('status')}>{messages.status}</SortableColumnHeader>
                <SortableColumnHeader direction={sortKey === 'updated' ? sortDirection : undefined} onSort={() => changeSort('updated', 'desc')}>{messages.recentlyUpdated}</SortableColumnHeader>
                <th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{messages.editUser}</span></th>
              </tr>
            </thead>
            <tbody aria-busy={isLoading}>
              {!isLoading && !error && users.length === 0 ? (
                <tr><td colSpan={7} className="empty-table-cell">{querySearch || roleFilter ? <NoFilterMatches filters={['search','role']} /> : messages.noUsers}</td></tr>
              ) : null}
              {users.map((user) => (
                <tr key={user.id}>
                  <td data-column-kind="primary"><span className="account-email-with-status"><strong>{user.email}</strong>{effectiveMembers.has(user.id) && user.is_active && user.is_email_verified ? <Star aria-label={messages.verifiedMember} className="verified-member-star" fill="currentColor" role="img" size={14} /> : null}</span></td>
                  <td>{displayAccountName(user, messages.memberFallback)}</td>
                  <td>{user.roles.map((role) => roleLabel(messages, role)).join(', ') || messages.none}</td>
                  <td><StatusBadge tone={user.mfa_enabled ? 'success' : 'warning'}>{user.mfa_enabled ? messages.enabled : messages.off}</StatusBadge></td>
                  <td><StatusBadge tone={user.deletionStatus ? 'warning' : user.is_active ? 'success' : 'warning'}>{user.deletionStatus === 'processing_failed' ? messages.deletionFailedShort : user.deletionStatus ? messages.deletionProcessing : user.is_active ? messages.active : messages.inactive}</StatusBadge></td>
                  <td>{user.updated_at ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(user.updated_at)) : '—'}</td>
                  <td className="data-table-actions">
                    <Link className="table-icon-action" title={formatMessage(messages.editUser, { email: user.email })} to={`/users/${encodeURIComponent(user.id)}`} aria-label={formatMessage(messages.editUser, { email: user.email })}>
                      <Pencil size={16} aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
      </DataTableFrame>
    </AdminListPageLayout>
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

function userSortKey(value: string | null) {
  return value && ['email', 'name', 'roles', 'mfa', 'status', 'updated'].includes(value) ? value as 'email' | 'name' | 'roles' | 'mfa' | 'status' | 'updated' : null
}

function formatMessage(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template)
}

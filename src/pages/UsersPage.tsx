import { Button, DataTableFrame, PaginationBar, Select as SharedSelect, StatusBadge } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Pencil, Star } from 'lucide-react'

import { useAuth } from '../auth/auth-context'
import type { AdminUserSummary, Role } from '../lib/api'
import { roleLabel } from '../lib/rbac-catalog'
import { useLocale } from '../preferences/locale-context'

const DEFAULT_USERS_PER_PAGE = 20
const PAGE_SIZES = [20, 50, 100]

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

export function UsersPage() {
  const { api } = useAuth()
  const { locale, messages } = useLocale()
  const [searchParams, setSearchParams] = useSearchParams()
  const querySearch = searchParams.get('search')?.trim() ?? ''
  const roleFilter = searchParams.get('role')?.trim() ?? ''
  const page = positiveInteger(searchParams.get('page'), 1)
  const requestedPageSize = positiveInteger(searchParams.get('per_page'), DEFAULT_USERS_PER_PAGE)
  const perPage = PAGE_SIZES.includes(requestedPageSize) ? requestedPageSize : DEFAULT_USERS_PER_PAGE
  const [users, setUsers] = useState<AdminUserSummary[]>([])
  const [roles, setRoles] = useState<Role[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [retryKey, setRetryKey] = useState(0)
  const requestSequence = useRef(0)

  const updateSearchParams = useCallback((updates: { search?: string; role?: string; page?: number; perPage?: number }) => {
    const next = new URLSearchParams(searchParams)
    if (updates.search !== undefined) setOptionalParam(next, 'search', updates.search)
    if (updates.role !== undefined) setOptionalParam(next, 'role', updates.role)
    if (updates.page !== undefined) setOptionalParam(next, 'page', updates.page === 1 ? '' : String(updates.page))
    if (updates.perPage !== undefined) setOptionalParam(next, 'per_page', updates.perPage === DEFAULT_USERS_PER_PAGE ? '' : String(updates.perPage))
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
      } catch (nextError) {
        if (sequence === requestSequence.current && !isAbortError(nextError)) setError(messages.loadUsersError)
      } finally {
        if (sequence === requestSequence.current && !controller.signal.aborted) setIsLoading(false)
      }
    }
    void loadUsers()
    return () => controller.abort()
  }, [api, messages.loadUsersError, page, perPage, querySearch, retryKey, roleFilter, updateSearchParams])

  return (
    <section className="page-stack cms-list-page">
      <h1 className="sr-only">{messages.users}</h1>

      <div className="list-toolbar"><div className="toolbar-left">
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
      </div></div>

      {message ? <p className="notice">{message}</p> : null}
      {error ? (
        <div className="error-notice" role="alert">
          <span>{error}</span>
          <Button size="sm" variant="outline" onPress={() => setRetryKey((current) => current + 1)}>{messages.retry}</Button>
        </div>
      ) : null}

      <DataTableFrame className="cms-list-frame" footer={<PaginationBar countLabel={`${total} ${messages.users}`} page={page} totalPages={Math.max(1, Math.ceil(total / perPage))} onPageChange={(nextPage) => updateSearchParams({ page: nextPage })} labels={{ previous: messages.previous, next: messages.next }} />}>
          <table className="data-table">
            <thead>
              <tr>
                <th data-column-kind="primary">{messages.email}</th>
                <th>{messages.name}</th>
                <th>{messages.roles}</th>
                <th>{messages.mfa}</th>
                <th>{messages.status}</th>
                <th>{messages.recentlyUpdated}</th>
                <th className="data-table-actions"><span className="sr-only">{messages.editUser}</span></th>
              </tr>
            </thead>
            <tbody aria-busy={isLoading}>
              {!isLoading && !error && users.length === 0 ? (
                <tr><td colSpan={7} className="empty-table-cell">{messages.noUsers}</td></tr>
              ) : null}
              {users.map((user) => (
                <tr key={user.id}>
                  <td data-column-kind="primary"><strong>{user.email}{user.is_effective_verified_member ? <span className="verified-membership-indicator" role="img" aria-label={messages.roleVerifiedMember} title={messages.roleVerifiedMember}><Star size={14} fill="currentColor" aria-hidden="true" /></span> : null}</strong></td>
                  <td>{[user.first_name, user.last_name].filter(Boolean).join(' ')}</td>
                  <td>{user.roles.map((role) => roleLabel(messages, role)).join(', ') || messages.none}</td>
                  <td><StatusBadge tone={user.mfa_enabled ? 'success' : 'warning'}>{user.mfa_enabled ? messages.enabled : messages.off}</StatusBadge></td>
                  <td><StatusBadge tone={user.is_active ? 'success' : 'warning'}>{user.is_active ? messages.active : messages.inactive}</StatusBadge></td>
                  <td>{user.updated_at ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(user.updated_at)) : messages.none}</td>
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

function formatMessage(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template)
}

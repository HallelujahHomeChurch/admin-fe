import { AlertDialog, Button, Select } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import type { AdminUserDetail, Permission, Role } from '../lib/api'
import { isDeprecatedRole, permissionLabel, roleLabel } from '../lib/rbac-catalog'
import { useLocale } from '../preferences/locale-context'

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

function providerLabel(provider: string) {
  if (provider.toLowerCase() === 'line') return 'LINE'
  if (provider.toLowerCase() === 'microsoft') return 'Microsoft'
  if (provider.toLowerCase() === 'google') return 'Google'
  return provider
}

export function UserDetailPage() {
  const { userId } = useParams()
  const { api, profile } = useAuth()
  const { messages } = useLocale()
  const [detail, setDetail] = useState<AdminUserDetail | null>(null)
  const [roles, setRoles] = useState<Role[]>([])
  const [selectedRoleIDs, setSelectedRoleIDs] = useState<Set<string>>(new Set())
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [isLoading, setLoading] = useState(true)
  const [isMutating, setMutating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!userId) return
    const [nextDetail, nextRoles, nextPermissions] = await Promise.all([
      api.getUser(userId, signal),
      api.listRoles(),
      api.listPermissions(),
    ])
    setDetail(nextDetail)
    setRoles(nextRoles)
    setPermissions(nextPermissions)
    setSelectedRoleIDs(new Set(nextRoles.filter((role) => nextDetail.roles.includes(role.name)).map((role) => role.id)))
  }, [api, userId])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void refresh(controller.signal)
      .catch((nextError) => {
        if (!isAbortError(nextError)) setError(messages.loadUserDetailsError)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [messages.loadUserDetailsError, refresh])

  const originalRoleIDs = useMemo(
    () => new Set(roles.filter((role) => detail?.roles.includes(role.name)).map((role) => role.id)),
    [detail?.roles, roles],
  )
  const addedRoleIDs = [...selectedRoleIDs].filter((id) => !originalRoleIDs.has(id))
  const removedRoleIDs = [...originalRoleIDs].filter((id) => !selectedRoleIDs.has(id))
  const rolesChanged = addedRoleIDs.length > 0 || removedRoleIDs.length > 0
  const displayName = [detail?.first_name, detail?.last_name].filter(Boolean).join(' ') || detail?.email || messages.loadingUserDetails
  const inheritedPermissions = (detail?.effective_permissions ?? []).filter((code) => !detail?.direct_permissions.includes(code))
  const canManageUsers = hasPermission(profile, 'users:manage')

  async function mutate(action: () => Promise<unknown>, successMessage: string, failureMessage: string) {
    setMutating(true)
    setError(null)
    try {
      await action()
      await refresh()
      setMessage(successMessage)
    } catch {
      setError(failureMessage)
    } finally {
      setMutating(false)
    }
  }

  async function saveRoles() {
    if (!detail || !rolesChanged || !canManageUsers) return
    await mutate(async () => {
      if (addedRoleIDs.length) await api.assignRolesToUser(detail.id, addedRoleIDs)
      if (removedRoleIDs.length) await api.removeRolesFromUser(detail.id, removedRoleIDs)
    }, messages.userRolesUpdated, messages.updateUserRoleError)
  }

  function toggleRole(roleID: string) {
    if (!canManageUsers) return
    setSelectedRoleIDs((current) => {
      const next = new Set(current)
      if (next.has(roleID)) next.delete(roleID)
      else next.add(roleID)
      return next
    })
  }

  return (
    <section className="page-stack user-settings-page">
      <header className="page-header user-settings-header">
        <div>
          <Link to="/users">{messages.backToUsers}</Link>
          <h1>{displayName}</h1>
        </div>
      </header>

      {message ? <p className="notice">{message}</p> : null}
      {error ? <p className="error-notice" role="alert">{error}</p> : null}
      {isLoading ? <p className="muted-copy">{messages.loadingUserDetails}</p> : null}

      {!isLoading && detail ? (
        <div className="user-settings">
          <section className="user-settings-section" aria-labelledby="account-information-title">
            <header><h2 id="account-information-title">{messages.accountInformation}</h2></header>
            <dl className="settings-rows">
              <div><dt>{messages.email}</dt><dd>{detail.email}</dd></div>
              <div><dt>{messages.name}</dt><dd>{[detail.first_name, detail.last_name].filter(Boolean).join(' ') || messages.noName}</dd></div>
              <div><dt>{messages.emailVerification}</dt><dd>{detail.is_email_verified ? messages.verified : messages.notVerified}</dd></div>
            </dl>
          </section>

          <section className="user-settings-section" aria-labelledby="sign-in-methods-title">
            <header><h2 id="sign-in-methods-title">{messages.signInMethods}</h2></header>
            <dl className="settings-rows">
              <div><dt>{messages.password}</dt><dd>{detail.has_password ? messages.configured : messages.notConfigured}</dd></div>
              <div><dt>{messages.linkedAccounts}</dt><dd>{detail.linked_identities.length ? detail.linked_identities.map((identity) => providerLabel(identity.provider)).join(', ') : messages.none}</dd></div>
              <div><dt>{messages.mfa}</dt><dd>{detail.mfa.enabled ? detail.mfa.methods.map((method) => method.type === 'totp' ? messages.authenticatorApp : method.type).join(', ') : messages.off}</dd></div>
            </dl>
          </section>

          <section className="user-settings-section" aria-labelledby="roles-title">
            <header>
              <div><h2 id="roles-title">{messages.roles}</h2><p>{messages.roleAssignmentHelp}</p></div>
              {canManageUsers ? <Button size="sm" isDisabled={isMutating || !rolesChanged} onPress={() => void saveRoles()}>{messages.saveRoleChanges}</Button> : null}
            </header>
            <div className="role-options">
              {roles.map((role) => (
                <label key={role.id} className="role-option">
                  <input type="checkbox" checked={selectedRoleIDs.has(role.id)} disabled={isMutating || !canManageUsers || (isDeprecatedRole(role.name) && !selectedRoleIDs.has(role.id))} onChange={() => toggleRole(role.id)} />
                  <span><strong>{roleLabel(messages, role.name)}</strong><code>{role.name}</code>{isDeprecatedRole(role.name) ? <small>{messages.deprecatedRole} · {messages.deprecatedRoleHelp}</small> : role.description ? <small>{role.description}</small> : null}</span>
                </label>
              ))}
            </div>
          </section>

          <details className="user-settings-advanced">
            <summary>{messages.advancedPermissions}</summary>
            <div className="user-settings-advanced-content">
              <section aria-labelledby="inherited-permissions-title">
                <h2 id="inherited-permissions-title">{messages.inheritedPermissions}</h2>
                <p>{messages.inheritedPermissionsHelp}</p>
                <div className="permission-list">{inheritedPermissions.length ? inheritedPermissions.map((code) => <span key={code}>{permissionLabel(messages, code)} <code>{code}</code></span>) : <span>{messages.none}</span>}</div>
              </section>
              <section aria-labelledby="direct-permissions-title">
                <h2 id="direct-permissions-title">{messages.directPermissions}</h2>
                <p>{messages.directPermissionsHelp}</p>
                <div className="direct-permission-list">
                  {detail.direct_permissions.map((permission) => (
                    <div key={permission}><span>{permissionLabel(messages, permission)} <code>{permission}</code></span>{canManageUsers ? <AlertDialog trigger={<Button size="sm" variant="ghost">{messages.remove}</Button>} title={messages.removeDirectPermission} description={formatMessage(messages.removePermissionBody, { code: permission, email: detail.email })} confirmLabel={messages.removePermission} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => mutate(() => api.removeDirectPermissionsFromUser(detail.id, [permission]), messages.directPermissionRemoved, messages.removeDirectPermissionError)} /> : null}</div>
                  ))}
                </div>
                {canManageUsers ? <Select label={messages.addPermission} placeholder={messages.selectItem} items={permissions.filter((permission) => !detail.direct_permissions.includes(permission.code)).map((permission) => ({ id: permission.code, label: `${permissionLabel(messages, permission.code)} · ${permission.code}` }))} isDisabled={isMutating} onSelectionChange={(code) => void mutate(() => api.addDirectPermissionsToUser(detail.id, [code]), messages.directPermissionAdded, messages.addDirectPermissionError)} /> : null}
              </section>
            </div>
          </details>

          <section className="user-settings-danger" aria-labelledby="account-state-title">
            <div><h2 id="account-state-title">{messages.accountState}</h2><p>{detail.is_active ? messages.activeAccountHelp : messages.inactiveAccountHelp}</p></div>
            {canManageUsers ? <AlertDialog trigger={<Button variant={detail.is_active ? 'danger' : 'outline'} isDisabled={isMutating}>{detail.is_active ? messages.disable : messages.enable}</Button>} title={detail.is_active ? messages.disableUser : messages.enableUser} description={formatMessage(detail.is_active ? messages.disableUserBody : messages.enableUserBody, { email: detail.email })} confirmLabel={detail.is_active ? messages.disableUser : messages.enableUser} cancelLabel={messages.cancel} confirmVariant={detail.is_active ? 'danger' : 'primary'} onConfirm={() => mutate(() => api.setUserStatus(detail.id, !detail.is_active), detail.is_active ? messages.userDisabled : messages.userEnabled, messages.changeUserStatusError)} /> : null}
          </section>
        </div>
      ) : null}
    </section>
  )
}

function formatMessage(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template)
}

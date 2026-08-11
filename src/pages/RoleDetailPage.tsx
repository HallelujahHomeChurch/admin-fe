import { Button, Card, StatusBadge } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import type { Permission, Role } from '../lib/api'
import { isDeprecatedRole, permissionLabel, roleLabel } from '../lib/rbac-catalog'
import { useLocale } from '../preferences/locale-context'

export function RoleDetailPage() {
  const { api, profile } = useAuth()
  const { messages } = useLocale()
  const { roleId = '' } = useParams()
  const [role, setRole] = useState<Role | null>(null)
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [updatingPermissionID, setUpdatingPermissionID] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const isDeprecated = role ? isDeprecatedRole(role.name) : false
  const canManage = hasPermission(profile, 'rbac:manage') && !isDeprecated

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [roles, nextPermissions] = await Promise.all([api.listRoles(), api.listPermissions()])
      const nextRole = roles.find((item) => item.id === roleId)
      if (!nextRole) throw new Error('role-not-found')
      setRole(nextRole)
      setPermissions(nextPermissions)
    } catch {
      setError(messages.loadAccessError)
    } finally {
      setIsLoading(false)
    }
  }, [api, messages.loadAccessError, roleId])

  useEffect(() => {
    void load()
  }, [load])

  async function updatePermission(permission: Permission, remove: boolean) {
    if (!role || !canManage) return
    setUpdatingPermissionID(permission.id)
    setError(null)
    setMessage(null)
    try {
      if (remove) await api.removePermissionsFromRole(role.id, [permission.id])
      else await api.assignPermissionsToRole(role.id, [permission.id])
      setRole((current) => current ? {
        ...current,
        permissions: remove
          ? current.permissions?.filter((item) => item.id !== permission.id)
          : [...(current.permissions ?? []), permission],
      } : current)
      setMessage(messages.roleUpdated)
    } catch {
      setError(messages.updateRoleError)
    } finally {
      setUpdatingPermissionID(null)
    }
  }

  return (
    <section className="page-stack">
      <header className="page-header">
        <div>
          <Link to="/access?tab=roles">{messages.roles}</Link>
          <h1>{role ? roleLabel(messages, role.name) : messages.loadingRoles}</h1>
          {role ? <code>{role.name}</code> : null}
          {isDeprecated ? <p className="notice"><StatusBadge tone="warning">{messages.deprecatedRole}</StatusBadge> {messages.deprecatedRoleHelp}</p> : null}
        </div>
      </header>

      {message ? <p className="notice">{message}</p> : null}
      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => void load()}>{messages.retry}</Button></div> : null}

      {!isLoading && role ? (
        <Card className="table-card">
          <Card.Header>
            <Card.Title>{messages.permissions}</Card.Title>
            {role.description ? <Card.Description>{role.description}</Card.Description> : null}
          </Card.Header>
          <Card.Content>
            <table className="data-table">
              <thead>
                <tr>
                  <th data-column-kind="primary">{messages.permissionCode}</th>
                  <th aria-label={messages.rolesPermissions}></th>
                </tr>
              </thead>
              <tbody>
                {permissions.map((permission) => {
                  const assigned = role.permissions?.some((item) => item.id === permission.id) ?? false
                  return (
                    <tr key={permission.id}>
                      <td data-column-kind="primary">
                        <strong>{permissionLabel(messages, permission.code)}</strong>
                        <code>{permission.code}</code>
                      </td>
                      <td>
                        <Button
                          size="sm"
                          variant="outline"
                          isDisabled={!canManage || updatingPermissionID === permission.id}
                          aria-label={`${assigned ? messages.removePermission : messages.addPermission}: ${permission.code}`}
                          onPress={() => void updatePermission(permission, assigned)}
                        >
                          {updatingPermissionID === permission.id
                            ? messages.updating
                            : assigned ? messages.removePermission : messages.addPermission}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Card.Content>
        </Card>
      ) : null}
    </section>
  )
}

import { Button, Switch } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Save } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import type { Permission, Role } from '../lib/api'
import { permissionGroup, permissionGroupLabel, permissionLabel, roleDescription, roleLabel, type PermissionGroup } from '../lib/rbac-catalog'
import { useLocale } from '../preferences/locale-context'

export function RoleDetailPage() {
  const { api, profile } = useAuth()
  const { messages } = useLocale()
  const { roleId = '' } = useParams()
  const [role, setRole] = useState<Role | null>(null)
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [isLoading, setIsLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const canManage = hasPermission(profile, 'rbac:manage')

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [roles, nextPermissions] = await Promise.all([api.listRoles(), api.listPermissions()])
      const nextRole = roles.find((item) => item.id === roleId)
      if (!nextRole) throw new Error('role-not-found')
      setRole(nextRole)
      setPermissions(nextPermissions.filter((permission) =>
        !permission.code.startsWith('oauth:')
        && permission.code !== 'presenter:cloud:use'
        && permission.code !== 'media-sync:manage'
      ))
      setSelected(new Set(nextRole.permissions?.map((item) => item.id)))
    } catch {
      setError(messages.loadAccessError)
    } finally {
      setIsLoading(false)
    }
  }, [api, messages.loadAccessError, roleId])
  useEffect(() => {
    void load()
  }, [load])

  const original = useMemo(() => new Set(role?.permissions?.map((item) => item.id)), [role])
  const added = [...selected].filter((id) => !original.has(id))
  const removed = [...original].filter((id) => !selected.has(id))
  const changed = added.length > 0 || removed.length > 0
  const groups = (['website', 'notifications', 'iam', 'assets', 'presenter', 'audit', 'system'] as PermissionGroup[])
    .map((group) => ({
      group,
      items: permissions.filter((permission) => permissionGroup(permission.code) === group),
    }))
    .filter(({ items }) => items.length)

  async function save() {
    if (!role || !canManage || !changed) return
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      if (added.length) await api.assignPermissionsToRole(role.id, added)
      if (removed.length) await api.removePermissionsFromRole(role.id, removed)
      await load()
      setMessage(messages.roleUpdated)
    } catch {
      setError(messages.updateRoleError)
      await load()
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="page-stack">
      <header className="editor-page-header">
        <Link aria-label={messages.back} className="hhc-button hhc-button--ghost hhc-button--md mobile-icon-action" to="/access">
          <ArrowLeft size={17} aria-hidden="true" />
          <span className="mobile-action-label">{messages.back}</span>
        </Link>
        <div className="editor-title-group">
          <h1>{role ? roleLabel(messages, role.name) : messages.loadingRoles}</h1>
          {role ? <code className="role-code">{role.name}</code> : null}
        </div>
        {canManage ? (
          <Button aria-label={messages.saveRoleChanges} className="mobile-icon-action" isDisabled={!changed || saving} onPress={() => void save()}>
            <Save size={16} aria-hidden="true" />
            <span className="mobile-action-label">{messages.saveRoleChanges}</span>
          </Button>
        ) : null}
      </header>
      {message ? <p className="notice">{message}</p> : null}
      {error ? (
        <div className="error-notice" role="alert">
          <span>{error}</span>
          <Button size="sm" variant="outline" onPress={() => void load()}>
            {messages.retry}
          </Button>
        </div>
      ) : null}
      {!isLoading && role ? (
        <div className="permission-groups">
          <p className="form-hint">{roleDescription(messages, role.name, role.description)}</p>
          {groups.map(({ group, items }) => (
            <section className="permission-group-card" key={group}>
              <h2>{permissionGroupLabel(messages, group)}</h2>
              <div className="permission-switches">
                {items.map((permission) => (
                  <Switch
                    key={permission.id}
                    label={permissionLabel(messages, permission.code)}
                    isSelected={selected.has(permission.id)}
                    isDisabled={!canManage || saving}
                    onChange={(enabled) =>
                      setSelected((current) => {
                        const next = new Set(current)
                        if (enabled) next.add(permission.id)
                        else next.delete(permission.id)
                        return next
                      })
                    }
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : null}
    </section>
  )
}

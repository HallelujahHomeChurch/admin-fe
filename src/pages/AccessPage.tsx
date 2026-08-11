import { Button, DataTableFrame, Form, Input, Label, Modal, StatusBadge, Tabs, TextField, useToast } from '@hallelujahhomechurch/ui'
import { Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import type { Permission, Role } from '../lib/api'
import { isDeprecatedRole, permissionGroup, permissionGroupLabel, permissionLabel, roleLabel, type PermissionGroup } from '../lib/rbac-catalog'
import { useLocale } from '../preferences/locale-context'

export function AccessPage() {
  const { api, profile } = useAuth()
  const { messages } = useLocale()
  const toast = useToast()
  const [roles, setRoles] = useState<Role[]>([])
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [roleName, setRoleName] = useState('')
  const [isRoleDialogOpen, setRoleDialogOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedTab = searchParams.get('tab') === 'permissions' ? 'permissions' : 'roles'
  const query = searchParams.get('q')?.trim().toLocaleLowerCase() ?? ''
  const filteredRoles = query ? roles.filter((role) => `${role.name} ${role.permissions?.map((permission) => permission.code).join(' ')}`.toLocaleLowerCase().includes(query)) : roles
  const filteredPermissions = query ? permissions.filter((permission) => `${permission.code} ${permission.description ?? ''}`.toLocaleLowerCase().includes(query)) : permissions
  const canManage = hasPermission(profile, 'rbac:manage')
  const permissionGroups = (['website', 'notifications', 'iam', 'assets', 'audit', 'system'] as PermissionGroup[])
    .map((group) => ({ group, items: filteredPermissions.filter((permission) => permissionGroup(permission.code) === group) }))
    .filter(({ items }) => items.length > 0)

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [nextRoles, nextPermissions] = await Promise.all([api.listRoles(), api.listPermissions()])
      setRoles(nextRoles)
      setPermissions(nextPermissions)
    } catch {
      setError(messages.loadAccessError)
    } finally {
      setIsLoading(false)
    }
  }, [api, messages.loadAccessError])

  useEffect(() => {
    void load()
  }, [load])

  async function createRole(event: React.FormEvent) {
    event.preventDefault()
    if (!roleName.trim()) return
    try {
      await api.createRole({ name: roleName.trim() })
      setRoleName('')
      setRoleDialogOpen(false)
      toast.add({ message: messages.roleCreated, tone: 'success' })
      await load()
    } catch { setError(messages.createRoleError) }
  }

  return (
    <section className="page-stack cms-list-page">
      <h1 className="sr-only">{messages.rolesPermissions}</h1>
      <div className="list-toolbar"><span />
        <div className="page-actions">
          {selectedTab === 'roles' && canManage ? (
            <Button aria-label={messages.createRole} className="mobile-icon-action" onPress={() => setRoleDialogOpen(true)}><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.createRole}</span></Button>
          ) : null}
        </div>
      </div>

      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => void load()}>{messages.retry}</Button></div> : null}

      <Tabs
        label={messages.rolesPermissions}
        selectedKey={selectedTab}
        onSelectionChange={(tab) => { const next = new URLSearchParams(searchParams); next.set('tab', tab); setSearchParams(next, { replace: true }) }}
        items={[
          {
            id: 'roles',
            label: messages.roles,
            content: (
              <DataTableFrame className="cms-list-frame" footer={<div className="table-static-footer">{filteredRoles.length} {messages.roles}</div>}>
                  <table className="data-table access-roles-table" aria-busy={isLoading}>
                    <thead>
                      <tr>
                        <th data-column-kind="primary">{messages.roleName}</th>
                        <th>{messages.permissions}</th>
                        <th className="data-table-actions"><span className="sr-only">{messages.editRole}</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRoles.map((role) => (
                        <tr key={role.id}>
                          <td data-column-kind="primary"><strong>{roleLabel(messages, role.name)}</strong><code>{role.name}</code>{isDeprecatedRole(role.name) ? <><StatusBadge tone="warning">{messages.deprecatedRole}</StatusBadge><span>{messages.deprecatedRoleHelp}</span></> : null}</td>
                          <td>{role.permissions?.map((permission) => permissionLabel(messages, permission.code)).join(', ') || messages.noPermissions}</td>
                          <td className="data-table-actions">{!isDeprecatedRole(role.name) ? <Link className="table-icon-action" aria-label={`${messages.editRole} ${roleLabel(messages, role.name)}`} title={`${messages.editRole} ${roleLabel(messages, role.name)}`} to={`/access/roles/${encodeURIComponent(role.id)}`}><Pencil size={16} aria-hidden="true" /></Link> : null}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
              </DataTableFrame>
            ),
          },
          {
            id: 'permissions',
            label: messages.permissions,
            content: (
              <DataTableFrame className="cms-list-frame" footer={<div className="table-static-footer">{filteredPermissions.length} {messages.permissions}</div>}>
                  <table className="data-table access-permissions-table" aria-busy={isLoading}>
                    <thead><tr><th data-column-kind="primary">{messages.permissionCode}</th></tr></thead>
                    <tbody>
                      {permissionGroups.flatMap(({ group, items }) => [
                        <tr className="permission-group-row" key={`group-${group}`}><th colSpan={1}>{permissionGroupLabel(messages, group)}</th></tr>,
                        ...items.map((permission) => (
                          <tr key={permission.id}><td data-column-kind="primary"><strong>{permissionLabel(messages, permission.code)}</strong><code>{permission.code}</code></td></tr>
                        )),
                      ])}
                    </tbody>
                  </table>
              </DataTableFrame>
            ),
          },
        ]}
      />

      <Modal isOpen={isRoleDialogOpen} onOpenChange={setRoleDialogOpen}>
        <Modal.Backdrop className="modal-backdrop">
          <Modal.Container className="modal-container" placement="center">
            <Modal.Dialog className="modal-dialog">
              <Modal.Header>
                <Modal.Heading>{messages.createRole}</Modal.Heading>
              </Modal.Header>
              <Form onSubmit={(event) => void createRole(event)}>
                <Modal.Body className="modal-form-grid">
                  <TextField isRequired value={roleName} onChange={setRoleName}>
                    <Label>{messages.roleName}</Label>
                    <Input autoFocus />
                  </TextField>
                </Modal.Body>
                <Modal.Footer className="modal-actions">
                  <Button variant="ghost" onPress={() => setRoleDialogOpen(false)}>
                    {messages.cancel}
                  </Button>
                  <Button type="submit">{messages.create}</Button>
                </Modal.Footer>
              </Form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

    </section>
  )
}

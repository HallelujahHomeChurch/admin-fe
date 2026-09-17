import { Button, DataTableFrame, Form, Input, Label, Modal, TextField, useToast } from '@hallelujahhomechurch/ui'
import { Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import type { Role } from '../lib/api'
import { permissionLabel, roleLabel } from '../lib/rbac-catalog'
import { useLocale } from '../preferences/locale-context'

export function AccessPage() {
  const { api, profile } = useAuth()
  const { locale, messages } = useLocale()
  const heading = { 'zh-Hant': '系統角色', 'zh-Hans': '系统角色', en: 'System roles' }[locale]
  const description = {
    'zh-Hant': '角色是可指派給人員的教會全域功能組合；編輯角色時只需選擇檢視、編輯或發布等業務層級。',
    'zh-Hans': '角色是可指派给人员的教会全域功能组合；编辑角色时只需选择查看、编辑或发布等业务层级。',
    en: 'Roles are church-wide capability bundles assigned to staff. Choose business levels such as View, Edit, or Publish instead of API permissions.',
  }[locale]
  const toast = useToast()
  const [roles, setRoles] = useState<Role[]>([])
  const [roleName, setRoleName] = useState('')
  const [isRoleDialogOpen, setRoleDialogOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [searchParams] = useSearchParams()
  const query = searchParams.get('q')?.trim().toLocaleLowerCase() ?? ''
  const filteredRoles = query
    ? roles.filter((role) =>
        `${roleLabel(messages, role.name)} ${role.permissions
          ?.filter((permission) => !permission.code.startsWith('oauth:'))
          .map((permission) => permissionLabel(messages, permission.code))
          .join(' ')}`
          .toLocaleLowerCase()
          .includes(query),
      )
    : roles
  const canManage = hasPermission(profile, 'rbac:manage')

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      setRoles(await api.listRoles())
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
    } catch {
      setError(messages.createRoleError)
    }
  }

  return (
    <section className="page-stack cms-list-page">
      <header className="page-header"><div><h1>{heading}</h1><p>{description}</p></div></header>
      <div className="list-toolbar">
        <span />
        <div className="page-actions">
          {canManage ? (
            <Button aria-label={messages.createRole} className="mobile-icon-action" onPress={() => setRoleDialogOpen(true)}>
              <Plus size={17} aria-hidden="true" />
              <span className="mobile-action-label">{messages.createRole}</span>
            </Button>
          ) : null}
        </div>
      </div>
      {error ? (
        <div className="error-notice" role="alert">
          <span>{error}</span>
          <Button size="sm" variant="outline" onPress={() => void load()}>
            {messages.retry}
          </Button>
        </div>
      ) : null}
      <DataTableFrame
        className="cms-list-frame"
        footer={
          <div className="table-static-footer">
            {filteredRoles.length} {messages.roles}
          </div>
        }
      >
        <table className="data-table access-roles-table" aria-busy={isLoading}>
          <thead>
            <tr>
              <th data-column-kind="primary">{messages.roleName}</th>
              <th>{messages.permissions}</th>
              <th className="data-table-actions">
                <span className="sr-only">{messages.editRole}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredRoles.map((role) => (
              <tr key={role.id}>
                <td data-column-kind="primary">
                  <span className="role-identity">
                    <strong>{roleLabel(messages, role.name)}</strong>
                    <code className="role-code">{role.name}</code>
                  </span>
                </td>
                <td>
                  {role.permissions
                    ?.filter((permission) => !permission.code.startsWith('oauth:'))
                    ?.map((permission) => permissionLabel(messages, permission.code))
                    .join(', ') || messages.noPermissions}
                </td>
                <td className="data-table-actions">
                  <Link className="table-icon-action" aria-label={`${messages.editRole} ${roleLabel(messages, role.name)}`} title={`${messages.editRole} ${roleLabel(messages, role.name)}`} to={`/access/roles/${encodeURIComponent(role.id)}`}>
                    <Pencil size={16} aria-hidden="true" />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableFrame>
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

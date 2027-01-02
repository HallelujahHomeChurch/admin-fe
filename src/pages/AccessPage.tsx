import { NoFilterMatches } from '../components/patterns/NoFilterMatches'
import { Button, DataTableFrame, Form, Input, Label, Modal, SortableColumnHeader, TextField, useToast } from '@hallelujahhomechurch/ui'
import { Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { listCopy } from '../components/patterns/list-copy'
import { NarrowTableSort } from '../components/patterns/NarrowTableSort'
import { useAuth } from '../auth/auth-context'
import { AdminListPageLayout } from '../components/patterns'
import { hasPermission } from '../lib/access-control'
import type { Role } from '../lib/api'
import { visibleRole, visiblePermission, permissionLabel, roleLabel } from '../lib/rbac-catalog'
import { nextSort, sortTableRows, type SortDirection } from '../lib/table-sort'
import { useUnsavedChanges } from '../lib/use-unsaved-changes'
import { useLocale } from '../preferences/locale-context'

export function AccessPage() {
  const { api, profile } = useAuth()
  const { locale, messages } = useLocale()
  const heading = { 'zh-Hant': '系統角色', 'zh-Hans': '系统角色', en: 'System roles' }[locale]
  const copy = listCopy[locale]
  const toast = useToast()
  const [roles, setRoles] = useState<Role[]>([])
  const [roleName, setRoleName] = useState('')
  const [isRoleDialogOpen, setRoleDialogOpen] = useState(false)
  const creating = useRef(false)
  const [saving, setSaving] = useState(false)
  const { dialog, confirmDiscard } = useUnsavedChanges(isRoleDialogOpen && roleName !== '', saving)
  const nameInput = useRef<HTMLInputElement>(null)
  const [createError, setCreateError] = useState(false)
  const closeRole = () => {
    if (!creating.current) confirmDiscard(() => { setRoleDialogOpen(false); setRoleName(''); setCreateError(false) })
  }
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [sort, setSort] = useState<{ key: 'name' | 'permissions'; direction: SortDirection } | null>(null)
  const [searchParams] = useSearchParams()
  const query = searchParams.get('q')?.trim().toLocaleLowerCase() ?? ''
  const filteredRoles = query
    ? roles.filter((role) =>
        `${roleLabel(messages, role.name)} ${role.permissions
          ?.filter((permission) => visiblePermission(permission.code) && !permission.code.startsWith('oauth:'))
          .map((permission) => permissionLabel(messages, permission.code))
          .join(' ')}`
          .toLocaleLowerCase()
          .includes(query),
      )
    : roles
  const visibleRoles = sort ? sortTableRows(filteredRoles, (role) => sort.key === 'name' ? roleLabel(messages, role.name) : role.permissions?.filter(permission => visiblePermission(permission.code) && !permission.code.startsWith('oauth:')).length ?? 0, sort.direction, locale) : filteredRoles
  const canManage = hasPermission(profile, 'rbac:manage')

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      setRoles((await api.listRoles()).filter(visibleRole))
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
    if (creating.current || !roleName.trim() || !canManage) return
    creating.current = true
    setSaving(true)
    setCreateError(false)
    try {
      await api.createRole({ name: roleName.trim() })
      setRoleName('')
      setRoleDialogOpen(false)
      toast.add({ message: messages.roleCreated, tone: 'success' })
      await load()
    } catch {
      setCreateError(true)
      nameInput.current?.focus()
    } finally {
      creating.current = false
      setSaving(false)
    }
  }

  return (
    <>
      <AdminListPageLayout
        className="role-directory"
        title={heading}
        countLabel={`${filteredRoles.length} ${messages.roles}`}
        headerActions={canManage ? (
          <Button aria-label={messages.createRole} className="mobile-icon-action" onPress={() => setRoleDialogOpen(true)}>
            <Plus size={17} aria-hidden="true" />
            <span className="mobile-action-label">{messages.create}</span>
          </Button>
        ) : null}
        notices={<>
          {error ? (
            <div className="error-notice" role="alert">
              <span>{error}</span>
              <Button size="sm" variant="outline" onPress={() => void load()}>
                {messages.retry}
              </Button>
            </div>
          ) : null}
          <NarrowTableSort columns={[{ key: 'name', label: messages.roleName }, { key: 'permissions', label: messages.permissions }]} current={sort} onChange={setSort} />
        </>}
      >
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
                <SortableColumnHeader direction={sort?.key === 'name' ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, 'name'))}>{messages.roleName}</SortableColumnHeader>
                <SortableColumnHeader direction={sort?.key === 'permissions' ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, 'permissions'))}>{messages.permissions}</SortableColumnHeader>
                <th className="data-table-actions" data-sort-excluded="action">
                  <span className="sr-only">{messages.editRole}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {!isLoading && !error && !visibleRoles.length ? <tr><td colSpan={3} className="empty-table-cell">
                {query ? <NoFilterMatches filters={['q']} /> : copy.empty}
              </td></tr> : null}
              {visibleRoles.map((role) => (
                <tr key={role.id}>
                  <td data-column-kind="primary">
                    <span className="role-identity">
                      <strong>{roleLabel(messages, role.name)}</strong>
                    </span>
                  </td>
                  <td>
                    {role.permissions
                      ?.filter((permission) => visiblePermission(permission.code) && !permission.code.startsWith('oauth:'))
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
      </AdminListPageLayout>
      <Modal isOpen={isRoleDialogOpen} onOpenChange={(open) => { if (!open) closeRole() }}>
        <Modal.Backdrop className="modal-backdrop">
          <Modal.Container className="modal-container" placement="center">
            <Modal.Dialog className="modal-dialog">
              <Modal.Header>
                <Modal.Heading>{messages.createRole}</Modal.Heading>
              </Modal.Header>
              <Form onSubmit={(event) => void createRole(event)}>
                <Modal.Body className="modal-form-grid">
                  {createError ? <p role="alert" className="error-notice">{messages.createRoleError}</p> : null}
                  <TextField isReadOnly={saving} isRequired value={roleName} onChange={setRoleName}>
                    <Label>{messages.roleName}</Label>
                    <Input ref={nameInput} autoFocus />
                  </TextField>
                </Modal.Body>
                <Modal.Footer className="modal-actions">
                  <Button variant="ghost" isDisabled={saving} onPress={closeRole}>
                    {messages.cancel}
                  </Button>
                  <Button type="submit" isDisabled={saving || !canManage} isPending={saving}>{messages.create}</Button>
                </Modal.Footer>
              </Form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
      {dialog}
    </>
  )
}

import { Button, Card, Form, Input, Label, Modal, TextField } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-context'
import type { Permission, Role } from '../lib/api'
import { useLocale } from '../preferences/locale-context'

export function AccessPage() {
  const { api } = useAuth()
  const { messages } = useLocale()
  const [roles, setRoles] = useState<Role[]>([])
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [roleName, setRoleName] = useState('')
  const [permissionCode, setPermissionCode] = useState('')
  const [selectedRoleID, setSelectedRoleID] = useState('')
  const [isRoleDialogOpen, setRoleDialogOpen] = useState(false)
  const [isPermissionDialogOpen, setPermissionDialogOpen] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [nextRoles, nextPermissions] = await Promise.all([api.listRoles(), api.listPermissions()])
      setRoles(nextRoles)
      setPermissions(nextPermissions)
      setSelectedRoleID((current) => current || nextRoles[0]?.id || '')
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
      setMessage(messages.roleCreated)
      await load()
    } catch { setError(messages.createRoleError) }
  }

  async function createPermission(event: React.FormEvent) {
    event.preventDefault()
    if (!permissionCode.trim()) return
    try {
      await api.createPermission({ code: permissionCode.trim() })
      setPermissionCode('')
      setPermissionDialogOpen(false)
      setMessage(messages.permissionCreated)
      await load()
    } catch { setError(messages.createPermissionError) }
  }

  async function assignPermission(permissionID: string) {
    if (!selectedRoleID) return
    try {
      await api.assignPermissionsToRole(selectedRoleID, [permissionID])
      setMessage(messages.roleUpdated)
      await load()
    } catch { setError(messages.updateRoleError) }
  }

  return (
    <section className="page-stack">
      <header className="page-header">
        <div>
          <h1>{messages.rolesPermissions}</h1>
        </div>
        <div className="page-actions">
          <Button variant="secondary" onPress={() => setPermissionDialogOpen(true)}>
            {messages.createPermission}
          </Button>
          <Button onPress={() => setRoleDialogOpen(true)}>{messages.createRole}</Button>
        </div>
      </header>

      {message ? <p className="notice">{message}</p> : null}
      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => void load()}>{messages.retry}</Button></div> : null}

      <div className="access-grid">
        <Card className="table-card">
          <Card.Header>
            <Card.Title>{messages.roles}</Card.Title>
            <Card.Description>{isLoading ? messages.loadingRoles : `${roles.length} ${messages.roles}`}</Card.Description>
          </Card.Header>
          <Card.Content>
            <div className="list-stack">
              {roles.map((role) => (
                <button
                  key={role.id}
                  type="button"
                  className={role.id === selectedRoleID ? 'list-item is-selected' : 'list-item'}
                  onClick={() => setSelectedRoleID(role.id)}
                >
                  <strong>{role.name}</strong>
                  <span>{role.permissions?.map((permission) => permission.code).join(', ') || messages.noPermissions}</span>
                </button>
              ))}
            </div>
          </Card.Content>
        </Card>

        <Card className="table-card">
          <Card.Header>
            <Card.Title>{messages.permissions}</Card.Title>
            <Card.Description>{isLoading ? messages.loadingPermissions : `${permissions.length} ${messages.permissions}`}</Card.Description>
          </Card.Header>
          <Card.Content>
            <div className="chip-row">
              {permissions.map((permission) => (
                <Button
                  key={permission.id}
                  size="sm"
                  variant="outline"
                  aria-label={`${messages.permissions}: ${permission.code}`}
                  onPress={() => void assignPermission(permission.id)}
                >
                  {permission.code}
                </Button>
              ))}
            </div>
          </Card.Content>
        </Card>
      </div>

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

      <Modal isOpen={isPermissionDialogOpen} onOpenChange={setPermissionDialogOpen}>
        <Modal.Backdrop className="modal-backdrop">
          <Modal.Container className="modal-container" placement="center">
            <Modal.Dialog className="modal-dialog">
              <Modal.Header>
                <Modal.Heading>{messages.createPermission}</Modal.Heading>
              </Modal.Header>
              <Form onSubmit={(event) => void createPermission(event)}>
                <Modal.Body className="modal-form-grid">
                  <TextField isRequired value={permissionCode} onChange={setPermissionCode}>
                    <Label>{messages.permissionCode}</Label>
                    <Input autoFocus />
                  </TextField>
                </Modal.Body>
                <Modal.Footer className="modal-actions">
                  <Button variant="ghost" onPress={() => setPermissionDialogOpen(false)}>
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

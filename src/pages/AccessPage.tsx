import { Button, Card, Form, Input, Label, Modal, Tabs, TextField } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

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
  const [isRoleDialogOpen, setRoleDialogOpen] = useState(false)
  const [isPermissionDialogOpen, setPermissionDialogOpen] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedTab = searchParams.get('tab') === 'permissions' ? 'permissions' : 'roles'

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

  return (
    <section className="page-stack">
      <header className="page-header">
        <div>
          <h1>{messages.rolesPermissions}</h1>
        </div>
        <div className="page-actions">
          {selectedTab === 'roles' ? (
            <Button onPress={() => setRoleDialogOpen(true)}>{messages.createRole}</Button>
          ) : (
            <Button onPress={() => setPermissionDialogOpen(true)}>{messages.createPermission}</Button>
          )}
        </div>
      </header>

      {message ? <p className="notice">{message}</p> : null}
      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => void load()}>{messages.retry}</Button></div> : null}

      <Tabs
        label={messages.rolesPermissions}
        selectedKey={selectedTab}
        onSelectionChange={(tab) => setSearchParams({ tab }, { replace: true })}
        items={[
          {
            id: 'roles',
            label: messages.roles,
            content: (
              <Card className="table-card">
                <Card.Header>
                  <Card.Title>{messages.roles}</Card.Title>
                  <Card.Description>{isLoading ? messages.loadingRoles : `${roles.length} ${messages.roles}`}</Card.Description>
                </Card.Header>
                <Card.Content>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{messages.roleName}</th>
                        <th>{messages.permissions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {roles.map((role) => (
                        <tr key={role.id}>
                          <td><Link to={`/access/roles/${encodeURIComponent(role.id)}`}><strong>{role.name}</strong></Link></td>
                          <td>{role.permissions?.map((permission) => permission.code).join(', ') || messages.noPermissions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card.Content>
              </Card>
            ),
          },
          {
            id: 'permissions',
            label: messages.permissions,
            content: (
              <Card className="table-card">
                <Card.Header>
                  <Card.Title>{messages.permissions}</Card.Title>
                  <Card.Description>{isLoading ? messages.loadingPermissions : `${permissions.length} ${messages.permissions}`}</Card.Description>
                </Card.Header>
                <Card.Content>
                  <table className="data-table">
                    <thead><tr><th>{messages.permissionCode}</th></tr></thead>
                    <tbody>
                      {permissions.map((permission) => (
                        <tr key={permission.id}>
                          <td>
                            <strong>{permission.code}</strong>
                            {permission.description ? <span>{permission.description}</span> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card.Content>
              </Card>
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

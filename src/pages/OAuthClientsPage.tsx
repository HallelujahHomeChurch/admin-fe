import { Button, DataTableFrame, Form, Input, Label, Modal, TextField, useToast } from '@hallelujahhomechurch/ui'
import { Plus, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import type { OAuthClient } from '../lib/api'
import { useLocale } from '../preferences/locale-context'

export function OAuthClientsPage() {
  const { api, profile } = useAuth()
  const { messages } = useLocale()
  const toast = useToast()
  const [clients, setClients] = useState<OAuthClient[]>([])
  const [clientName, setClientName] = useState('')
  const [redirectUri, setRedirectUri] = useState('')
  const [isCreateDialogOpen, setCreateDialogOpen] = useState(false)
  const [rotateClient, setRotateClient] = useState<OAuthClient | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isRotating, setRotating] = useState(false)
  const [searchParams] = useSearchParams()
  const query = searchParams.get('q')?.trim().toLocaleLowerCase() ?? ''
  const filteredClients = query ? clients.filter((client) => `${client.client_name} ${client.client_id} ${client.redirect_uris.join(' ')}`.toLocaleLowerCase().includes(query)) : clients
  const canManage = hasPermission(profile, 'oauth:manage')

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const response = await api.listOAuthClients()
      setClients(response.clients)
    } catch {
      setError(messages.loadOAuthError)
    } finally {
      setIsLoading(false)
    }
  }, [api, messages.loadOAuthError])

  useEffect(() => {
    void load()
  }, [load])

  async function createClient(event: React.FormEvent) {
    event.preventDefault()
    if (!clientName.trim() || !redirectUri.trim()) return
    try {
      await api.createOAuthClient({
        client_name: clientName.trim(), client_type: 'public', redirect_uris: [redirectUri.trim()],
        allowed_scopes: ['openid', 'profile', 'email'],
      })
      setClientName('')
      setRedirectUri('')
      setCreateDialogOpen(false)
      toast.add({ message: messages.clientCreated, tone: 'success' })
      await load()
    } catch { setError(messages.createOAuthError) }
  }

  async function rotateSecret(clientID: string) {
    setRotating(true)
    setError(null)
    try {
      const response = await api.rotateOAuthClientSecret(clientID)
      setSecret(`${response.client_id}: ${response.client_secret}`)
    } catch { setError(messages.rotateOAuthError) } finally { setRotating(false) }
  }

  return (
    <section className="page-stack cms-list-page">
      <h1 className="sr-only">{messages.oauthClients}</h1>
      <div className="list-toolbar"><span />
        <div className="page-actions">
          {canManage ? <Button aria-label={messages.createOAuthClient} className="mobile-icon-action" onPress={() => setCreateDialogOpen(true)}><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.createOAuthClient}</span></Button> : null}
        </div>
      </div>

      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => void load()}>{messages.retry}</Button></div> : null}

      <DataTableFrame className="cms-list-frame" footer={<div className="table-static-footer">{filteredClients.length} {messages.client}</div>}>
          <table className="data-table" aria-busy={isLoading}>
            <thead>
              <tr>
                <th scope="col" data-column-kind="primary">{messages.client}</th>
                <th scope="col">{messages.clientType}</th>
                <th scope="col">{messages.redirectUris}</th>
                <th scope="col" className="data-table-actions"><span className="sr-only">{messages.rotate}</span></th>
              </tr>
            </thead>
            <tbody>
              {filteredClients.map((client) => (
                <tr key={client.client_id}>
                  <td data-column-kind="primary">
                    <strong>{client.client_name}</strong>
                    <span>{client.client_id}</span>
                  </td>
                  <td>{client.client_type}</td>
                  <td>{client.redirect_uris.join(', ')}</td>
                  <td className="data-table-actions">
                    {canManage ? <Button
                      className="table-icon-action"
                      variant="ghost"
                      aria-label={`${messages.rotate} ${client.client_name}`}
                      onPress={() => setRotateClient(client)}
                    >
                      <RotateCcw size={16} aria-hidden="true" />
                    </Button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
      </DataTableFrame>

      <Modal isOpen={isCreateDialogOpen} onOpenChange={setCreateDialogOpen}>
        <Modal.Backdrop className="modal-backdrop">
          <Modal.Container className="modal-container" placement="center">
            <Modal.Dialog className="modal-dialog">
              <Modal.Header>
                <Modal.Heading>{messages.createOAuthClient}</Modal.Heading>
              </Modal.Header>
              <Form onSubmit={(event) => void createClient(event)}>
                <Modal.Body className="modal-form-grid">
                  <TextField isRequired value={clientName} onChange={setClientName}>
                    <Label>{messages.clientName}</Label>
                    <Input autoFocus />
                  </TextField>
                  <TextField isRequired value={redirectUri} onChange={setRedirectUri}>
                    <Label>{messages.redirectUri}</Label>
                    <Input placeholder="https://app.alive.org.tw/oauth/callback" />
                  </TextField>
                </Modal.Body>
                <Modal.Footer className="modal-actions">
                  <Button variant="ghost" onPress={() => setCreateDialogOpen(false)}>
                    {messages.cancel}
                  </Button>
                  <Button type="submit">{messages.create}</Button>
                </Modal.Footer>
              </Form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      <Modal isOpen={Boolean(rotateClient)} onOpenChange={(open) => {
        setRotateClient(open ? rotateClient : null)
        if (!open) setSecret(null)
      }}>
        <Modal.Backdrop className="modal-backdrop">
          <Modal.Container className="modal-container" placement="center">
            <Modal.Dialog className="modal-dialog">
              <Modal.Header>
                <Modal.Heading>{messages.rotateClientSecret}</Modal.Heading>
              </Modal.Header>
              <Modal.Body className="modal-form-grid">
                {secret ? (
                  <>
                    <p className="modal-copy">{messages.storeSecretNow}</p>
                    <code className="notice">{messages.newSecret}: {secret}</code>
                  </>
                ) : <p className="modal-copy">{messages.rotateSecretWarning.replace('{name}', rotateClient?.client_name ?? '')}</p>}
              </Modal.Body>
              <Modal.Footer className="modal-actions">
                {secret ? <Button onPress={() => { setSecret(null); setRotateClient(null) }}>{messages.close}</Button> : (
                  <>
                    <Button variant="ghost" onPress={() => setRotateClient(null)}>{messages.cancel}</Button>
                    <Button variant="danger" isDisabled={isRotating} onPress={() => {
                      if (rotateClient) void rotateSecret(rotateClient.client_id)
                    }}>
                      {isRotating ? messages.rotating : messages.rotateSecret}
                    </Button>
                  </>
                )}
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </section>
  )
}

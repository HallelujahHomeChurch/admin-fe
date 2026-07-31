import { AlertDialog, Button, Card, Select } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { StatusBadge } from '../components/StatusBadge'
import type { AdminUserDetail, Permission, Role } from '../lib/api'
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
  const { api } = useAuth()
  const { messages } = useLocale()
  const [detail, setDetail] = useState<AdminUserDetail | null>(null)
  const [roles, setRoles] = useState<Role[]>([])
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

  return (
    <section className="page-stack">
      <header className="page-header">
        <div>
          <Link to="/users">{messages.users}</Link>
          <h1>{messages.userDetail}</h1>
        </div>
      </header>

      {message ? <p className="notice">{message}</p> : null}
      {error ? <p className="error-notice" role="alert">{error}</p> : null}
      {isLoading ? <p className="muted-copy">{messages.loadingUserDetails}</p> : null}

      {!isLoading && detail ? (
        <>
          <Card>
            <Card.Header>
              <Card.Title>{detail.email}</Card.Title>
              <Card.Description>{[detail.first_name, detail.last_name].filter(Boolean).join(' ') || messages.noName}</Card.Description>
            </Card.Header>
            <Card.Content>
              <dl className="detail-list">
                <div><dt>{messages.email}</dt><dd>{detail.is_email_verified ? messages.verified : messages.notVerified}</dd></div>
                <div><dt>{messages.status}</dt><dd>{detail.is_active ? messages.active : messages.inactive}</dd></div>
              </dl>
            </Card.Content>
          </Card>

          <Card>
            <Card.Header><Card.Title>{messages.linkedAccounts}</Card.Title></Card.Header>
            <Card.Content>
              {detail.linked_identities.length ? (
                <div className="chip-row">
                  {detail.linked_identities.map((identity) => <StatusBadge key={identity.provider}>{providerLabel(identity.provider)}</StatusBadge>)}
                </div>
              ) : <p className="muted-copy">{messages.noLinkedAccounts}</p>}
            </Card.Content>
          </Card>

          <Card>
            <Card.Header><Card.Title>{messages.roles}</Card.Title></Card.Header>
            <Card.Content className="inspector-stack">
              <div className="chip-row">
                {roles.map((role) => {
                  const remove = detail.roles.includes(role.name)
                  return (
                    <AlertDialog
                      key={role.id}
                      trigger={(
                        <Button
                          size="sm"
                          variant={remove ? 'primary' : 'outline'}
                          isDisabled={isMutating}
                          aria-label={formatMessage(remove ? messages.removeRoleBody : messages.assignRoleBody, { role: role.name, email: detail.email })}
                        >
                          {role.name}
                        </Button>
                      )}
                      title={remove ? messages.removeRole : messages.assignRole}
                      description={formatMessage(remove ? messages.removeRoleBody : messages.assignRoleBody, { role: role.name, email: detail.email })}
                      confirmLabel={remove ? messages.removeRole : messages.assignRole}
                      cancelLabel={messages.cancel}
                      confirmVariant={remove ? 'danger' : 'primary'}
                      onConfirm={() => mutate(
                        () => remove ? api.removeRolesFromUser(detail.id, [role.id]) : api.assignRolesToUser(detail.id, [role.id]),
                        messages.userRolesUpdated,
                        messages.updateUserRoleError,
                      )}
                    />
                  )
                })}
              </div>

              <section>
                <h3>{messages.effectivePermissions}</h3>
                <div className="chip-row">
                  {(detail.effective_permissions ?? []).map((code) => <StatusBadge key={code}>{code}</StatusBadge>)}
                </div>
              </section>

              <section>
                <h3>{messages.directPermissions}</h3>
                <div className="chip-row">
                  {detail.direct_permissions.map((permission) => (
                    <AlertDialog
                      key={permission}
                      trigger={<Button size="sm" variant="secondary">{permission}</Button>}
                      title={messages.removeDirectPermission}
                      description={formatMessage(messages.removePermissionBody, { code: permission, email: detail.email })}
                      confirmLabel={messages.removePermission}
                      cancelLabel={messages.cancel}
                      confirmVariant="danger"
                      onConfirm={() => mutate(
                        () => api.removeDirectPermissionsFromUser(detail.id, [permission]),
                        messages.directPermissionRemoved,
                        messages.removeDirectPermissionError,
                      )}
                    />
                  ))}
                </div>
                <Select
                  label={messages.addPermission}
                  placeholder={messages.selectItem}
                  items={permissions
                    .filter((permission) => !detail.direct_permissions.includes(permission.code))
                    .map((permission) => ({ id: permission.code, label: permission.code }))}
                  isDisabled={isMutating}
                  onSelectionChange={(code) => void mutate(
                    () => api.addDirectPermissionsToUser(detail.id, [code]),
                    messages.directPermissionAdded,
                    messages.addDirectPermissionError,
                  )}
                />
              </section>
            </Card.Content>
          </Card>

          <Card>
            <Card.Header><Card.Title>{messages.status}</Card.Title></Card.Header>
            <Card.Content className="inspector-stack">
              <dl className="detail-list">
                <div><dt>{messages.mfa}</dt><dd>{detail.mfa.enabled ? detail.mfa.methods.map((method) => method.type === 'totp' ? messages.authenticatorApp : method.type).join(', ') : messages.off}</dd></div>
              </dl>
              <AlertDialog
                trigger={<Button variant={detail.is_active ? 'danger' : 'outline'} isDisabled={isMutating}>{detail.is_active ? messages.disable : messages.enable}</Button>}
                title={detail.is_active ? messages.disableUser : messages.enableUser}
                description={formatMessage(detail.is_active ? messages.disableUserBody : messages.enableUserBody, { email: detail.email })}
                confirmLabel={detail.is_active ? messages.disableUser : messages.enableUser}
                cancelLabel={messages.cancel}
                confirmVariant={detail.is_active ? 'danger' : 'primary'}
                onConfirm={() => mutate(
                  () => api.setUserStatus(detail.id, !detail.is_active),
                  detail.is_active ? messages.userDisabled : messages.userEnabled,
                  messages.changeUserStatusError,
                )}
              />
            </Card.Content>
          </Card>
        </>
      ) : null}
    </section>
  )
}

function formatMessage(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template)
}

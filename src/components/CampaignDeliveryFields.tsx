import { displayAccountName } from '../lib/account-display'
import { Field, Select } from '@hallelujahhomechurch/ui'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-context'
import type { AdminUserSummary, Role } from '../lib/api'
import { normalizeAudienceType, type CampaignTarget, type NotificationTarget } from '../lib/campaign-contract'
import { useLocale } from '../preferences/locale-context'

type CampaignDeliveryFieldsProps<T extends CampaignTarget | NotificationTarget> = {
  value: T
  onChange: (value: T) => void
  canManageRoles: boolean
  canManageUsers: boolean
  allowBoth?: boolean
}

export function CampaignDeliveryFields<T extends CampaignTarget | NotificationTarget>({ value, onChange, canManageRoles, canManageUsers, allowBoth = false }: CampaignDeliveryFieldsProps<T>) {
  const { api } = useAuth()
  const { messages } = useLocale()
  const [roles, setRoles] = useState<Role[]>([])
  const [rolesLoading, setRolesLoading] = useState(false)
  const [users, setUsers] = useState<AdminUserSummary[]>([])
  const [selectedUsers, setSelectedUsers] = useState<Record<string, AdminUserSummary>>({})
  const [search, setSearch] = useState('')
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    if (value.audienceType !== 'role' || !canManageRoles) return
    let active = true
    const controller = new AbortController()
    setRolesLoading(true)
    setLoadError('')
    void api.listRoles(controller.signal)
      .then((result) => { if (active) setRoles(result) })
      .catch((error) => { if (active && !isAbortError(error)) setLoadError(messages.loadRolesError) })
      .finally(() => { if (active) setRolesLoading(false) })
    return () => { active = false; controller.abort() }
  }, [api, canManageRoles, messages.loadRolesError, value.audienceType])

  useEffect(() => {
    if (value.audienceType !== 'users' || !canManageUsers) return
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      setLoadError('')
      void api.listUsers({ page: 1, perPage: 100, search: search.trim(), signal: controller.signal })
        .then((result) => {
          setUsers(result.users)
          setSelectedUsers((current) => {
            const next = { ...current }
            result.users.forEach((user) => { next[user.id] = user })
            return next
          })
        })
        .catch((error) => { if (!isAbortError(error)) setLoadError(messages.loadUsersError) })
    }, 250)
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [api, canManageUsers, messages.loadUsersError, search, value.audienceType])

  const audiences = value.channel === 'email' || value.channel === 'both'
    ? [{ id: 'newsletter', label: messages.newsletterSubscribers }]
    : [{ id: 'all', label: messages.allPushSubscribers }]
  if (canManageRoles) audiences.push({ id: 'role', label: messages.roleAudience })
  if (canManageUsers) audiences.push({ id: 'users', label: messages.selectedUsers })
  if (!audiences.some((audience) => audience.id === value.audienceType)) {
    audiences.push({ id: value.audienceType, label: value.audienceType === 'role' ? messages.roleAudience : messages.selectedUsers })
  }
  const targetLocked = (value.audienceType === 'role' && !canManageRoles) || (value.audienceType === 'users' && !canManageUsers)

  return <>
    <Select
      label={messages.channel}
      items={[{ id: 'email', label: messages.emailChannel }, { id: 'web_push', label: messages.webPushChannel }, ...(allowBoth ? [{id: 'both', label: messages.bothChannels}] : [])]}
      isDisabled={targetLocked}
      selectedKey={value.channel}
      onSelectionChange={(channel) => onChange({ ...value, channel, audienceType: normalizeAudienceType(channel as NotificationTarget['channel'], value.audienceType) } as T)}
    />
    <Select
      label={messages.audience}
      items={audiences}
      isDisabled={targetLocked}
      selectedKey={value.audienceType}
      onSelectionChange={(audienceType) => onChange({ ...value, audienceType: audienceType as CampaignTarget['audienceType'], roleId: '', userIds: [] } as T)}
    />
    {value.audienceType === 'role' && canManageRoles ? <Select
      label={messages.roleAudience}
      placeholder={messages.selectRole}
      items={roles.map((role) => ({ id: role.id, label: role.name }))}
      isDisabled={rolesLoading || roles.length === 0}
      selectedKey={value.roleId || undefined}
      onSelectionChange={(roleId) => onChange({ ...value, roleId })}
    /> : value.audienceType === 'role' ? <Field isReadOnly label={messages.roleAudience} value={value.roleId} /> : null}
    {value.audienceType === 'users' ? <div className="campaign-user-picker">
      <section className="campaign-selected-users" aria-label={messages.selectedUsers}>
        <header>
          <strong>{messages.selectedUsers}</strong>
          <span>{value.userIds.length} / 500</span>
        </header>
        {value.userIds.length ? <div className="campaign-selected-user-list">
          {value.userIds.map((userId) => {
            const user = selectedUsers[userId]
            const label = user?.email ?? userId
            const name = user ? displayAccountName(user, messages.memberFallback) : ''
            return <div key={userId} className="campaign-selected-user">
              <span><strong>{label}</strong>{name ? <small>{name}</small> : null}</span>
              {canManageUsers ? <button type="button" aria-label={`${messages.remove} ${label}`} onClick={() => onChange({ ...value, userIds: value.userIds.filter((id) => id !== userId) })}>
                <X size={16} aria-hidden="true" />
              </button> : null}
            </div>
          })}
        </div> : <span className="campaign-user-empty">{messages.usersRequired}</span>}
      </section>
      {canManageUsers ? <><Field label={messages.searchUsers} placeholder={messages.searchUsersPlaceholder} value={search} onChange={setSearch} />
      <div className="campaign-user-results" aria-label={messages.userSearchResults}>
        {users.map((user) => {
          const checked = value.userIds.includes(user.id)
          return <label key={user.id} className="campaign-user-option">
            <input
              type="checkbox"
              checked={checked}
              disabled={!checked && value.userIds.length >= 500}
              onChange={(event) => {
                if (event.target.checked) setSelectedUsers((current) => ({ ...current, [user.id]: user }))
                onChange({ ...value, userIds: event.target.checked ? [...value.userIds, user.id] : value.userIds.filter((id) => id !== user.id) })
              }}
            />
            <span><strong>{user.email}</strong><small>{displayAccountName(user, messages.memberFallback)}</small></span>
          </label>
        })}
        {!users.length && !loadError ? <span className="campaign-user-empty">{messages.noUsers}</span> : null}
      </div></> : null}
    </div> : null}
    {loadError ? <p className="form-error" role="alert">{loadError}</p> : null}
  </>
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === 'AbortError'
}

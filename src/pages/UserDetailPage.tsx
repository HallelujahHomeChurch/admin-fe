import { displayAccountName } from '../lib/account-display'
import { AlertDialog, Button, Dialog, Field, StatusBadge, useToast } from '@hallelujahhomechurch/ui'
import { ArrowLeft, ExternalLink, Save } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission, hasPresenterCloudAccess } from '../lib/access-control'
import { ApiError, type AdminUserDetail, type Permission, type Role } from '../lib/api'
import { legacyWebUIAdmin, permissionLabel, roleDescription, roleLabel, webUIBindings, webUIUse } from '../lib/rbac-catalog'
import { PresenterCloudApi, type PresenterCloudQuota } from '../lib/presenter-cloud-api'
import { useUnsavedChanges } from '../lib/use-unsaved-changes'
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

function explicitAIRoleIDs(roles: readonly Role[]) {
  return new Set(roles.filter(role => role.name === 'admin' || role.permissions?.some(p => webUIBindings.has(p.code))).map(role => role.id))
}

// On partial failure, display persisted AI grants without discarding unrelated edits.
function reconcileGrants(draft: Set<string>, saved: Set<string>, protectedKeys: Set<string>) {
  const next = new Set(draft)
  for (const key of protectedKeys) {
    if (saved.has(key)) next.add(key)
    else next.delete(key)
  }
  return next
}

export function UserDetailPage() {
  const { userId = '' } = useParams()
  return <UserAccessEditor key={userId} userId={userId} />
}

function UserAccessEditor({ userId }: { userId: string }) {
  const { api, operationsApi, profile, getAccessToken, refreshAccessToken } = useAuth()
  const { messages } = useLocale()
  const errorMessages = useRef(messages)
  errorMessages.current = messages
  const toast = useToast()
  const [detail, setDetail] = useState<AdminUserDetail | null>(null)
  const [accessSaveUncertain, setAccessSaveUncertain] = useState(false)
  const [accessTab, setAccessTab] = useState<'roles' | 'permissions'>('roles')
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(new Set())
  const [roles, setRoles] = useState<Role[]>([])
  const [selectedRoleIDs, setSelectedRoleIDs] = useState<Set<string>>(new Set())
  const [isLoading, setLoading] = useState(true)
  const [isMutating, setMutating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [confirmationEmail, setConfirmationEmail] = useState('')
  const [cloudQuota, setCloudQuota] = useState<PresenterCloudQuota | null>(null)
  const [quotaGiB, setQuotaGiB] = useState('')
  const [quotaError, setQuotaError] = useState<string | null>(null)
  const [memberId, setMemberId] = useState<string | null>(null)
  const [memberCertification, setMemberCertification] = useState<'checking' | 'verified' | 'not-certified' | 'unavailable'>('checking')
  const cloudApi = useMemo(() => new PresenterCloudApi({ baseUrl: window.location.origin, getAccessToken, refreshAccessToken }), [getAccessToken, refreshAccessToken])

  const refresh = useCallback(async (signal?: AbortSignal, preserveQuotaDraft = false, preserveAccessDraft = false) => {
    if (!userId) return
    const [nextDetail, nextRoles, nextPermissions] = await Promise.all([
      api.getUser(userId, signal),
      api.listRoles(signal),
      api.listPermissions(),
    ])
    signal?.throwIfAborted()
    const cloudEnabled = hasPresenterCloudAccess(nextDetail.effective_permissions ?? [])
    const nextQuota = cloudEnabled ? await cloudApi.getUserQuota(userId, signal).catch((error) => {
        if (isAbortError(error)) throw error
        return null
      }) : null
    signal?.throwIfAborted()
    setDetail(nextDetail)
    setRoles(nextRoles)
    setPermissions(nextPermissions.filter(p => p.code !== 'cms:staff-assistant:use' && p.code !== legacyWebUIAdmin))
    const savedPermissions = new Set(nextDetail.direct_permissions ?? [])
    const savedRoles = new Set(nextRoles.filter((role) => nextDetail.roles.includes(role.name)).map((role) => role.id))
    const aiRoles = explicitAIRoleIDs(nextRoles)
    setSelectedPermissions(draft => preserveAccessDraft ? reconcileGrants(draft, savedPermissions, webUIBindings) : savedPermissions)
    setSelectedRoleIDs(draft => preserveAccessDraft ? reconcileGrants(draft, savedRoles, aiRoles) : savedRoles)
    setAccessSaveUncertain(false)
    setCloudQuota(nextQuota)
    if (!preserveQuotaDraft) setQuotaGiB(nextQuota ? String((nextQuota.overrideBytes ?? nextQuota.quotaBytes) / 1024 ** 3) : '')
    setQuotaError(cloudEnabled && !nextQuota ? errorMessages.current.loadCloudQuotaError : null)
  }, [api, cloudApi, userId])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void refresh(controller.signal)
      .catch((nextError) => {
        if (!isAbortError(nextError)) setError(errorMessages.current.loadUserDetailsError)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [refresh])

  useEffect(() => {
    setMemberId(null)
    if (!detail) { setMemberCertification('checking'); return }
    if (!detail.is_active || !detail.is_email_verified) { setMemberCertification('not-certified'); return }
    const controller = new AbortController()
    setMemberCertification('checking')
    void operationsApi.listMembers({ accountUserId: detail.id, status: 'active', signal: controller.signal })
      .then((members) => {
        if (controller.signal.aborted) return
        setMemberId(members[0]?.id ?? null)
        setMemberCertification(members.length ? 'verified' : 'not-certified')
      })
      .catch(() => { if (!controller.signal.aborted) setMemberCertification('unavailable') })
    return () => controller.abort()
  }, [detail, operationsApi])

  const originalRoleIDs = useMemo(
    () => new Set(roles.filter((role) => detail?.roles.includes(role.name)).map((role) => role.id)),
    [detail?.roles, roles],
  )
  const addedRoleIDs = [...selectedRoleIDs].filter((id) => !originalRoleIDs.has(id))
  const removedRoleIDs = [...originalRoleIDs].filter((id) => !selectedRoleIDs.has(id))
  const rolesChanged = addedRoleIDs.length > 0 || removedRoleIDs.length > 0
  const originalPermissions = new Set(detail?.direct_permissions ?? [])
  const effectivePermissions = detail?.effective_permissions?.filter(code => code !== 'cms:staff-assistant:use' && code !== legacyWebUIAdmin) ?? []
  const inheritedPermissions = new Set(roles.filter((role) => detail?.roles.includes(role.name)).flatMap((role) => role.permissions?.map(({ code }) => code) ?? []))
  const addedPermissions = [...selectedPermissions].filter((code) => !originalPermissions.has(code))
  const removedPermissions = [...originalPermissions].filter((code) => !selectedPermissions.has(code))
  const accessChanged = rolesChanged || addedPermissions.length > 0 || removedPermissions.length > 0
  const quotaChanged = cloudQuota !== null && quotaGiB !== String((cloudQuota.overrideBytes ?? cloudQuota.quotaBytes) / 1024 ** 3)
  const { dialog, confirmDiscard } = useUnsavedChanges(accessChanged || quotaChanged || accessSaveUncertain)
  const canGrantPermission = (code: string) => code !== legacyWebUIAdmin && hasPermission(profile, code)
  function canChangeRole(role: Role) {
    if (role.name === 'admin') return profile?.roles?.includes('admin') === true && hasPermission(profile, '*')
    return originalRoleIDs.has(role.id) || hasPermission(profile, '*') ||
      (role.permissions !== undefined && role.permissions.every(({ code }) => hasPermission(profile, code)))
  }
  const roleChangeBlocked = [...addedRoleIDs, ...removedRoleIDs].some(id => !roles.some(role => role.id === id && canChangeRole(role)))
  const displayName = displayAccountName(detail, messages.memberFallback)
  const canManageUsers = hasPermission(profile, 'users:manage')
  const deletionReserved = Boolean(detail?.deletionStatus)
  const deletionFailed = detail?.deletionStatus === 'processing_failed'
  const canDeleteUser = canManageUsers && detail?.id !== profile?.id && (!deletionReserved || deletionFailed)
  const accountStateNote = deletionFailed
    ? formatMessage(messages.deletionFailed, { code: detail.lastErrorCode ?? messages.unknownErrorCode })
    : deletionReserved
    ? formatMessage(messages.deletionProcessingHelp, { date: formatDateTime(detail?.finalizeAfter) })
    : detail?.is_active ? messages.activeAccountHelp : messages.inactiveAccountHelp

  async function mutate(action: () => Promise<unknown>, successMessage: string, failureMessage: string, preserveQuotaDraft = false, reconcileAccessOnFailure = false) {
    setMutating(true)
    setError(null)
    try {
      await action()
      await refresh(undefined, preserveQuotaDraft)
      setMessage(successMessage)
    } catch {
      if (reconcileAccessOnFailure) {
        setAccessSaveUncertain(true)
        try { await refresh(undefined, true, true) } catch { /* Keep the guard until persisted access can be verified. */ }
      }
      setError(failureMessage)
    } finally {
      setMutating(false)
    }
  }

  async function saveAccess() {
    if (!detail || !accessChanged || roleChangeBlocked || accessSaveUncertain || !canManageUsers || deletionReserved) return
    await mutate(async () => {
      if (addedPermissions.some((code) => !canGrantPermission(code))) throw new Error('permission-denied')
      // Revoke explicit AI access first, but preserve ordinary roles until assignment succeeds.
      const aiRoles = explicitAIRoleIDs(roles)
      const removedAIRoleIDs = removedRoleIDs.filter(id => aiRoles.has(id))
      const removedOtherRoleIDs = removedRoleIDs.filter(id => !aiRoles.has(id))
      const aiRevocations = removedPermissions.filter(code => webUIBindings.has(code))
      const otherRevocations = removedPermissions.filter(code => !webUIBindings.has(code))
      if (aiRevocations.length) await api.removeDirectPermissionsFromUser(detail.id, aiRevocations)
      if (removedAIRoleIDs.length) await api.removeRolesFromUser(detail.id, removedAIRoleIDs)
      if (addedRoleIDs.length) await api.assignRolesToUser(detail.id, addedRoleIDs)
      if (removedOtherRoleIDs.length) await api.removeRolesFromUser(detail.id, removedOtherRoleIDs)
      if (addedPermissions.length) await api.addDirectPermissionsToUser(detail.id, addedPermissions)
      if (otherRevocations.length) await api.removeDirectPermissionsFromUser(detail.id, otherRevocations)
    }, messages.userAccessUpdated, messages.updateUserAccessError, quotaChanged, true)
  }

  async function saveCloudQuota(value: number | null) {
    if (!detail || !canManageUsers || deletionReserved) return
    setMutating(true)
    setQuotaError(null)
    try {
      const next = await cloudApi.setUserQuota(detail.id, value)
      setCloudQuota(next)
      setQuotaGiB(String((next.overrideBytes ?? next.quotaBytes) / 1024 ** 3))
      setMessage(messages.cloudQuotaUpdated)
    } catch {
      setQuotaError(messages.saveCloudQuotaError)
    } finally {
      setMutating(false)
    }
  }

  function togglePermission(code: string) {
    if (!canManageUsers || deletionReserved || isMutating || (!originalPermissions.has(code) && !canGrantPermission(code))) return
    setSelectedPermissions((current) => {
      const next = new Set(current)
      if (next.has(code)) next.delete(code)
      else next.add(code)
      return next
    })
  }

  function toggleRole(roleID: string) {
    if (!canManageUsers || deletionReserved || isMutating || !roles.some((role) => role.id === roleID && canChangeRole(role))) return
    setSelectedRoleIDs((current) => {
      const next = new Set(current)
      if (next.has(roleID)) next.delete(roleID)
      else next.add(roleID)
      return next
    })
  }

  async function deleteAccount(close: () => void) {
    if (!detail || !canDeleteUser || confirmationEmail !== detail.email) return
    setMutating(true)
    setError(null)
    try {
      await api.deleteUser(detail.id, confirmationEmail)
      close()
      setConfirmationEmail('')
      await refresh()
      toast.add({ message: messages.deletionScheduled, tone: 'success' })
    } catch (nextError) {
      const key = nextError instanceof ApiError ? nextError.code : undefined
      setError({
        ACC_ACCOUNT_DELETE_SELF: messages.deleteAccountSelfError,
        ACC_ACCOUNT_DELETE_ACTIVE: messages.deleteAccountActiveError,
        ACC_ACCOUNT_DELETE_EMAIL_MISMATCH: messages.deleteAccountEmailError,
        ACC_ACCOUNT_DELETE_GRACE: messages.deleteAccountGraceError,
        ACC_ACCOUNT_DELETE_OWNER_INCOMPLETE: messages.deleteAccountCleanupError,
		ACC_RBAC_LAST_ADMIN_REQUIRED: messages.deleteAccountLastAdminError,
      }[key ?? ''] ?? messages.deleteAccountError)
    } finally {
      setMutating(false)
    }
  }

  return (
    <section className="page-stack user-settings-page">
      {dialog}
      <header className="editor-page-header user-settings-header">
        <Link aria-label={messages.back} className="hhc-button hhc-button--ghost hhc-button--md mobile-icon-action" to="/users"><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Link>
        <div className="editor-title-group"><h1>{displayName}</h1></div>
        {canManageUsers ? <div className="editor-header-actions"><Button aria-label={messages.save} className="mobile-icon-action" isDisabled={isMutating || deletionReserved || accessSaveUncertain || roleChangeBlocked || !accessChanged} onPress={() => void saveAccess()}><Save size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.save}</span></Button></div> : null}
      </header>

      {message ? <p className="notice">{message}</p> : null}
      {error ? <div className="error-notice" role="alert">{error}{accessSaveUncertain ? <Button variant="outline" isDisabled={isMutating} onPress={() => void refresh(undefined, true, true).catch(() => setError(messages.updateUserAccessError))}>{messages.retry}</Button> : null}</div> : null}
      {detail?.deletionStatus === 'retrying' ? <p className="error-notice" role="alert">{formatMessage(messages.deletionRetrying, { code: detail.lastErrorCode ?? messages.unknownErrorCode })}</p> : null}
      {deletionFailed ? <p className="error-notice" role="alert">{formatMessage(messages.deletionFailed, { code: detail.lastErrorCode ?? messages.unknownErrorCode })}</p> : null}
      {isLoading ? <p className="muted-copy">{messages.loadingUserDetails}</p> : null}

      {!isLoading && detail ? (
        <div className="user-settings">
          <section className="user-settings-section" aria-labelledby="account-information-title">
            <header><h2 id="account-information-title">{messages.accountInformation}</h2></header>
            <dl className="settings-rows">
              <div><dt>{messages.email}</dt><dd>{detail.email}</dd></div>
              <div><dt>{messages.name}</dt><dd>{displayAccountName(detail, messages.memberFallback)}</dd></div>
              <div><dt>{messages.emailVerification}</dt><dd><StatusBadge tone={detail.is_email_verified ? 'success' : 'warning'}>{detail.is_email_verified ? messages.verified : messages.notVerified}</StatusBadge></dd></div>
              <div><dt>{messages.membershipCertification}</dt><dd className="membership-certification"><StatusBadge tone={memberCertification === 'verified' ? 'success' : memberCertification === 'unavailable' ? 'warning' : 'neutral'}>{memberCertification === 'verified' ? messages.verifiedMember : memberCertification === 'not-certified' ? messages.notCertifiedMember : memberCertification === 'unavailable' ? messages.memberVerificationUnavailable : messages.loading}</StatusBadge>{memberId ? <Link aria-label={messages.manageMembership} title={messages.manageMembership} className="hhc-button hhc-button--outline hhc-button--sm membership-icon-action" to={`/memberships/${encodeURIComponent(memberId)}?returnTo=${encodeURIComponent(`/users/${detail.id}`)}`}><ExternalLink size={16} aria-hidden="true" /></Link> : null}</dd></div>
            </dl>
          </section>

          <section className="user-settings-section" aria-labelledby="sign-in-methods-title">
            <header><h2 id="sign-in-methods-title">{messages.signInMethods}</h2></header>
            <dl className="settings-rows">
              <div><dt>{messages.password}</dt><dd><StatusBadge tone={detail.has_password ? 'success' : 'neutral'}>{detail.has_password ? messages.configured : messages.notConfigured}</StatusBadge></dd></div>
              <div><dt>{messages.linkedAccounts}</dt><dd>{detail.linked_identities.length ? detail.linked_identities.map((identity) => providerLabel(identity.provider)).join(', ') : messages.none}</dd></div>
              <div><dt>{messages.mfa}</dt><dd><StatusBadge tone={detail.mfa.enabled ? 'success' : 'warning'}>{detail.mfa.enabled ? detail.mfa.methods.map((method) => method.type === 'totp' ? messages.authenticatorApp : method.type).join(', ') : messages.off}</StatusBadge></dd></div>
            </dl>
          </section>

          <section className="user-settings-section user-settings-section--wide" aria-label={messages.roles + ' / ' + messages.directPermissions}>
            <header>
              <div className="user-access-tabs" role="tablist" aria-label={messages.roles + ' / ' + messages.directPermissions}>
                {(['roles', 'permissions'] as const).map((tab) => <button
                  key={tab} type="button" role="tab" id={`user-access-${tab}`} aria-selected={accessTab === tab}
                  aria-controls={`user-access-${tab}-panel`} tabIndex={accessTab === tab ? 0 : -1}
                  onClick={() => setAccessTab(tab)}
                  onKeyDown={(event) => {
                    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
                    event.preventDefault()
                    const next = event.key === 'Home' ? 'roles' : event.key === 'End' ? 'permissions' : tab === 'roles' ? 'permissions' : 'roles'
                    setAccessTab(next)
                    document.getElementById(`user-access-${next}`)?.focus()
                  }}
                >{tab === 'roles' ? messages.roles : messages.directPermissions}</button>)}
              </div>
            </header>
            <p className="muted-copy">{messages.privateChatAdminHelp} {messages.privateChatShareHelp}</p>
            <div role="tabpanel" id="user-access-roles-panel" aria-labelledby="user-access-roles" hidden={accessTab !== 'roles'}>
              <div className="role-options">
                {roles.map((role) => {
                  const description = roleDescription(messages, role.name, role.description)
                  return <label key={role.id} className="role-option">
                    <input type="checkbox" checked={selectedRoleIDs.has(role.id)} disabled={isMutating || !canManageUsers || deletionReserved || !canChangeRole(role)} onChange={() => toggleRole(role.id)} />
                    <span><strong>{roleLabel(messages, role.name)}</strong>{description ? <small>{description}</small> : null}
                      {role.name === 'admin' ? <small>{messages.privateChatGlobalAdmin}</small> :
                        role.permissions?.some(p => p.code === webUIUse) ? <small>{messages.permissionPrivateChat}</small> : null}
                      {role.permissions?.some(p => p.code === legacyWebUIAdmin) ? <small>{messages.permissionPrivateChatAdmin}</small> : null}
                    </span>
                  </label>
                })}
              </div>
            </div>
            <div role="tabpanel" id="user-access-permissions-panel" aria-labelledby="user-access-permissions" hidden={accessTab !== 'permissions'}>
              <div className="role-options">
                {[...new Set([...permissions.map(({ code }) => code), ...originalPermissions])].filter(code => code !== 'cms:staff-assistant:use').map((code) => <label key={code} className="role-option">
                  <input type="checkbox" checked={selectedPermissions.has(code)} disabled={isMutating || !canManageUsers || deletionReserved || (!originalPermissions.has(code) && !canGrantPermission(code))} onChange={() => togglePermission(code)} />
                  <span><strong>{permissionLabel(messages, code)}</strong></span>
                </label>)}
              </div>
            </div>
          </section>

          <section className="user-settings-section user-settings-section--wide" aria-labelledby="effective-permissions-title">
            <header><div><h2 id="effective-permissions-title">{messages.effectivePermissions}</h2></div></header>
            {detail.roles.includes('admin') ? <p>{messages.privateChatGlobalAdmin}</p> : null}
            <div className="permission-list">{effectivePermissions.length ? effectivePermissions.map((code) => <span key={code}>{permissionLabel(messages, code)} <small>({originalPermissions.has(code) ? inheritedPermissions.has(code) || (!webUIBindings.has(code) && inheritedPermissions.has('*')) ? `${messages.roles} + ${messages.directPermissions}` : messages.directPermissions : messages.roles})</small></span>) : <span>{messages.none}</span>}</div>
          </section>

          {hasPresenterCloudAccess(detail.effective_permissions ?? []) ? <section className="user-settings-section user-settings-section--wide" aria-labelledby="presenter-cloud-title">
            <header><div><h2 id="presenter-cloud-title">{messages.presenterCloudStorage}</h2><p>{messages.presenterCloudStorageHelp}</p></div></header>
            {cloudQuota ? <>
              <dl className="settings-rows">
                <div><dt>{messages.cloudStorageUsed}</dt><dd>{formatBytes(cloudQuota.usedBytes)} / {formatBytes(cloudQuota.quotaBytes)}</dd></div>
                <div><dt>{messages.cloudQuotaSource}</dt><dd>{cloudQuota.overrideBytes === null ? messages.defaultCloudQuota : messages.overriddenCloudQuota}</dd></div>
              </dl>
              {canManageUsers ? <div className="operations-form-grid">
                <Field label={messages.cloudQuotaOverrideGiB} type="number" value={quotaGiB} onChange={setQuotaGiB} />
                <div className="modal-actions">
                  <Button variant="secondary" isDisabled={isMutating || deletionReserved || cloudQuota.overrideBytes === null} onPress={() => confirmDiscard(() => void saveCloudQuota(null), quotaChanged)}>{messages.useDefaultCloudQuota}</Button>
                  <Button isDisabled={isMutating || deletionReserved || !validGiB(quotaGiB)} onPress={() => void saveCloudQuota(Number(quotaGiB) * 1024 ** 3)}>{messages.saveCloudQuota}</Button>
                </div>
              </div> : null}
            </> : null}
            {quotaError ? <p className="error-notice" role="alert">{quotaError}</p> : null}
          </section> : null}

          <section className="user-settings-danger" aria-labelledby="account-state-title">
            <div><h2 id="account-state-title">{messages.accountState}</h2><p>{accountStateNote}</p></div>
            {canManageUsers ? <div className="user-settings-danger-actions"><AlertDialog trigger={<Button variant={detail.is_active ? 'danger' : 'outline'} isDisabled={isMutating || deletionReserved}>{detail.is_active ? messages.disable : messages.enable}</Button>} title={detail.is_active ? messages.disableUser : messages.enableUser} description={formatMessage(detail.is_active ? messages.disableUserBody : messages.enableUserBody, { email: detail.email })} confirmLabel={detail.is_active ? messages.disableUser : messages.enableUser} cancelLabel={messages.cancel} confirmVariant={detail.is_active ? 'danger' : 'primary'} onConfirm={() => confirmDiscard(() => void mutate(() => api.setUserStatus(detail.id, !detail.is_active), detail.is_active ? messages.userDisabled : messages.userEnabled, messages.changeUserStatusError))} />
            {canDeleteUser ? <Dialog
              trigger={<Button variant="danger" isDisabled={isMutating}>{deletionFailed ? messages.retryForceDeletion : messages.permanentlyDeleteAccount}</Button>}
              title={deletionFailed ? messages.retryForceDeletion : messages.permanentlyDeleteAccount}
              isDismissable={false}
              onOpenChange={(open) => { if (!open) setConfirmationEmail('') }}
            >
              {(close) => <div className="user-delete-confirmation">
                <p>{messages.deleteAccountConsequences}</p>
                <Field label={formatMessage(messages.typeEmailToConfirm, { email: detail.email })} value={confirmationEmail} onChange={setConfirmationEmail} autoComplete="off" />
                <div className="hhc-dialog__actions">
                  <Button variant="secondary" isDisabled={isMutating} onPress={close}>{messages.cancel}</Button>
                  <Button variant="danger" isDisabled={isMutating || confirmationEmail !== detail.email} onPress={() => confirmDiscard(() => void deleteAccount(close))}>{messages.permanentlyDelete}</Button>
                </div>
              </div>}
            </Dialog> : null}</div> : null}
          </section>
        </div>
      ) : null}
    </section>
  )
}

function formatMessage(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template)
}

function formatDateTime(value?: string) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function validGiB(value: string) {
  const gib = Number(value)
  return Number.isSafeInteger(gib) && gib > 0 && Number.isSafeInteger(gib * 1024 ** 3)
}

function formatBytes(bytes: number) {
  const units = ['B', 'KiB', 'MiB', 'GiB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} ${units[unit]}`
}

import { AlertDialog, Button, Dialog, Field, StatusBadge, useToast } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Save } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission, hasPresenterCloudAccess } from '../lib/access-control'
import { ApiError, type AdminUserDetail, type Role } from '../lib/api'
import { permissionLabel, roleDescription, roleLabel } from '../lib/rbac-catalog'
import { PresenterCloudApi, type PresenterCloudQuota } from '../lib/presenter-cloud-api'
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
  const { api, operationsApi, profile, getAccessToken, refreshAccessToken } = useAuth()
  const { messages } = useLocale()
  const toast = useToast()
  const [detail, setDetail] = useState<AdminUserDetail | null>(null)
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

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!userId) return
    const [nextDetail, nextRoles] = await Promise.all([
      api.getUser(userId, signal),
      api.listRoles(),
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
    setSelectedRoleIDs(new Set(nextRoles.filter((role) => nextDetail.roles.includes(role.name)).map((role) => role.id)))
    setCloudQuota(nextQuota)
    setQuotaGiB(nextQuota ? String((nextQuota.overrideBytes ?? nextQuota.quotaBytes) / 1024 ** 3) : '')
    setQuotaError(cloudEnabled && !nextQuota ? messages.loadCloudQuotaError : null)
  }, [api, cloudApi, messages.loadCloudQuotaError, userId])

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
  }, [detail?.id, detail?.is_active, detail?.is_email_verified, operationsApi])

  const originalRoleIDs = useMemo(
    () => new Set(roles.filter((role) => detail?.roles.includes(role.name)).map((role) => role.id)),
    [detail?.roles, roles],
  )
  const addedRoleIDs = [...selectedRoleIDs].filter((id) => !originalRoleIDs.has(id))
  const removedRoleIDs = [...originalRoleIDs].filter((id) => !selectedRoleIDs.has(id))
  const rolesChanged = addedRoleIDs.length > 0 || removedRoleIDs.length > 0
  const displayName = [detail?.first_name, detail?.last_name].filter(Boolean).join(' ') || detail?.email || messages.loadingUserDetails
  const canManageUsers = hasPermission(profile, 'users:manage')
  const deletionReserved = Boolean(detail?.deletionStatus)
  const deletionFailed = detail?.deletionStatus === 'processing_failed'
  const canDeleteUser = canManageUsers && detail?.id !== profile?.id && (!deletionReserved || deletionFailed)
  const accountStateNote = deletionFailed
    ? formatMessage(messages.deletionFailed, { code: detail.lastErrorCode ?? messages.unknownErrorCode })
    : deletionReserved
    ? formatMessage(messages.deletionProcessingHelp, { date: formatDateTime(detail?.finalizeAfter) })
    : detail?.is_active ? messages.activeAccountHelp : messages.inactiveAccountHelp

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

  async function saveRoles() {
    if (!detail || !rolesChanged || !canManageUsers || deletionReserved) return
    await mutate(async () => {
      if (addedRoleIDs.length) await api.assignRolesToUser(detail.id, addedRoleIDs)
      if (removedRoleIDs.length) await api.removeRolesFromUser(detail.id, removedRoleIDs)
    }, messages.userRolesUpdated, messages.updateUserRoleError)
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

  function toggleRole(roleID: string) {
    if (!canManageUsers || deletionReserved) return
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
      <header className="editor-page-header user-settings-header">
        <Link aria-label={messages.back} className="hhc-button hhc-button--ghost hhc-button--md mobile-icon-action" to="/users"><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Link>
        <div className="editor-title-group"><h1>{displayName}</h1></div>
        {canManageUsers ? <div className="editor-header-actions"><Button aria-label={messages.saveRoleChanges} className="mobile-icon-action" isDisabled={isMutating || deletionReserved || !rolesChanged} onPress={() => void saveRoles()}><Save size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.save}</span></Button></div> : null}
      </header>

      {message ? <p className="notice">{message}</p> : null}
      {error ? <p className="error-notice" role="alert">{error}</p> : null}
      {detail?.deletionStatus === 'retrying' ? <p className="error-notice" role="alert">{formatMessage(messages.deletionRetrying, { code: detail.lastErrorCode ?? messages.unknownErrorCode })}</p> : null}
      {deletionFailed ? <p className="error-notice" role="alert">{formatMessage(messages.deletionFailed, { code: detail.lastErrorCode ?? messages.unknownErrorCode })}</p> : null}
      {isLoading ? <p className="muted-copy">{messages.loadingUserDetails}</p> : null}

      {!isLoading && detail ? (
        <div className="user-settings">
          <section className="user-settings-section" aria-labelledby="account-information-title">
            <header><h2 id="account-information-title">{messages.accountInformation}</h2></header>
            <dl className="settings-rows">
              <div><dt>{messages.email}</dt><dd>{detail.email}</dd></div>
              <div><dt>{messages.name}</dt><dd>{[detail.first_name, detail.last_name].filter(Boolean).join(' ')}</dd></div>
              <div><dt>{messages.emailVerification}</dt><dd><StatusBadge tone={detail.is_email_verified ? 'success' : 'warning'}>{detail.is_email_verified ? messages.verified : messages.notVerified}</StatusBadge></dd></div>
              <div><dt>{messages.membershipCertification}</dt><dd className="membership-certification"><StatusBadge tone={memberCertification === 'verified' ? 'success' : memberCertification === 'unavailable' ? 'warning' : 'neutral'}>{memberCertification === 'verified' ? messages.verifiedMember : memberCertification === 'not-certified' ? messages.notCertifiedMember : memberCertification === 'unavailable' ? messages.memberVerificationUnavailable : messages.loading}</StatusBadge>{memberId ? <Link className="hhc-button hhc-button--outline hhc-button--sm" to={`/memberships/${encodeURIComponent(memberId)}?returnTo=${encodeURIComponent(`/users/${detail.id}`)}`}>{messages.manageMembership}</Link> : null}</dd></div>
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

          <section className="user-settings-section user-settings-section--wide" aria-labelledby="roles-title">
            <header>
              <div><h2 id="roles-title">{messages.roles}</h2><p>{messages.roleAssignmentHelp}</p></div>
            </header>
            <div className="role-options">
              {roles.map((role) => {
                const description = roleDescription(messages, role.name, role.description)
                return <label key={role.id} className="role-option">
                  <input type="checkbox" checked={selectedRoleIDs.has(role.id)} disabled={isMutating || !canManageUsers || deletionReserved} onChange={() => toggleRole(role.id)} />
                  <span><strong>{roleLabel(messages, role.name)}</strong>{description ? <small>{description}</small> : null}</span>
                </label>
              })}
            </div>
          </section>

          <section className="user-settings-section user-settings-section--wide" aria-labelledby="effective-permissions-title">
            <header><div><h2 id="effective-permissions-title">{messages.effectivePermissions}</h2><p>{messages.inheritedPermissionsHelp}</p></div></header>
            <div className="permission-list">{detail.effective_permissions?.length ? detail.effective_permissions.map((code) => <span key={code}>{permissionLabel(messages, code)}</span>) : <span>{messages.none}</span>}</div>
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
                  <Button variant="secondary" isDisabled={isMutating || deletionReserved || cloudQuota.overrideBytes === null} onPress={() => void saveCloudQuota(null)}>{messages.useDefaultCloudQuota}</Button>
                  <Button isDisabled={isMutating || deletionReserved || !validGiB(quotaGiB)} onPress={() => void saveCloudQuota(Number(quotaGiB) * 1024 ** 3)}>{messages.saveCloudQuota}</Button>
                </div>
              </div> : null}
            </> : null}
            {quotaError ? <p className="error-notice" role="alert">{quotaError}</p> : null}
          </section> : null}

          <section className="user-settings-danger" aria-labelledby="account-state-title">
            <div><h2 id="account-state-title">{messages.accountState}</h2><p>{accountStateNote}</p></div>
            {canManageUsers ? <div className="user-settings-danger-actions"><AlertDialog trigger={<Button variant={detail.is_active ? 'danger' : 'outline'} isDisabled={isMutating || deletionReserved}>{detail.is_active ? messages.disable : messages.enable}</Button>} title={detail.is_active ? messages.disableUser : messages.enableUser} description={formatMessage(detail.is_active ? messages.disableUserBody : messages.enableUserBody, { email: detail.email })} confirmLabel={detail.is_active ? messages.disableUser : messages.enableUser} cancelLabel={messages.cancel} confirmVariant={detail.is_active ? 'danger' : 'primary'} onConfirm={() => mutate(() => api.setUserStatus(detail.id, !detail.is_active), detail.is_active ? messages.userDisabled : messages.userEnabled, messages.changeUserStatusError)} />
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
                  <Button variant="danger" isDisabled={isMutating || confirmationEmail !== detail.email} onPress={() => void deleteAccount(close)}>{messages.permanentlyDelete}</Button>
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

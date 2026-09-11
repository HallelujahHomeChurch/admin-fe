import { AlertDialog, Button, Dialog, Field, IconButton, StatusBadge, Switch, useToast } from '@hallelujahhomechurch/ui'
import { canAccessAdmin } from '@hallelujahhomechurch/account-client'
import { ArrowLeft, Save, Star } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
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

const alternateBulletinAccessCopy = {
  'zh-Hant': '此帳號另有週報閱讀權限；關閉認證會員後仍可存取。',
  'zh-Hans': '此帐号另有周报阅读权限；关闭认证会员后仍可访问。',
  en: 'This account has bulletin access from another grant and will keep access when verified membership is off.',
  ja: 'このアカウントには別の週報閲覧権限があり、認証会員をオフにしてもアクセスできます。',
  ko: '이 계정은 다른 주보 읽기 권한이 있어 인증 교인을 꺼도 계속 접근할 수 있습니다.',
} as const

const adminBulletinAccessCopy = {
  'zh-Hant': '此帳號的管理中心權限已自動包含認證會員資格。',
  'zh-Hans': '此帐号的管理中心权限已自动包含认证会员资格。',
  en: 'Admin Console access automatically includes verified membership.',
  ja: '管理画面へのアクセス権により認証会員資格が自動的に付与されます。',
  ko: '관리자 콘솔 접근 권한에 인증 교인 자격이 자동으로 포함됩니다.',
} as const

export function UserDetailPage() {
  const { userId } = useParams()
  const navigate = useNavigate()
  const { api, profile, getAccessToken, refreshAccessToken } = useAuth()
  const { locale, messages } = useLocale()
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
  const cloudApi = useMemo(() => new PresenterCloudApi({ baseUrl: window.location.origin, getAccessToken, refreshAccessToken }), [getAccessToken, refreshAccessToken])

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!userId) return
    const [nextDetail, nextRoles, nextQuota] = await Promise.all([
      api.getUser(userId, signal),
      api.listRoles(),
      cloudApi.getUserQuota(userId, signal).catch((error) => {
        if (isAbortError(error)) throw error
        return null
      }),
    ])
    signal?.throwIfAborted()
    setDetail(nextDetail)
    setRoles(nextRoles)
    setSelectedRoleIDs(new Set(nextRoles.filter((role) => nextDetail.roles.includes(role.name)).map((role) => role.id)))
    setCloudQuota(nextQuota)
    setQuotaGiB(nextQuota ? String((nextQuota.overrideBytes ?? nextQuota.quotaBytes) / 1024 ** 3) : '')
    setQuotaError(nextQuota ? null : messages.loadCloudQuotaError)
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

  const originalRoleIDs = useMemo(
    () => new Set(roles.filter((role) => detail?.roles.includes(role.name)).map((role) => role.id)),
    [detail?.roles, roles],
  )
  const addedRoleIDs = [...selectedRoleIDs].filter((id) => !originalRoleIDs.has(id))
  const removedRoleIDs = [...originalRoleIDs].filter((id) => !selectedRoleIDs.has(id))
  const rolesChanged = addedRoleIDs.length > 0 || removedRoleIDs.length > 0
  const verifiedMemberRole = roles.find((role) => role.name === 'verified_member')
  const selectedPermissions = new Set([
    ...(detail?.direct_permissions ?? []),
    ...roles.filter((role) => selectedRoleIDs.has(role.id)).flatMap((role) => role.permissions?.map((permission) => permission.code) ?? []),
  ])
  const hasDerivedAdminMembership = Boolean(detail?.is_active && detail.is_email_verified && (canAccessAdmin([...selectedPermissions]) || selectedPermissions.has('presenter:line:manage')))
  const hasEffectiveVerifiedMembership = Boolean(detail?.is_active && detail.is_email_verified && (selectedRoleIDs.has(verifiedMemberRole?.id ?? '') || hasDerivedAdminMembership))
  const hasAlternateBulletinAccess = Boolean(
    detail?.direct_permissions.some((permission) => permission === '*' || permission === 'bulletin:read')
    || roles.some((role) => role.name !== 'verified_member' && selectedRoleIDs.has(role.id) && role.permissions?.some((permission) => permission.code === '*' || permission.code === 'bulletin:read')),
  )
  const displayName = [detail?.first_name, detail?.last_name].filter(Boolean).join(' ') || detail?.email || messages.loadingUserDetails
  const canManageUsers = hasPermission(profile, 'users:manage')
  const canDeleteUser = canManageUsers && detail?.id !== profile?.id
  const deletionEligible = Boolean(detail && !detail.is_active && detail.deletion_eligible_at && new Date(detail.deletion_eligible_at).getTime() <= Date.now())
  const accountStateNote = detail?.is_active ? messages.activeAccountHelp : [messages.inactiveAccountHelp, detail?.deletion_eligible_at && !deletionEligible ? formatMessage(messages.deleteAccountAvailableAt, { date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(detail.deletion_eligible_at)) }) : messages.deleteAccountConsequences].join(' ')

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
    if (!detail || !rolesChanged || !canManageUsers) return
    await mutate(async () => {
      if (addedRoleIDs.length) await api.assignRolesToUser(detail.id, addedRoleIDs)
      if (removedRoleIDs.length) await api.removeRolesFromUser(detail.id, removedRoleIDs)
    }, messages.userRolesUpdated, messages.updateUserRoleError)
  }

  async function saveCloudQuota(value: number | null) {
    if (!detail || !canManageUsers) return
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
    if (!canManageUsers) return
    setSelectedRoleIDs((current) => {
      const next = new Set(current)
      if (next.has(roleID)) next.delete(roleID)
      else next.add(roleID)
      return next
    })
  }

  async function deleteAccount(close: () => void) {
    if (!detail || !canDeleteUser || !deletionEligible || confirmationEmail !== detail.email) return
    setMutating(true)
    setError(null)
    try {
      await api.deleteUser(detail.id, confirmationEmail)
      close()
      toast.add({ message: messages.accountDeleted, tone: 'success' })
      navigate('/users')
    } catch (nextError) {
      const key = nextError instanceof ApiError ? nextError.code : undefined
      setError({
        ACC_ACCOUNT_DELETE_SELF: messages.deleteAccountSelfError,
        ACC_ACCOUNT_DELETE_ACTIVE: messages.deleteAccountActiveError,
        ACC_ACCOUNT_DELETE_EMAIL_MISMATCH: messages.deleteAccountEmailError,
        ACC_ACCOUNT_DELETE_GRACE: messages.deleteAccountGraceError,
        ACC_ACCOUNT_DELETE_CLEANUP: messages.deleteAccountCleanupError,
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
        {canManageUsers ? <div className="editor-header-actions">{verifiedMemberRole ? <Switch
          label={roleLabel(messages, verifiedMemberRole.name)}
          description={hasDerivedAdminMembership ? adminBulletinAccessCopy[locale] : hasAlternateBulletinAccess && !selectedRoleIDs.has(verifiedMemberRole.id) ? alternateBulletinAccessCopy[locale] : roleDescription(messages, verifiedMemberRole.name, verifiedMemberRole.description)}
          isSelected={hasDerivedAdminMembership || selectedRoleIDs.has(verifiedMemberRole.id)}
          isDisabled={isMutating || hasDerivedAdminMembership}
          onChange={() => toggleRole(verifiedMemberRole.id)}
        /> : null}<IconButton aria-label={messages.saveRoleChanges} isDisabled={isMutating || !rolesChanged} onPress={() => void saveRoles()} icon={<Save size={16} aria-hidden="true" />} /></div> : null}
      </header>

      {message ? <p className="notice">{message}</p> : null}
      {error ? <p className="error-notice" role="alert">{error}</p> : null}
      {isLoading ? <p className="muted-copy">{messages.loadingUserDetails}</p> : null}

      {!isLoading && detail ? (
        <div className="user-settings">
          <section className="user-settings-section" aria-labelledby="account-information-title">
            <header><h2 id="account-information-title">{messages.accountInformation}</h2></header>
            <dl className="settings-rows">
              <div><dt>{messages.email}</dt><dd>{detail.email}{hasEffectiveVerifiedMembership ? <span className="verified-membership-indicator" role="img" aria-label={messages.roleVerifiedMember} title={messages.roleVerifiedMember}><Star size={14} fill="currentColor" aria-hidden="true" /></span> : null}</dd></div>
              <div><dt>{messages.name}</dt><dd>{[detail.first_name, detail.last_name].filter(Boolean).join(' ')}</dd></div>
              <div><dt>{messages.emailVerification}</dt><dd><StatusBadge tone={detail.is_email_verified ? 'success' : 'warning'}>{detail.is_email_verified ? messages.verified : messages.notVerified}</StatusBadge></dd></div>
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
              {roles.filter((role) => role.name !== 'verified_member').map((role) => (
                <label key={role.id} className="role-option">
                  <input type="checkbox" checked={selectedRoleIDs.has(role.id)} disabled={isMutating || !canManageUsers} onChange={() => toggleRole(role.id)} />
                  <span><strong>{roleLabel(messages, role.name)}</strong><small>{roleDescription(messages, role.name, role.description)}</small></span>
                </label>
              ))}
            </div>
          </section>

          <section className="user-settings-section user-settings-section--wide" aria-labelledby="effective-permissions-title">
            <header><div><h2 id="effective-permissions-title">{messages.effectivePermissions}</h2><p>{messages.inheritedPermissionsHelp}</p></div></header>
            <div className="permission-list">{detail.effective_permissions?.length ? detail.effective_permissions.map((code) => <span key={code}>{permissionLabel(messages, code)}</span>) : <span>{messages.none}</span>}</div>
          </section>

          <section className="user-settings-section user-settings-section--wide" aria-labelledby="presenter-cloud-title">
            <header><div><h2 id="presenter-cloud-title">{messages.presenterCloudStorage}</h2><p>{messages.presenterCloudStorageHelp}</p></div></header>
            {cloudQuota ? <>
              <dl className="settings-rows">
                <div><dt>{messages.cloudStorageUsed}</dt><dd>{formatBytes(cloudQuota.usedBytes)} / {formatBytes(cloudQuota.quotaBytes)}</dd></div>
                <div><dt>{messages.cloudQuotaSource}</dt><dd>{cloudQuota.overrideBytes === null ? messages.defaultCloudQuota : messages.overriddenCloudQuota}</dd></div>
              </dl>
              {canManageUsers ? <div className="operations-form-grid">
                <Field label={messages.cloudQuotaOverrideGiB} type="number" value={quotaGiB} onChange={setQuotaGiB} />
                <div className="modal-actions">
                  <Button variant="secondary" isDisabled={isMutating || cloudQuota.overrideBytes === null} onPress={() => void saveCloudQuota(null)}>{messages.useDefaultCloudQuota}</Button>
                  <Button isDisabled={isMutating || !validGiB(quotaGiB)} onPress={() => void saveCloudQuota(Number(quotaGiB) * 1024 ** 3)}>{messages.saveCloudQuota}</Button>
                </div>
              </div> : null}
            </> : null}
            {quotaError ? <p className="error-notice" role="alert">{quotaError}</p> : null}
          </section>

          <section className="user-settings-danger" aria-labelledby="account-state-title">
            <div><h2 id="account-state-title">{messages.accountState}</h2><p>{accountStateNote}</p></div>
            {canManageUsers ? <div className="user-settings-danger-actions"><AlertDialog trigger={<Button variant={detail.is_active ? 'danger' : 'outline'} isDisabled={isMutating}>{detail.is_active ? messages.disable : messages.enable}</Button>} title={detail.is_active ? messages.disableUser : messages.enableUser} description={formatMessage(detail.is_active ? messages.disableUserBody : messages.enableUserBody, { email: detail.email })} confirmLabel={detail.is_active ? messages.disableUser : messages.enableUser} cancelLabel={messages.cancel} confirmVariant={detail.is_active ? 'danger' : 'primary'} onConfirm={() => mutate(() => api.setUserStatus(detail.id, !detail.is_active), detail.is_active ? messages.userDisabled : messages.userEnabled, messages.changeUserStatusError)} />
            {!detail.is_active && canDeleteUser ? <Dialog
              trigger={<Button variant="danger" isDisabled={isMutating || !deletionEligible}>{messages.permanentlyDeleteAccount}</Button>}
              title={messages.permanentlyDeleteAccount}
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

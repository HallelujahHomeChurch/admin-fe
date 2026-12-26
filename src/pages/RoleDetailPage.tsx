import '../styles/directory-tables.css'
import { Button, Select } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Save } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import type { Permission, Role } from '../lib/api'
import { allCapabilityCodes, capabilityCodes, capabilityLevels, legacyWebUIAdmin, webUIBindings, webUIUse, isCapabilitySelectionValid, selectedCapabilityLevel, roleDescription, roleLabel, type CapabilityKey } from '../lib/rbac-catalog'
import { useUnsavedChanges } from '../lib/use-unsaved-changes'
import { useLocale } from '../preferences/locale-context'

const copy = {
  'zh-Hant': {
    extraCapabilities: { webui: 'AI 聊天與檔案', recordings: '影音專區', servicePrincipals: '服務帳號' }, credentialLevel: '憑證管理',
    intro: '系統角色套用於整間教會。請選擇業務功能層級；系統會自動包含必要的底層權限。', capability: '功能', access: '權限層級', full: '完整平台權限。變更權限後可能需要重新登入。', invalid: '此角色含有不完整的權限組合，請重新選擇標示的功能層級後再儲存。',
    sections: { website: '網站內容', operations: '教會營運', messaging: '消息與通知', account: '帳號與治理', platform: '平台工具' },
    capabilities: { pageSettings: '頁面設定', news: '消息', bulletins: '週報', meetings: '聚會', resources: '場地與車輛', reservations: '預約', memberships: '會員與家園', campaigns: '通知活動', users: '使用者', rbac: '角色與權限', oauth: 'OAuth 應用程式', assets: '檔案庫', presenterCloud: 'Presenter 雲端', presenterLine: 'LINE 媒體同步', auditLog: '稽核紀錄' },
    levels: { use: '使用', none: '無', view: '檢視', edit: '編輯', publish: '發布', approve: '審核', manage: '管理', send: '傳送' },
  },
  'zh-Hans': {
    extraCapabilities: { webui: 'AI 聊天与文件', recordings: '影音专区', servicePrincipals: '服务帐号' }, credentialLevel: '凭证管理',
    intro: '系统角色适用于整间教会。请选择业务功能层级；系统会自动包含必要的底层权限。', capability: '功能', access: '权限层级', full: '完整平台权限。变更权限后可能需要重新登录。', invalid: '此角色包含不完整的权限组合，请重新选择标示的功能层级后再保存。',
    sections: { website: '网站内容', operations: '教会营运', messaging: '消息与通知', account: '帐号与治理', platform: '平台工具' },
    capabilities: { pageSettings: '页面设置', news: '消息', bulletins: '周报', meetings: '聚会', resources: '场地与车辆', reservations: '预约', memberships: '会员与家园', campaigns: '通知活动', users: '使用者', rbac: '角色与权限', oauth: 'OAuth 应用程式', assets: '文件库', presenterCloud: 'Presenter 云端', presenterLine: 'LINE 媒体同步', auditLog: '稽核记录' },
    levels: { use: '使用', none: '无', view: '查看', edit: '编辑', publish: '发布', approve: '审核', manage: '管理', send: '发送' },
  },
  en: {
    extraCapabilities: { webui: 'AI chat and files', recordings: 'Member recordings', servicePrincipals: 'Service accounts' }, credentialLevel: 'Credentials',
    intro: 'System roles apply church-wide. Choose business capability levels; required API permissions are included automatically.', capability: 'Capability', access: 'Access level', full: 'Full platform access. Access changes may require signing in again.', invalid: 'This role has an incomplete permission combination. Re-select the affected capability level before saving.',
    sections: { website: 'Website content', operations: 'Church operations', messaging: 'Messages & notifications', account: 'Accounts & governance', platform: 'Platform tools' },
    capabilities: { pageSettings: 'Page settings', news: 'News', bulletins: 'Weekly bulletins', meetings: 'Meetings', resources: 'Venues and vehicles', reservations: 'Reservations', memberships: 'Memberships & organization', campaigns: 'Campaigns', users: 'Users', rbac: 'Roles & permissions', oauth: 'OAuth clients', assets: 'Asset library', presenterCloud: 'Presenter cloud', presenterLine: 'LINE media sync', auditLog: 'Audit log' },
    levels: { use: 'Use', none: 'None', view: 'View', edit: 'Edit', publish: 'Publish', approve: 'Approve', manage: 'Manage', send: 'Send' },
  },
} as const

const sections: Array<{ label: keyof typeof copy.en.sections; capabilities: CapabilityKey[] }> = [
  { label: 'website', capabilities: ['pageSettings', 'news', 'bulletins', 'recordings'] },
  { label: 'operations', capabilities: ['meetings', 'resources', 'reservations', 'memberships'] },
  { label: 'messaging', capabilities: ['campaigns'] },
  { label: 'account', capabilities: ['users', 'rbac', 'oauth', 'servicePrincipals', 'auditLog'] },
  { label: 'platform', capabilities: ['webui', 'assets', 'presenterCloud', 'presenterLine'] },
]

export function RoleDetailPage() {
  const { roleId = '' } = useParams()
  return <RoleAccessEditor key={roleId} roleId={roleId} />
}

function RoleAccessEditor({ roleId }: { roleId: string }) {
  const { api, profile } = useAuth()
  const { locale, messages } = useLocale()
  const errorMessages = useRef(messages)
  errorMessages.current = messages
  const labels = copy[locale]
  const capabilityLabels = { ...labels.capabilities, ...labels.extraCapabilities }
  const [role, setRole] = useState<Role | null>(null)
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [isLoading, setIsLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveUncertain, setSaveUncertain] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const canManage = hasPermission(profile, 'rbac:manage')

  const load = useCallback(async (draftBase?: Role | null) => {
    setIsLoading(true); if (!draftBase) setError(null)
    try {
      const [roles, nextPermissions] = await Promise.all([api.listRoles(), api.listPermissions()])
      const nextRole = roles.find((item) => item.id === roleId)
      if (!nextRole) throw new Error('role-not-found')
      setRole(nextRole)
      setPermissions(nextPermissions)
      const actual = new Set(nextRole.permissions?.map((item) => item.id))
      if (!draftBase) setSelected(actual)
      else {
        // Replay only local edits. Never undo a concurrent administrator's
        // changes or show a failed AI access change as if it had succeeded.
        const previous = new Set(draftBase.permissions?.map(item => item.id))
        setSelected(current => {
          const next = new Set(actual)
          for (const { id, code } of nextPermissions) {
            if (webUIBindings.has(code) || current.has(id) === previous.has(id)) continue
            if (current.has(id)) next.add(id)
            else next.delete(id)
          }
          return next
        })
      }
      setSaveUncertain(false)
      return true
    } catch { if (!draftBase) setError(errorMessages.current.loadAccessError); return false }
    finally { setIsLoading(false) }
  }, [api, roleId])
  useEffect(() => { void load() }, [load])

  const original = useMemo(() => new Set(role?.permissions?.map((item) => item.id)), [role])
  const selectedCodes = useMemo(() => new Set(permissions.filter(({ id }) => selected.has(id)).map(({ code }) => code)), [permissions, selected])
  const added = [...selected].filter((id) => !original.has(id))
  const removed = [...original].filter((id) => !selected.has(id))
  const changed = added.length > 0 || removed.length > 0
  const wildcard = role?.name === 'admin' || role?.permissions?.some(p => p.code === '*') === true
  const legacy = role?.permissions?.find(p => p.code === legacyWebUIAdmin)
  const savedAI = role?.permissions?.filter(p => webUIBindings.has(p.code)) ?? []
  const canRevokeAI = !wildcard || profile?.permissions?.includes('*') === true
  const canEditUse = permissions.some(p => p.code === webUIUse) &&
    (savedAI.some(p => p.code === webUIUse) ? canRevokeAI : !wildcard && role?.name !== 'user' && hasPermission(profile, webUIUse))
  const blocked = isLoading || saving || saveUncertain || !canManage ||
    added.some(id => !permissions.some(p => p.id === id && p.code !== legacyWebUIAdmin && (p.code !== webUIUse || canEditUse))) ||
    (wildcard && (!canRevokeAI || added.length > 0 || removed.some(id => !savedAI.some(p => p.id === id))))
  const invalid = sections.some((section) => section.capabilities.some((capability) => !isCapabilitySelectionValid(capability, selectedCodes)))

  const { dialog } = useUnsavedChanges(changed || saveUncertain)

  function changeLevel(capability: CapabilityKey, level: string) {
    if (!canManage || saving || saveUncertain || (capability === 'webui' ? !canEditUse : wildcard)) return
    const groupCodes = allCapabilityCodes(capability)
    const nextCodes = capabilityCodes(capability, level)
    setSelected(current => {
      // Keep bindings missing from the current catalog, including retired ones.
      const next = new Set(current)
      for (const { id, code } of permissions) {
        if (groupCodes.has(code)) next.delete(id)
        if (nextCodes.includes(code)) next.add(id)
      }
      return next
    })
  }

  async function save() {
    if (!role || !changed || blocked || invalid) return
    setSaving(true); setError(null); setMessage(null)
    try {
      const revokedAI = removed.filter(id => savedAI.some(p => p.id === id))
      const remaining = removed.filter(id => !revokedAI.includes(id))
      if (revokedAI.length) await api.removePermissionsFromRole(role.id, revokedAI)
      if (added.length) await api.assignPermissionsToRole(role.id, added)
      if (remaining.length) await api.removePermissionsFromRole(role.id, remaining)
      if (await load()) setMessage(messages.roleUpdated)
      else setSaveUncertain(true)
    } catch { setError(messages.updateRoleError); setSaveUncertain(true); await load(role) }
    finally { setSaving(false) }
  }

  return (
    <section className="page-stack role-detail">
      <header className="editor-page-header admin-context-header">
        <Link aria-label={messages.back} className="hhc-button hhc-button--ghost hhc-button--md mobile-icon-action" to="/access"><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Link>
        <div className="editor-title-group"><h1>{role ? roleLabel(messages, role.name) : messages.loadingRoles}</h1></div>
        {canManage ? <Button aria-label={messages.saveRoleChanges} className="mobile-icon-action" isDisabled={!changed || blocked || invalid} onPress={() => void save()}><Save size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.save}</span></Button> : null}
      </header>
      {message ? <p className="notice">{message}</p> : null}
      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => void load(role)}>{messages.retry}</Button></div> : null}
      {!isLoading && role ? <div className="permission-groups">
        <section className="permission-summary-card"><p>{roleDescription(messages, role.name, role.description)}</p><p>{labels.intro}</p></section>
        {wildcard ? <p className="notice">{labels.full}</p> : null}
        <p className="muted-copy">{messages.privateChatAdminHelp} {messages.privateChatShareHelp}</p>
        {role.name === 'admin' ? <p className="notice">{messages.privateChatGlobalAdmin}</p> : null}
        {role.name === 'user' ? <p className="notice">{messages.privateChatDefaultRole}</p> : null}
        {legacy ? <label className="role-option">
          <input type="checkbox" checked={selected.has(legacy.id)} disabled={!canManage || !canRevokeAI || saving || saveUncertain}
            onChange={event => {
              const next = new Set(selected)
              if (event.target.checked) next.add(legacy.id)
              else next.delete(legacy.id)
              setSelected(next)
            }} />
          <span>{messages.permissionPrivateChatAdmin}</span>
        </label> : null}
        {invalid ? <p className="error-notice" role="alert">{labels.invalid}</p> : null}
        {sections.map((section) => <section className="permission-group-card" key={section.label}>
          <h2>{labels.sections[section.label]}</h2>
          <div className="capability-table-wrap"><table className="data-table capability-table"><thead><tr><th data-sort-excluded="configuration-matrix">{labels.capability}</th><th data-sort-excluded="configuration-matrix">{labels.access}</th></tr></thead><tbody>
            {section.capabilities.map((capability) => <tr key={capability}><td>{capabilityLabels[capability]}</td><td><Select hideLabel isDisabled={!canManage || saving || saveUncertain || (capability === 'webui' ? !canEditUse : wildcard)} label={`${capabilityLabels[capability]} ${labels.access}`} items={Object.keys(capabilityLevels[capability]).map((level) => ({ id: level, label: level === 'credentials' ? labels.credentialLevel : labels.levels[level as keyof typeof labels.levels] }))} selectedKey={selectedCapabilityLevel(capability, selectedCodes)} onSelectionChange={(level) => changeLevel(capability, String(level))} /></td></tr>)}
          </tbody></table></div>
        </section>)}
      </div> : null}
      {dialog}
    </section>
  )
}

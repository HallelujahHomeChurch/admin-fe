import { hasPermission } from '../../../../lib/access-control'
import type { Context, Tool } from './types'

function needs(...codes: string[]) {
  return ({ profile }: Context) => codes.every((code) => hasPermission(profile, code))
}

function userStatus(active: boolean): Tool {
  const action = active ? '啟用' : '停用'
  return {
    id: active ? 'users.enable' : 'users.disable',
    topic: 'users',
    verb: active ? 'enable' : 'disable',
    label: '核對' + action + '帳號條件',
    impact: active
      ? '恢復帳號登入。原有角色及權限仍適用。'
      : '停用後將無法登入。不能處理自己、管理員或刪除中的帳號。',
    allowed: needs('users:read', 'users:manage'),
    fields: async () => [
      { key: 'id', label: '使用者 ID', hint: '從使用者詳情核對完整 ID，請勿輸入姓名或信箱。', max: 80 },
    ],
    async prepare({ api, profile }, { id }, signal) {
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || id === profile?.id) throw new Error()
      const account = await api.getUser(id, signal)
      if (
        account.id !== id ||
        account.is_active !== !active ||
        account.deletionStatus ||
        account.roles.includes('admin') ||
        !account.effective_permissions ||
        account.effective_permissions.includes('*') ||
        account.direct_permissions?.includes('*')
      )
        throw new Error()
      const summary = [
        '使用者 ID · ' + id,
        '帳號狀態 · ' + (active ? '停用 → 啟用' : '啟用 → 停用'),
        '原有角色 ' + account.roles.length + ' 個',
        '目前尚未變更帳號。請在使用者詳情重新核對角色，再確認' + action + '。',
      ]
      return {
        summary,
        fingerprint: JSON.stringify([
          id,
          account.updated_at,
          account.is_active,
          account.roles,
          account.direct_permissions,
          account.effective_permissions,
        ]),
        // The status endpoint has no version precondition. Leave the write to the native page.
      }
    },
  }
}

export const accountTools: Tool[] = [
  userStatus(false),
  userStatus(true),
  {
    id: 'roles.create',
    verb: 'create',
    topic: 'roles',
    label: '新增角色',
    impact: '建立空白角色，不授予權限，也不指派給任何帳號。',
    allowed: needs('rbac:read', 'rbac:manage'),
    fields: async () => [{ key: 'name', label: '角色名稱', max: 64, hint: '請輸入一個尚未使用的名稱。' }],
    async prepare({ api }, { name }, signal) {
      const key = name.normalize('NFKC').trim().toLowerCase()
      if (
        !key ||
        key === 'admin' ||
        key === '*' ||
        (await api.listRoles(signal)).some((r) => r.name.toLowerCase() === key)
      )
        throw new Error()
      return {
        summary: ['角色名稱 · ' + name, '初始權限 · 無'],
        fingerprint: name,
        async execute() {
          const role = await api.createRole({ name })
          if (!role.id) throw new Error()
          return '已新增角色「' + role.name + '」。如需授權，請前往角色與權限。'
        },
      }
    },
  },
  {
    id: 'principals.inspect',
    verb: 'inspect',
    topic: 'principals',
    label: '核對服務帳號狀態',
    impact: '只查看啟用狀態與授權數量，不讀取金鑰。',
    allowed: needs('iam:service-principals:read'),
    fields: async ({ api }, signal) => [
      {
        key: 'id',
        kind: 'select',
        label: '服務帳號（前 20 筆）',
        options: (await api.listServicePrincipals(1, signal)).principals.map((p) => ({
          label: p.name + ' · ' + p.id,
          value: p.id,
        })),
      },
    ],
    async prepare({ api }, { id }, signal) {
      const p = await api.getServicePrincipal(id, signal)
      if (!p || p.id !== id) throw new Error()
      return {
        summary: [p.name, p.active ? '啟用中' : '已停用', '授權 ' + p.permissions.length + ' 項'],
        fingerprint: id,
      }
    },
  },
  {
    id: 'audit.inspect',
    verb: 'inspect',
    topic: 'audit',
    label: '查看近期稽核結果',
    impact: '彙整過去 24 小時最近 50 筆紀錄，詳細資料只在稽核頁顯示。',
    allowed: needs('audit:read'),
    fields: async () => [],
    async prepare({ auditApi }, _, signal) {
      const now = Date.now()
      const { events, nextCursor } = await auditApi.listEvents({
        from: new Date(now - 86400000).toISOString(),
        to: new Date(now).toISOString(),
        limit: 50,
        sort: 'time',
        direction: 'desc',
        signal,
      })
      const total = (key: string) => events.filter((e) => e.outcome === key).length
      return {
        summary: [
          '本次核對 ' + events.length + ' 筆' + (nextCursor ? '，尚有更多' : ''),
          '成功 ' + total('success') + ' 筆，失敗 ' + total('failure') + ' 筆，拒絕 ' + total('denied') + ' 筆',
        ],
        fingerprint: String(now),
      }
    },
  },
]

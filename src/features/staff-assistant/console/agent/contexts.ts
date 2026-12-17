import { createSandboxDonationClient } from '@hallelujahhomechurch/donation-client'
import { canReviewEmailCorrection, hasPermission } from '../../../../lib/access-control'
import { readRuntimeConfig } from '../../../../auth/runtime-config'
import type { Tool } from './types'

export const contextTools: Tool[] = [
  {
    topic: 'overview',
    id: 'overview.inspect',
    verb: 'inspect',
    label: '核對自己的後台授權',
    impact: '只顯示目前角色與授權摘要。',
    allowed: () => true,
    fields: async () => [],
    async prepare({ profile, operationsAccess }) {
      return {
        fingerprint: 'self',
        summary: [
          '角色 ' + (profile?.roles?.length ?? 0) + ' 個',
          profile?.permissions?.includes('*')
            ? '具有全域權限'
            : '個別權限 ' + (profile?.permissions?.length ?? 0) + ' 項',
          operationsAccess.status === 'available' ? '已取得事工授權資料' : '未取得事工授權資料',
        ],
      }
    },
  },
  {
    topic: 'legal',
    id: 'legal.inspect',
    verb: 'inspect',
    label: '查看條款草稿版本',
    impact: '只核對版本。修訂、生效與發布需在條款頁確認。',
    allowed: ({ profile, cmsApi }) => hasPermission(profile, 'cms:pages:read') && !!cmsApi.legal,
    fields: async () => [
      {
        key: 'scope',
        label: '適用對象',
        kind: 'select',
        options: [
          { value: 'common', label: '一般使用者' },
          { value: 'verified-member', label: '認證會員' },
        ],
      },
    ],
    async prepare({ cmsApi }, { scope }) {
      if (!cmsApi.legal || (scope !== 'common' && scope !== 'verified-member')) throw new Error()
      const draft = await cmsApi.legal.getLegalDraft(scope)
      return {
        fingerprint: scope,
        summary: [
          '草稿版本 ' + (draft.version ?? 0),
          '條款版本 ' + (draft.termsVersion || '尚未設定'),
          '隱私權版本 ' + (draft.privacyNoticeVersion || '尚未設定'),
        ],
      }
    },
  },
  {
    topic: 'correction',
    id: 'correction.inspect',
    verb: 'inspect',
    label: '查看資料更正申請數',
    impact: '只統計第一頁，核身及審核請回申請頁。',
    allowed: ({ profile }) => canReviewEmailCorrection(profile),
    fields: async () => [],
    async prepare({ api }) {
      const cap = await api.dataRequests.capability()
      if (!cap.dataRequests.emailCorrection.enabled) throw new Error()
      const page = await api.dataRequests.adminList({ limit: 20 })
      return {
        fingerprint: 'requests',
        summary: ['本頁 ' + page.items.length + ' 筆' + (page.nextCursor ? '，尚有更多' : '')],
      }
    },
  },
  {
    topic: 'paper_trace',
    id: 'paper_trace.inspect',
    verb: 'inspect',
    label: '查看週報調查件數',
    impact: '只統計第一頁。調查證據保留在調查頁。',
    allowed: ({ profile }) => hasPermission(profile, 'cms:bulletins:investigate'),
    fields: async () => [],
    async prepare({ cmsApi }, _, signal) {
      const page = await cmsApi.listBulletinWatermarkInvestigations({ limit: 50, signal })
      return {
        fingerprint: 'investigations',
        summary: ['本頁 ' + page.items.length + ' 筆' + (page.nextCursor ? '，尚有更多' : '')],
      }
    },
  },
  {
    topic: 'video_trace',
    id: 'video_trace.inspect',
    verb: 'inspect',
    label: '核對影音調查權限',
    impact: '只檢查授權與錄影清單，請回調查頁檢視證據。',
    allowed: ({ profile }) =>
      hasPermission(profile, 'cms:recordings:investigate') && hasPermission(profile, 'cms:recordings:read'),
    fields: async () => [],
    async prepare({ cmsApi }, _, signal) {
      const rows = await cmsApi.listRecordings(signal)
      return {
        fingerprint: 'recordings',
        summary: ['已具影音調查權限。錄影清單共 ' + rows.length + ' 筆，調查範圍以原頁為準。'],
      }
    },
  },
  {
    topic: 'donations',
    id: 'donations.inspect',
    verb: 'inspect',
    label: '查詢測試訂單狀態',
    impact: '只查詢沙盒，不能付款、退款或向銀行重新查詢。',
    allowed: ({ profile }) =>
      hasPermission(profile, 'donations:sandbox:test') &&
      readRuntimeConfig().donationSandboxEnabled === true &&
      !readRuntimeConfig().mockApi,
    fields: async () => [{ key: 'id', label: '沙盒訂單 ID', max: 80 }],
    async prepare(ctx, { id }, signal) {
      if (!/^[a-zA-Z0-9_-]+$/.test(id) || !this.allowed(ctx)) throw new Error()
      const api = createSandboxDonationClient({
        getAccessToken: async () => ctx.getAccessToken(),
        refreshAfterUnauthorized: async () => null,
      })
      const order = await api.getOrder(id, signal)
      if (order.id !== id || order.currency !== 'TWD' || order.environment !== 'sandbox') throw new Error()
      return { fingerprint: id, summary: ['沙盒訂單 ' + id, '建立狀態 ' + order.creation_state] }
    },
  },
]

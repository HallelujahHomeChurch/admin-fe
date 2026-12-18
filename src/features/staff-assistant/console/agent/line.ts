import { fileWrites, groupReceiptEvent, receiptEvent } from '../../../../lib/line-receipts'
import { hasHarnessAdmin } from '../../../../lib/access-control'
import { readRuntimeConfig } from '../../../../auth/runtime-config'
import type { Context, Tool } from './types'

const allowed = ({ profile }: Context) => hasHarnessAdmin(profile) && !readRuntimeConfig().mockApi

export const lineTools: Tool[] = [
  {
    id: 'files.retry',
    topic: 'files',
    verb: 'retry',
    label: '重試 LINE 檔案處理',
    impact: '重新處理指定檔案，不下載檔案內容。',
    allowed,
    fields: async ({ line }) => [
      {
        key: 'id',
        label: '可重試的檔案（第一頁）',
        kind: 'select',
        options: (await line.files({ attentionOnly: true })).files
          .filter((f) => f.canRetry)
          .map((f) => ({ value: f.id, label: [f.name, f.receivedAt, f.id].join(' · ') })),
      },
    ],
    async prepare({ line, profile }, { id }) {
      const storageKey = 'hhc-line-file-action:' + profile?.id
      const check = () => {
        if (!profile?.id || fileWrites.has(storageKey) || sessionStorage.getItem(storageKey) !== null)
          throw new Error()
      }
      check()
      const file = (await line.files({ attentionOnly: true })).files.find((f) => f.id === id)
      if (!file?.canRetry || !file.revision) throw new Error()
      const revision = file.revision
      return {
        summary: [file.name, '檔案 ID · ' + id, '版本 ' + revision],
        fingerprint: JSON.stringify([id, revision, file.status, file.groupId]),
        async execute() {
          check()
          const op = { id, action: 'retry' as const, expectedRevision: revision, operationId: crypto.randomUUID() }
          sessionStorage.setItem(storageKey, JSON.stringify(op))
          fileWrites.add(storageKey)
          try {
            if ((await line.applyFileAction(op)).state !== 'completed') throw new Error()
            sessionStorage.removeItem(storageKey)
          } finally {
            fileWrites.delete(storageKey)
            window.dispatchEvent(new CustomEvent(receiptEvent, { detail: { storageKey, refreshFiles: true } }))
          }
          return '已送出重試。請到 LINE 檔案核對處理狀態。'
        },
      }
    },
  },
  {
    id: 'groups.disable',
    topic: 'groups',
    verb: 'disable',
    label: '暫停 LINE 群組',
    impact: '暫停所選群組的同步及使用。請先核對服務提供的影響說明。',
    allowed,
    fields: async ({ line }) => [
      {
        key: 'id',
        label: '使用中的一般群組（第一頁）',
        kind: 'select',
        options: (await line.groups()).groups
          .filter((g) => g.state === 'active' && !g.bookingOnly)
          .map((g) => ({ value: g.id, label: [g.display_name, g.id].filter(Boolean).join(' · ') })),
      },
    ],
    async prepare({ line, profile }, { id }, signal, previous) {
      const key = 'hhc-line-harness-confirm:' + profile?.id
      const check = () => {
        if (
          !profile?.id ||
          sessionStorage.getItem(key) !== null ||
          sessionStorage.getItem('hhc-line-harness-create:' + profile.id) !== null
        )
          throw new Error()
      }
      check()
      const group = (await line.groups({ groupId: id })).groups.find((g) => g.id === id)
      const revision = Number(group?.revision)
      if (
        !group ||
        group.state !== 'active' ||
        group.bookingOnly ||
        !Number.isSafeInteger(revision) ||
        revision < 1
      )
        throw new Error()
      signal.throwIfAborted()
      const fingerprint = JSON.stringify([
        id,
        revision,
        group.display_name,
        group.source_count,
        group.sharing_enabled,
        group.collection_id,
      ])
      if (previous) return { ...previous, fingerprint }
      const preview = await line.preview(id, 'pause', revision)
      if (
        preview.groupId !== id ||
        preview.revision !== revision ||
        preview.action !== 'pause' ||
        !preview.token ||
        !/^[0-9a-f-]{36}$/.test(preview.id) ||
        preview.token.length > 256 ||
        preview.text?.length > 5000 ||
        !preview.text ||
        !(Date.parse(preview.expiresAt) > Date.now())
      )
        throw new Error()
      return {
        summary: [group.display_name || 'LINE 群組', id, preview.text],
        fingerprint,
        async execute(current) {
          check()
          if (!current || Date.parse(preview.expiresAt) <= Date.now()) throw new Error()
          sessionStorage.setItem(key, JSON.stringify({ ...preview, attempted: true }))
          try {
            if ((await current.line.confirm(preview.id, preview.token)).state !== 'completed') throw new Error()
            sessionStorage.removeItem(key)
          } catch (error) {
            // Reuse the native receipt even if the group view is already mounted.
            window.dispatchEvent(new CustomEvent(groupReceiptEvent, { detail: key }))
            throw error
          }
          return '已暫停所選群組。'
        },
      }
    },
  },
]

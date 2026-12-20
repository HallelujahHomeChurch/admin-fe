import type { AdminApiClient } from '../../auth/auth-context'
import { displayAccountName } from '../../lib/account-display'
import type { MembershipDirectoryUser as User } from '../../lib/api'

export const label = (user: User) => displayAccountName(user, '未設定暱稱') + ' · ' + user.email
export const directoryMessage = '無法確認會員目錄權限，已清除人員與未儲存的修改。請重新確認權限。'
export function denied(reason: unknown) {
  return !!reason && typeof reason === 'object' && 'status' in reason &&
    (reason.status === 401 || reason.status === 403)
}
export class DirectoryDenied extends Error {}

export async function windowNames(api: AdminApiClient, ids: string[], signal: AbortSignal) {
  const names: Record<string, string> = {}
  const pending = [...new Set(ids)]
  const group = new AbortController()
  const read = AbortSignal.any([signal, group.signal])
  while (pending.length) {
    read.throwIfAborted()
    await Promise.all(pending.splice(0, 4).map(async id => {
      try {
        const user = await api.getMembershipDirectoryUser(id, read)
        if (user?.id === id && user.email?.trim()) names[id] = label(user)
      } catch (reason) {
        if (denied(reason)) {
          group.abort()
          throw new DirectoryDenied()
        }
        // Keep the selection visible but unresolved. Never remove it implicitly.
      }
    }))
  }
  signal.throwIfAborted()
  return names
}

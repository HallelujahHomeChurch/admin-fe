import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { displayAccountName } from '../../lib/account-display'
import type { MembershipDirectoryUser as User } from '../../lib/api'

type Names = Record<string, string>
export const label = (user: User) => displayAccountName(user, '未設定暱稱') + ' · ' + user.email

export function useWindowNames(ids: string[]) {
  const { api } = useAuth()
  const [names, setNames] = useState<Names>({})
  useEffect(() => {
    const c = new AbortController()
    async function resolve() {
      const pending = [...new Set(ids)]
      while (pending.length && !c.signal.aborted) {
        await Promise.allSettled(pending.splice(0, 4).map(async id => {
          const user = await api.getMembershipDirectoryUser(id, c.signal)
          if (!c.signal.aborted && user.id === id) setNames(old => ({ ...old, [id]: label(user) }))
        }))
      }
    }
    void resolve()
    return () => c.abort()
  }, [api, ids])
  return { names, remember: (user: User) => setNames(old => ({ ...old, [user.id]: label(user) })) }
}

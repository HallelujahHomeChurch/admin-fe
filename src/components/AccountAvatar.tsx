import { useLocale } from '../preferences/locale-context'
import { Avatar, type AvatarProps } from '@hallelujahhomechurch/ui'

import { displayAccountName } from '../lib/account-display'
import type { Profile } from '../lib/api'

export function AccountAvatar({
  className,
  profile,
  size = 'md',
}: {
  className?: string
  profile: Pick<Profile, 'avatar_url' | 'email' | 'nickname' | 'first_name' | 'last_name'> | null | undefined
  size?: AvatarProps['size']
}) {
  const { messages } = useLocale()
  return <Avatar className={['account-avatar', className].filter(Boolean).join(' ')} name={displayAccountName(profile, messages.memberFallback)} src={profile?.avatar_url} size={size} />
}

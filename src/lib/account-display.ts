import type { Profile } from './api'

export function displayAccountName(
  profile: Pick<Profile, 'email' | 'nickname' | 'first_name' | 'last_name'> | null | undefined,
  fallback = 'Member',
) {
  if (!profile) return fallback
  return (profile.nickname ?? [profile.first_name?.trim(), profile.last_name?.trim()].filter(Boolean).join(' ')) || fallback
}

export function accountInitials(profile: Pick<Profile, 'email' | 'nickname' | 'first_name' | 'last_name'> | null | undefined) {
  if (!profile) return 'HH'

  const name = displayAccountName(profile, '').trim()
  const words = name.split(/\s+/)
  const initials = words.length > 1 ? words.slice(0, 2).map((word) => Array.from(word)[0]).join('') : Array.from(name).slice(0, 2).join('')
  return (initials || 'HH').toUpperCase()
}

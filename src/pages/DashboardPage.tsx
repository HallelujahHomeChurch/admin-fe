import { BookOpen, History, KeyRound, Newspaper, ShieldCheck, Users, Video } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasCapability } from '../lib/access-control'
import { useLocale } from '../preferences/locale-context'

type CountKey = 'news' | 'bulletins' | 'history' | 'videos' | 'users' | 'roles' | 'oauth'

export function DashboardPage() {
  const { api, cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const [counts, setCounts] = useState<Partial<Record<CountKey, number>>>({})
  const [error, setError] = useState(false)
  const canReadContent = hasCapability(profile, 'cms:read')
  const canManageUsers = hasCapability(profile, 'users:manage')
  const canManageRoles = hasCapability(profile, 'rbac:manage')
  const canManageOAuth = hasCapability(profile, 'oauth:manage')

  useEffect(() => {
    const controller = new AbortController()
    const requests: Array<Promise<[CountKey, number]>> = []
    if (canReadContent) {
      requests.push(
        cmsApi.listContent('news', { pageSize: 1, signal: controller.signal }).then((result) => ['news', result.meta.total]),
        cmsApi.listBulletins({ pageSize: 1, signal: controller.signal }).then((result) => ['bulletins', result.meta.total]),
        cmsApi.listContent('history', { pageSize: 1, signal: controller.signal }).then((result) => ['history', result.meta.total]),
        cmsApi.listContent('videos', { pageSize: 1, signal: controller.signal }).then((result) => ['videos', result.meta.total]),
      )
    }
    if (canManageUsers) {
      requests.push(api.listUsers({ perPage: 1, signal: controller.signal }).then((result) => ['users', result.total]))
    }
    if (canManageRoles) requests.push(api.listRoles().then((result) => ['roles', result.length]))
    if (canManageOAuth) requests.push(api.listOAuthClients().then((result) => ['oauth', result.total]))

    setError(false)
    void Promise.all(requests)
      .then((results) => setCounts(Object.fromEntries(results)))
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [api, canManageOAuth, canManageRoles, canManageUsers, canReadContent, cmsApi])

  const contentLinks = canReadContent ? [
    { to: '/content/news', label: messages.latestNews, icon: Newspaper, count: counts.news },
    { to: '/content/bulletins', label: messages.weeklyBulletins, icon: BookOpen, count: counts.bulletins },
    { to: '/content/history', label: messages.history, icon: History, count: counts.history },
    { to: '/content/videos', label: messages.kingdomJoy, icon: Video, count: counts.videos },
  ] : []
  const accessLinks = [
    canManageUsers ? { to: '/users', label: messages.users, icon: Users, count: counts.users } : null,
    canManageRoles ? { to: '/access', label: messages.rolesPermissions, icon: ShieldCheck, count: counts.roles } : null,
    canManageOAuth ? { to: '/oauth-clients', label: messages.oauthClients, icon: KeyRound, count: counts.oauth } : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null)

  return (
    <section className="page-stack">
      <header className="page-header">
        <h1>{messages.overview}</h1>
      </header>
      {error ? <p className="error-notice" role="alert">{messages.overviewLoadError}</p> : null}
      {contentLinks.length ? <OverviewGroup title={messages.websiteContent} items={contentLinks} /> : null}
      {accessLinks.length ? <OverviewGroup title={messages.accountAccess} items={accessLinks} /> : null}
    </section>
  )
}

function OverviewGroup({
  title,
  items,
}: {
  title: string
  items: Array<{ to: string; label: string; icon: typeof Newspaper; count?: number }>
}) {
  const { messages } = useLocale()
  return (
    <section className="overview-group">
      <h2>{title}</h2>
      <div className="overview-links">
        {items.map((item) => {
          const Icon = item.icon
          return (
            <Link key={item.to} to={item.to}>
              <Icon size={19} aria-hidden="true" />
              <span>{item.label}</span>
              <strong aria-label={`${item.label} ${item.count ?? messages.loading}`}>{item.count ?? '…'}</strong>
            </Link>
          )
        })}
      </div>
    </section>
  )
}

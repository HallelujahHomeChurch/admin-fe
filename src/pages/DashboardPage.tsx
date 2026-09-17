import { BookOpen, Newspaper, ShieldCheck, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasCapability } from '../lib/access-control'
import { useLocale } from '../preferences/locale-context'

type CountKey = 'news' | 'bulletins' | 'users' | 'roles'

export function DashboardPage() {
  const { api, cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const [counts, setCounts] = useState<Partial<Record<CountKey, number>>>({})
  const [error, setError] = useState(false)
  const canReadNews = hasCapability(profile, 'cms:news:read')
  const canReadBulletins = hasCapability(profile, 'cms:bulletins:read')
  const canReadUsers = hasCapability(profile, 'users:read')
  const canReadRoles = hasCapability(profile, 'rbac:read')

  useEffect(() => {
    const controller = new AbortController()
    const requests: Array<Promise<[CountKey, number]>> = []
    if (canReadNews) requests.push(cmsApi.listContent('news', { pageSize: 1, signal: controller.signal }).then((result) => ['news', result.meta.total]))
    if (canReadBulletins) requests.push(cmsApi.listBulletins({ pageSize: 1, signal: controller.signal }).then((result) => ['bulletins', result.meta.total]))
    if (canReadUsers) {
      requests.push(api.listUsers({ perPage: 1, signal: controller.signal }).then((result) => ['users', result.total]))
    }
    if (canReadRoles) requests.push(api.listRoles().then((result) => ['roles', result.length]))

    setError(false)
    void Promise.all(requests)
      .then((results) => setCounts(Object.fromEntries(results)))
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [api, canReadBulletins, canReadNews, canReadRoles, canReadUsers, cmsApi])

  const contentLinks = [
    canReadNews ? { to: '/content/news', label: messages.latestNews, icon: Newspaper, count: counts.news } : null,
    canReadBulletins ? { to: '/content/bulletins', label: messages.weeklyBulletins, icon: BookOpen, count: counts.bulletins } : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null)
  const accessLinks = [
    canReadUsers ? { to: '/users', label: messages.users, icon: Users, count: counts.users } : null,
    canReadRoles ? { to: '/access', label: messages.rolesPermissions, icon: ShieldCheck, count: counts.roles } : null,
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

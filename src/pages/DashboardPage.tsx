import { Button } from '@hallelujahhomechurch/ui'
import { BookOpen, CalendarDays, ClipboardList, MapPin, Newspaper, PlaySquare, ShieldCheck, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { AdminPageHeader, AdminStatLinkCard } from '../components/patterns'
import { hasCapability, routeCapabilities } from '../lib/access-control'
import { resourceListPath, resourceWorkspaceEntry } from './operations/resource-routes'
import { useLocale } from '../preferences/locale-context'

type CountClients = Pick<ReturnType<typeof useAuth>, 'api' | 'cmsApi'>
type CountState = { status: 'loading' | 'failed' } | { status: 'ready'; count: number }

const countCards = {
  news: { to: '/content/news', label: 'latestNews', icon: Newspaper, tone: 'primary' as const, read: ({ cmsApi }: CountClients, signal: AbortSignal) => cmsApi.listContent('news', { pageSize: 1, signal }).then((result) => result.meta.total) },
  bulletins: { to: '/content/bulletins', label: 'weeklyBulletins', icon: BookOpen, tone: 'teal' as const, read: ({ cmsApi }: CountClients, signal: AbortSignal) => cmsApi.listBulletins({ pageSize: 1, signal }).then((result) => result.meta.total) },
  users: { to: '/users', label: 'users', icon: Users, tone: 'teal' as const, read: ({ api }: CountClients, signal: AbortSignal) => api.listUsers({ perPage: 1, signal }).then((result) => result.total) },
  roles: { to: '/access', label: 'rolesPermissions', icon: ShieldCheck, tone: 'primary' as const, read: ({ api }: CountClients, signal: AbortSignal) => api.listRoles(signal).then((result) => result.length) },
} as const
type CountKey = keyof typeof countCards

const shortcuts = [
  { to: '/secure', label: 'secureTransfer', icon: ShieldCheck },
  { to: '/content/recordings', label: 'memberVideos', icon: PlaySquare },
  { to: '/operations/registrations', label: 'registrations', icon: ClipboardList },
  { to: '/operations/meetings', label: 'meetings', icon: CalendarDays },
  { to: resourceListPath, label: 'resources', icon: MapPin },
] as const

const copy = {
  'zh-Hant': { tasks: '常用工作', failed: '無法載入計數', retry: (label: string) => `重試載入${label}` },
  'zh-Hans': { tasks: '常用工作', failed: '无法加载计数', retry: (label: string) => `重试加载${label}` },
  en: { tasks: 'Common tasks', failed: 'Count unavailable', retry: (label: string) => `Retry ${label}` },
  ja: { tasks: 'よく使う作業', failed: '件数を読み込めません', retry: (label: string) => `${label}を再読み込み` },
  ko: { tasks: '자주 하는 작업', failed: '건수를 불러올 수 없음', retry: (label: string) => `${label} 다시 불러오기` },
}

export function DashboardPage() {
  const { profile, operationsAccess } = useAuth()
  const { locale, messages } = useLocale()
  const canOpen = (route: keyof typeof routeCapabilities) => hasCapability(profile, routeCapabilities[route], operationsAccess)
  const content = (['news', 'bulletins'] as const).filter((key) => canOpen(countCards[key].to))
  const access = (['users', 'roles'] as const).filter((key) => canOpen(countCards[key].to))
  const availableShortcuts = shortcuts.flatMap(item => {
    const to = item.to === resourceListPath ? resourceWorkspaceEntry(canOpen) : canOpen(item.to) ? item.to : null
    return to ? [{ ...item, to }] : []
  })

  return (
    <section className="page-stack">
      <AdminPageHeader title={messages.overview} />
      {availableShortcuts.length ? <nav className="overview-group" aria-labelledby="overview-tasks">
        <h2 id="overview-tasks">{copy[locale].tasks}</h2>
        <div className="overview-shortcuts">{availableShortcuts.map(({ to, label, icon: Icon }) => (
          <Link className="text-link" key={to} to={to}><Icon size={17} aria-hidden="true" />{messages[label]}</Link>
        ))}</div>
      </nav> : null}
      {content.length ? <OverviewGroup title={messages.websiteContent} items={content} /> : null}
      {access.length ? <OverviewGroup title={messages.accountAccess} items={access} /> : null}
    </section>
  )
}

function OverviewGroup({ title, items }: { title: string; items: readonly CountKey[] }) {
  return (
    <section className="overview-group">
      <h2>{title}</h2>
      <div className="overview-links">
        {items.map((item) => <OverviewCard key={item} item={item} />)}
      </div>
    </section>
  )
}

function OverviewCard({ item }: { item: CountKey }) {
  const { api, cmsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const { to, label: labelKey, icon: Icon, tone, read } = countCards[item]
  const label = messages[labelKey]
  const labels = copy[locale]
  const [state, setState] = useState<CountState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setState({ status: 'loading' })
    void read({ api, cmsApi }, controller.signal)
      .then((count) => {
        if (!controller.signal.aborted) setState({ status: 'ready', count })
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: 'failed' })
      })
    return () => controller.abort()
  }, [api, cmsApi, profile?.id, read, attempt])

  return (
    <AdminStatLinkCard
      to={to}
      tone={tone}
      icon={<Icon size={19} aria-hidden="true" />}
      label={label}
      ariaLabel={state.status === 'ready' ? `${label} ${state.count}` : undefined}
      count={
        state.status === 'ready'
          ? state.count
          : state.status === 'loading'
            ? <span className="overview-count-loading" role="status">{messages.loading}</span>
            : null
      }
      footer={
        state.status === 'failed' ? (
          <div className="overview-count-error" style={{ padding: 0 }}>
            <span role="status">{labels.failed}</span>
            <Button size="sm" variant="secondary" aria-label={labels.retry(label)} onPress={() => setAttempt((value) => value + 1)}>{messages.tryAgain}</Button>
          </div>
        ) : null
      }
    />
  )
}

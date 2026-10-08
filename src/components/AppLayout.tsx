import { AccountMenu, Button, Drawer, ExpandableSearchField, Select, Toast } from '@hallelujahhomechurch/ui'
import { BookOpen, Building2, CalendarCheck, CalendarClock, ChevronDown, ClipboardList, FileText, LayoutDashboard, Mail, Menu, Newspaper, PlaySquare, ScrollText, ShieldCheck, Users, FolderCog, Warehouse } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { readRuntimeConfig } from '../auth/runtime-config'
import { displayAccountName } from '../lib/account-display'
import { hasCapability, hasPermission, routeCapabilities } from '../lib/access-control'
import { useLocale } from '../preferences/locale-context'
import { adminUiLocales, localeMetadata, type AdminUiLocale } from '../preferences/preferences'
import { mobileEditorTitleKey } from '../lib/admin-route-title'
import { LineBrowserNotice } from './LineBrowserNotice'

const navGroups = [
  { label: 'overview', collapsible: false, items: [{ to: '/', label: 'overview', icon: LayoutDashboard, globalOnly: true }] },
  { label: 'websiteContent', collapsible: true, items: [
    { to: '/content/pages', label: 'siteSettings', icon: FileText, capability: routeCapabilities['/content/pages'] },
    { to: '/content/news', label: 'newsNav', icon: Newspaper, capability: routeCapabilities['/content/news'] },
    { to: '/content/bulletins', label: 'weeklyBulletins', icon: BookOpen, capability: routeCapabilities['/content/bulletins'] },
    { to: '/content/recordings', label: 'memberVideos', icon: PlaySquare, capability: routeCapabilities['/content/recordings'] },
  ] },
  { label: 'messaging', collapsible: true, items: [
    { to: '/campaigns', label: 'newsletters', icon: Mail, capability: routeCapabilities['/campaigns'] },
    { to: '/campaign-schedules', label: 'schedules', icon: CalendarClock, capability: routeCapabilities['/campaign-schedules'] },
  ] },
  { label: 'accountAccess', collapsible: true, items: [
    { to: '/users', label: 'users', icon: Users, capability: routeCapabilities['/users'] },
    { to: '/access', label: 'rolesPermissions', icon: ShieldCheck, capability: routeCapabilities['/access'] },
    { to: '/service-principals', label: 'servicePrincipals', icon: ShieldCheck, capability: routeCapabilities['/service-principals'] },
    { to: '/data-requests', label: 'dataRequests', icon: ClipboardList, capability: routeCapabilities['/data-requests'], feature: 'dsr' },
    { to: '/audit', label: 'auditLog', icon: ScrollText, capability: routeCapabilities['/audit'] },
  ] },
  { label: 'membershipOrganization', collapsible: true, items: [
    { to: '/memberships', label: 'memberships', icon: Users, capability: routeCapabilities['/memberships'] },
    { to: '/memberships/organization-units', label: 'organizationUnits', icon: Building2, capability: routeCapabilities['/memberships'] },
  ] },
  { label: 'operationsManagement', collapsible: true, items: [
    { to: '/operations/meetings', label: 'meetings', icon: CalendarClock, capability: routeCapabilities['/operations/meetings'] },
    { to: '/operations/resources', label: 'resources', icon: Warehouse, capability: routeCapabilities['/operations/resources'] },
    { to: '/operations/reservations', label: 'reservations', icon: CalendarCheck, capability: routeCapabilities['/operations/reservations'] },
    { to: '/operations/media-sync', label: 'mediaSync', icon: FolderCog, capability: routeCapabilities['/operations/media-sync'] },
    { to: '/donations/sandbox', label: 'donationSandbox', icon: ShieldCheck, capability: routeCapabilities['/donations/sandbox'], feature: 'donationSandbox' },
  ] },
] as const

export function AppLayout({donationSandboxEnabled = readRuntimeConfig().donationSandboxEnabled === true, children}: {donationSandboxEnabled?: boolean; children?: ReactNode}) {
	const { capabilities, profile, logout, logoutError } = useAuth()
  const { locale, messages } = useLocale()
  const location = useLocation()
  const displayName = displayAccountName(profile, messages.memberFallback)
  const runtimeConfig = readRuntimeConfig()
  const mobileTitleKey = mobileEditorTitleKey(location.pathname)
  const mobileTitle = mobileTitleKey ? messages[mobileTitleKey] : null

  return (
    <div className="admin-shell">
      <aside className="sidebar">
        <a className="brand" href="/">
          <img src="/assets/brand/logo.png" alt="" />
          <strong>{messages.brand}</strong>
        </a>

        <Navigation dsrEnabled={capabilities?.dsr.enabled === true} donationSandboxEnabled={donationSandboxEnabled} />
        <SidebarFooter />
      </aside>

      <div className="admin-content">
        <header className="account-header">
          <Drawer
            closeLabel={messages.closeNavigation}
            header={
              <div className="brand mobile-navigation-brand">
                <img src="/assets/brand/logo.png" alt="" />
                <strong>{messages.brand}</strong>
              </div>
            }
            placement="left"
            title={messages.adminNavigation}
            trigger={
              <Button aria-label={messages.openNavigation} className="mobile-navigation-trigger" variant="ghost">
                <Menu size={21} aria-hidden="true" />
              </Button>
            }
          >
            {(close) => (
              <div className="mobile-navigation-body">
                <Navigation className="mobile-navigation-links" dsrEnabled={capabilities?.dsr.enabled === true} donationSandboxEnabled={donationSandboxEnabled} label={messages.adminNavigation} onNavigate={close} />
                <SidebarFooter className="mobile-navigation-footer" />
              </div>
            )}
          </Drawer>
          {mobileTitle ? (
            <div className="mobile-shell-brand mobile-shell-brand--context"><strong>{mobileTitle}</strong></div>
          ) : (
            <a className="mobile-shell-brand" href="/">
              <img src="/assets/brand/logo.png" alt="" />
              <strong>{messages.brand}</strong>
            </a>
          )}
          <HeaderSearch />
          <AccountMenu
            labels={{
              menu: messages.accountMenu,
              greeting: `Hi ${displayName}`,
              manageAccount: messages.manageAccount,
              signOut: messages.signOut,
            }}
            links={[
              { id: 'official-site', label: messages.officialSite, href: `${runtimeConfig.publicSiteUrl}/${locale}` },
              { id: 'projection', label: messages.projectionSystem, href: 'https://client.alive.org.tw/', newWindow: { label: messages.projectionWindowLabel, blockedMessage: messages.projectionPopupBlocked } },
            ]}
            manageAccountHref={`${runtimeConfig.accountSiteUrl}/profile`}
            onSignOut={() => void logout()}
            user={{
              name: displayName,
              email: profile?.email ?? '',
              avatarUrl: profile ? profile.avatar_url : '/assets/brand/account-placeholder.svg',
            }}
          />
					{logoutError ? <div className="auth-error-toast"><Toast tone="danger">{logoutError}</Toast></div> : null}
        </header>
        <LineBrowserNotice />
        <main className="workspace">
          {children ?? <Outlet />}
        </main>
      </div>
    </div>
  )
}

function SidebarFooter({ className = '' }: { className?: string }) {
  const { locale, messages, setLocale } = useLocale()
  const { publicSiteUrl } = readRuntimeConfig()
  return (
    <footer className={`sidebar-footer ${className}`.trim()}>
      <div className="sidebar-legal-links">
        <a href={`${publicSiteUrl}/${locale}/privacy-policy`} rel="noopener noreferrer" target="_blank">{messages.privacy}</a>
        <span aria-hidden="true">/</span>
        <a href={`${publicSiteUrl}/${locale}/terms-of-use`} rel="noopener noreferrer" target="_blank">{messages.terms}</a>
      </div>
      <Select
        className="admin-locale-select"
        hideLabel
        items={adminUiLocales.map((code) => {
          const metadata = localeMetadata.find((item) => item.code === code)!
          return { id: code, label: metadata.shortLabel, ariaLabel: metadata.nativeLabel }
        })}
        label={messages.languages}
        selectedKey={locale}
        variant="utility"
        onSelectionChange={(key) => setLocale(key as AdminUiLocale)}
      />
    </footer>
  )
}

function HeaderSearch() {
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const { messages } = useLocale()
  const isNotificationRoute = ['/campaigns', '/campaign-schedules'].includes(location.pathname)
  const isMediaSyncRoute = location.pathname === '/operations/media-sync'
  const isMediaSyncDetail = location.pathname.startsWith('/operations/media-sync/')
  const isMemberList = location.pathname === '/memberships'
  const isOrganizationRoute = location.pathname === '/memberships/organization-units' || (location.pathname.startsWith('/memberships/organization-units/') && !location.pathname.endsWith('/new'))
  const isAuditRoute = location.pathname === '/audit'
  const searchKey = location.pathname === '/users' ? 'search' : ['/content/news', '/content/bulletins', '/access', '/campaigns', '/campaign-schedules', '/operations/media-sync', '/audit'].includes(location.pathname) || isMediaSyncDetail || isMemberList || isOrganizationRoute ? 'q' : null
  const label = searchKey === 'search' || isMemberList ? messages.searchUsers : isNotificationRoute ? messages.searchNotifications : isAuditRoute ? messages.searchAudit : isMediaSyncDetail ? messages.searchMediaLibrary : isMediaSyncRoute ? messages.searchMediaCollections : messages.searchContent
  const placeholder = searchKey === 'search' || isMemberList ? messages.searchUsersPlaceholder : isNotificationRoute ? messages.searchNotificationsPlaceholder : isAuditRoute ? messages.searchAuditPlaceholder : isMediaSyncDetail ? messages.searchMediaLibrary : isMediaSyncRoute ? messages.searchMediaCollectionsPlaceholder : messages.searchContentPlaceholder
  const parameterValue = searchKey ? searchParams.get(searchKey) ?? '' : ''
  const [value, setValue] = useState(parameterValue)

  useEffect(() => setValue(parameterValue), [location.pathname, parameterValue])

  useEffect(() => {
    if (!searchKey || value.trim() === parameterValue) return
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(searchParams)
      if (value.trim()) next.set(searchKey, value.trim())
      else next.delete(searchKey)
      next.delete('page')
      setSearchParams(next, { replace: true })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [parameterValue, searchKey, searchParams, setSearchParams, value])

  if (!searchKey) return null
  return (
    <ExpandableSearchField
      label={label}
      submitLabel={label}
      clearLabel={messages.clearSearch}
      placeholder={placeholder}
      value={value}
      onChange={setValue}
      onClear={() => setValue('')}
      mobileBehavior="header-overlay"
    />
  )
}

function Navigation({ className = '', dsrEnabled, donationSandboxEnabled, label = 'Admin', onNavigate }: { className?: string; dsrEnabled: boolean; donationSandboxEnabled: boolean; label?: string; onNavigate?: () => void }) {
  const { operationsAccess, profile, navigation } = useAuth()
  const { messages, locale } = useLocale()
  const location = useLocation()
  const groups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => (navigation ? Object.values(navigation.sources).some(source => source.ids.includes(item.to)) : (!('globalOnly' in item) || !item.globalOnly || hasPermission(profile, '*')) && (!('capability' in item) || hasCapability(profile, item.capability, operationsAccess))) && (!('feature' in item) || (item.feature === 'dsr' ? dsrEnabled : donationSandboxEnabled))),
    }))
    .filter((group) => group.items.length > 0 || group.label === 'operationsManagement' && import.meta.env.VITE_SERVICE_DUTIES_ENABLED === 'true' && hasCapability(profile, routeCapabilities['/operations/service'], operationsAccess))

  const links = (group: (typeof groups)[number]) => (
    <div className="sidebar-nav-links">
      {group.label === 'operationsManagement' && import.meta.env.VITE_SERVICE_DUTIES_ENABLED === 'true' && hasCapability(profile, routeCapabilities['/operations/service'], operationsAccess) ? <NavLink to="/operations/service" onClick={onNavigate}><CalendarCheck size={18} aria-hidden="true"/><span>{locale === 'en' ? 'Service roster' : '服事班表'}</span></NavLink> : null}
      {group.items.map((item) => {
        const Icon = item.icon
        return (
          <NavLink key={item.to} to={item.to} end={item.to === '/' || item.to === '/memberships'} onClick={onNavigate}>
            <Icon size={18} aria-hidden="true" />
            <span>{messages[item.label]}</span>
          </NavLink>
        )
      })}
    </div>
  )

  return (
    <nav className={`sidebar-nav ${className}`.trim()} aria-label={label}>
      {groups.map((group) => group.collapsible ? (
        <NavigationDisclosure
          active={group.items.some((item) => location.pathname.startsWith(item.to))}
          key={group.label}
          label={messages[group.label]}
        >
          {links(group)}
        </NavigationDisclosure>
      ) : (
        <section className="sidebar-nav-group" key={group.label}>
          {links(group)}
        </section>
      ))}
    </nav>
  )
}

function NavigationDisclosure({ active, children, label }: { active: boolean; children: ReactNode; label: string }) {
  const [open, setOpen] = useState(active)

  useEffect(() => {
    if (active) setOpen(true)
  }, [active])

  return (
    <details
      className="sidebar-nav-group sidebar-nav-disclosure"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="sidebar-nav-group-label">
        <span>{label}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </summary>
      {children}
    </details>
  )
}

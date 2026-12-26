import { useTransferCount } from '../features/secure-transfer/poll'
import { resourceListPath, resourceWorkspaceEntry } from '../pages/operations/resource-routes'
import { rosterLabels } from '../pages/operations/booking-roster-labels'
import { emailCorrectionMessages } from '../features/email-correction/messages'
import { Button, Drawer, ExpandableSearchField, ProductAccountMenu, Select, Toast } from '@hallelujahhomechurch/ui'
import { BookOpen, Building2, CalendarClock, ChevronDown, ClipboardList, FileText, LayoutDashboard, Mail, Menu, Newspaper, PlaySquare, ScrollText, ShieldCheck, Users, FolderCog, Warehouse } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom'

import { AdminHeaderContext } from './admin-header-context'
import { useAuth } from '../auth/auth-context'
import { readRuntimeConfig, recordingTraceEnabled } from '../auth/runtime-config'
import { displayAccountName } from '../lib/account-display'
import { canReviewEmailCorrection, hasCapability, hasConsoleAccess, hasPermission, routeCapabilities } from '../lib/access-control'
import { useLocale } from '../preferences/locale-context'
import { adminUiLocales, localeMetadata, type AdminUiLocale } from '../preferences/preferences'
import { isMediaWorkspacePath, mobileEditorTitleKey } from '../lib/admin-route-title'

const navGroups = [
  { label: 'overview', collapsible: false, items: [{ to: '/', label: 'overview', icon: LayoutDashboard, globalOnly: true }] },
  { label: 'websiteContent', collapsible: true, items: [
    { to: '/content/pages', label: 'siteSettings', icon: FileText, capability: routeCapabilities['/content/pages'] },
    { to: '/content/news', label: 'newsNav', icon: Newspaper, capability: routeCapabilities['/content/news'] },
    { to: '/content/bulletins', label: 'weeklyBulletins', icon: BookOpen, capability: routeCapabilities['/content/bulletins'] },
    { to: '/content/recordings', label: 'memberVideos', icon: PlaySquare, capability: routeCapabilities['/content/recordings'] },
  ] },
  { label: 'messaging', collapsible: true, items: [
    { to: '/secure', label: 'secureInbox', icon: ShieldCheck, capability: routeCapabilities['/secure'] },
    { to: '/campaigns', label: 'newsletters', icon: Mail, capability: routeCapabilities['/campaigns'] },
    { to: '/campaign-schedules', label: 'schedules', icon: CalendarClock, capability: routeCapabilities['/campaign-schedules'] },
  ] },
  { label: 'accountAccess', collapsible: true, items: [
    { to: '/data-requests', label: 'users', icon: FileText, capability: routeCapabilities['/data-requests'], feature: 'emailCorrection' },
    { to: '/users', label: 'users', icon: Users, capability: routeCapabilities['/users'] },
    { to: '/access', label: 'rolesPermissions', icon: ShieldCheck, capability: routeCapabilities['/access'] },
    { to: '/service-principals', label: 'servicePrincipals', icon: ShieldCheck, capability: routeCapabilities['/service-principals'] },
    { to: '/audit', label: 'auditLog', icon: ScrollText, capability: routeCapabilities['/audit'] },
  ] },
  { label: 'membershipOrganization', collapsible: true, items: [
    { to: '/memberships', label: 'memberships', icon: Users, capability: routeCapabilities['/memberships'] },
    { to: '/memberships/organization-units', label: 'organizationUnits', icon: Building2, capability: routeCapabilities['/memberships'] },
  ] },
  { label: 'operationsManagement', collapsible: true, items: [
    { to: '/operations/registrations', label: 'registrations', icon: ClipboardList, capability: routeCapabilities['/operations/registrations'] },
    { to: '/operations/meetings', label: 'meetings', icon: CalendarClock, capability: routeCapabilities['/operations/meetings'] },
    { to: '/operations/resources', label: 'resources', icon: Warehouse, capability: routeCapabilities['/operations/resources'] },
    { to: '/line-harness', label: 'lineHarness', icon: FolderCog, capability: routeCapabilities['/line-harness'] },
    { to: '/donations/sandbox', label: 'donationSandbox', icon: ShieldCheck, capability: routeCapabilities['/donations/sandbox'], feature: 'donationSandbox' },
  ] },
] as const

export function AppLayout({donationSandboxEnabled = readRuntimeConfig().donationSandboxEnabled === true, children}: {donationSandboxEnabled?: boolean; children?: ReactNode}) {
	const { status, isBootstrapping, authorizationStatus, profile, operationsAccess, logout, logoutError } = useAuth()
  const count = useTransferCount()
  // Safari may leave less than a single input row between the tab strip
  // and the keyboard after rotating. Only intervene on a width change.
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    let width = viewport.width
    let anchor: HTMLElement | undefined
    let timer: number | undefined
    const reset = () => {
      anchor = undefined
      window.clearTimeout(timer)
    }
    const resize = () => {
      const changed = width !== viewport.width
      width = viewport.width
      if (!changed || viewport.scale !== 1) return
      const field = anchor ?? document.activeElement
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
          || !field.closest('.operations-field, .content-field, .account-header .hhc-expandable-search__field') || !field.matches('input:not([type]), input:is([type=text],[type=search],[type=tel],[type=email],[type=url],[type=number]), textarea')) return
      const reveal = () => {
        if (field.isConnected && !document.hidden && viewport.scale === 1 &&
            (document.activeElement === field || (anchor === field && document.activeElement === document.body))) {
          field.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
        }
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (document.hidden || viewport.scale !== 1) return
        if (viewport.height < 120 && document.activeElement === field) {
          field.blur()
          anchor = field
          // Wait for Safari to finish restoring the layout viewport.
          timer = window.setTimeout(reveal, 350)
        } else if (anchor || window.innerHeight - viewport.height > 120) reveal()
      }, 300)
    }
    viewport.addEventListener('resize', resize)
    document.addEventListener('pointerdown', reset, true)
    document.addEventListener('focusin', reset)
    return () => {
      viewport.removeEventListener('resize', resize)
      document.removeEventListener('pointerdown', reset, true)
      document.removeEventListener('focusin', reset)
      reset()
    }
  }, [])

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [leadingSlot, setLeadingSlot] = useState<HTMLDivElement | null>(null)
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null)
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!drawerOpen || !window.matchMedia) return
    const query = window.matchMedia('(max-width: 960px)')
    const closeOnDesktop = () => { if (!query.matches) setDrawerOpen(false) }
    query.addEventListener('change', closeOnDesktop)
    return () => query.removeEventListener('change', closeOnDesktop)
  }, [drawerOpen])
  const { locale, messages } = useLocale()
  const location = useLocation()
  const verifiedProfile = status === 'authenticated' && !isBootstrapping ? profile : null
  const displayName = displayAccountName(verifiedProfile, messages.memberFallback)
  const { publicSiteUrl, accountSiteUrl, bookingSiteUrl } = readRuntimeConfig()
  const membershipId = operationsAccess?.status === 'available' ? operationsAccess.snapshot.churchMembership?.membershipId : undefined
  const canSendTransfer = authorizationStatus === 'available' && typeof membershipId === 'string' && membershipId.trim() !== ''
    && (publicSiteUrl === 'https://www.alive.org.tw' || publicSiteUrl === 'https://www-test.alive.org.tw')
  const mobileTitleKey = mobileEditorTitleKey(location.pathname)
  const mobileTitle = /^\/operations\/resources\/rosters(?:\/|$)/.test(location.pathname)
    ? rosterLabels[locale].title : mobileTitleKey ? messages[mobileTitleKey] : null

  return (
    <div className="admin-shell">
      <aside className="sidebar">
        <a className="brand" href="/">
          <img src="/assets/brand/logo.png" alt="" />
          <strong>{messages.brand}</strong>
        </a>

        <Navigation count={count} donationSandboxEnabled={donationSandboxEnabled} />
        <SidebarFooter />
      </aside>

      <div className="admin-content">
        <header className="account-header">
          <Drawer
            isOpen={drawerOpen}
            onOpenChange={setDrawerOpen}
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
                <Navigation count={count} className="mobile-navigation-links" donationSandboxEnabled={donationSandboxEnabled} label={messages.adminNavigation} onNavigate={close} />
                <SidebarFooter className="mobile-navigation-footer" />
              </div>
            )}
          </Drawer>
          <div className="admin-header-leading" ref={setLeadingSlot} />
          {mobileTitle ? (
            <div className="mobile-shell-brand mobile-shell-brand--context"><strong>{mobileTitle}</strong></div>
          ) : (
            <a className="mobile-shell-brand" href="/">
              <img src="/assets/brand/logo.png" alt="" />
              <strong>{messages.brand}</strong>
            </a>
          )}
          <div className="admin-header-trailing">
            <div className="admin-header-search" ref={setSearchSlot} />
            <HeaderSearch />
            <div className="admin-header-actions" ref={setActionsSlot} />
            {verifiedProfile ? (
              <ProductAccountMenu
                key={verifiedProfile.id}
                labels={{
                  menu: messages.accountMenu,
                  greeting: displayName,
                  signOut: messages.signOut,
                }}
                destinations={{
                  website: { label: messages.officialSite, href: `${publicSiteUrl}/${locale}` },
                  account: { label: messages.menuAccount, href: `${accountSiteUrl}/profile` },
                  booking: bookingSiteUrl ? { label: messages.menuBooking, href: `${bookingSiteUrl}/` } : undefined,
                  secureTransfer: canSendTransfer ? { label: messages.secureTransfer, href: `${publicSiteUrl}/${locale}/secure` } : undefined,
                  admin: authorizationStatus === 'available' && hasConsoleAccess(verifiedProfile, operationsAccess)
                    ? { label: messages.menuAdmin, href: '/' } : undefined,
                }}
                onSignOut={() => void logout()}
                user={{
                  name: displayName,
                  email: verifiedProfile.email,
                  avatarUrl: verifiedProfile.avatar_url,
                }}
              />
            ) : null}
          </div>
					{logoutError ? <div className="auth-error-toast"><Toast tone="danger">{logoutError}</Toast></div> : null}
        </header>
        <main className="workspace">
          <AdminHeaderContext.Provider value={{ leading: leadingSlot, search: searchSlot, actions: actionsSlot }}>
            {children ?? <Outlet />}
          </AdminHeaderContext.Provider>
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
  const isMemberList = location.pathname === '/memberships'
  const isOrganizationRoute = location.pathname === '/memberships/organization-units' || (location.pathname.startsWith('/memberships/organization-units/') && !location.pathname.endsWith('/new'))
  const isAuditRoute = location.pathname === '/audit'
  const searchKey = location.pathname === '/users' ? 'search' : ['/content/news', '/content/bulletins', '/access', '/campaigns', '/campaign-schedules', '/audit'].includes(location.pathname) || isMemberList || isOrganizationRoute ? 'q' : null
  const type = searchParams.get('type')
  const context = location.pathname === '/access' ? messages.searchRole
    : !isOrganizationRoute ? null
    : location.pathname === '/memberships/organization-units' || type === 'unit' ? messages.searchUnits
    : type === 'member' ? messages.searchMember : type === 'responsibility' ? messages.searchResponsible : messages.searchDirectory
  const label = searchKey === 'search' || isMemberList ? messages.searchUsers : isNotificationRoute ? messages.searchNotifications : isAuditRoute ? messages.searchAudit : messages.searchContent
  const placeholder = searchKey === 'search' || isMemberList ? messages.searchUsersPlaceholder : isNotificationRoute ? messages.searchNotificationsPlaceholder : isAuditRoute ? messages.searchAuditPlaceholder : messages.searchContentPlaceholder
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
      label={context ?? label}
      submitLabel={context ?? label}
      clearLabel={messages.clearSearch}
      placeholder={context ?? placeholder}
      value={value}
      onChange={setValue}
      onClear={() => setValue('')}
      mobileBehavior="header-overlay"
    />
  )
}

function Navigation({ count, className = '', donationSandboxEnabled, label = 'Admin', onNavigate }: { count?: number; className?: string; donationSandboxEnabled: boolean; label?: string; onNavigate?: () => void }) {
  const { api, operationsAccess, profile, navigation, status, authorizationStatus } = useAuth()
  const [correctionEnabled, setCorrectionEnabled] = useState(false)
  const correctionEligible = status === 'authenticated' && authorizationStatus === 'available' && canReviewEmailCorrection(profile)
  useEffect(() => {
    setCorrectionEnabled(false)
    if (!correctionEligible || !('dataRequests' in api)) return
    let active = true
    void api.dataRequests.capability().then(result => { if (active) setCorrectionEnabled(result.dataRequests.emailCorrection.enabled) }).catch(() => {})
    return () => { active = false }
  }, [api, correctionEligible])
  const { messages } = useLocale()
  const location = useLocation()
  const { locale } = useLocale()
  const hasNavigationId = (path: string) => Boolean(navigation && Object.values(navigation.sources).some(source => source.ids.includes(path)))
  const workspaceEntry = resourceWorkspaceEntry(path =>
    navigation ? hasNavigationId(path) : hasCapability(profile, routeCapabilities[path], operationsAccess))
  function investigationEntry(path: string) {
    if (path !== '/content/bulletins' && path !== '/content/recordings') return
    if (path === '/content/recordings' && !recordingTraceEnabled) return
    const target = path === '/content/bulletins' ? '/content/bulletins/investigations' : '/content/recordings/investigations'
    if (status !== 'authenticated' || authorizationStatus !== 'available' || hasCapability(profile, routeCapabilities[path])) return
    if (hasCapability(profile, routeCapabilities[target]) && (!navigation || hasNavigationId(target))) return target
  }
  const groups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(item => {
        if (item.to === '/secure' || item.to === '/operations/registrations') {
          return status === 'authenticated' && authorizationStatus === 'available' && hasCapability(profile, item.capability, operationsAccess)
        }
        if (investigationEntry(item.to)) return true
        if (item.to === resourceListPath) return Boolean(workspaceEntry)
        if (item.to === '/data-requests') {
          return correctionEnabled && correctionEligible && (!navigation || navigation.sources.account?.ids.includes(item.to))
        }
        if ('feature' in item && !donationSandboxEnabled) return false
        if (navigation) return hasNavigationId(item.to)
        if ('globalOnly' in item) return hasPermission(profile, '*')
        return hasCapability(profile, item.capability, operationsAccess)
      }),
    }))
    .filter((group) => group.items.length > 0)

  const mediaWorkspaceActive = isMediaWorkspacePath(location.pathname)
  const links = (group: (typeof groups)[number]) => (
    <div className="sidebar-nav-links">
      {group.items.map((item) => {
        const Icon = item.icon
        const target = investigationEntry(item.to)
        const investigationTitle = target && mobileEditorTitleKey(target)
        const content = <>
          <Icon size={18} aria-hidden="true" />
          <span>{investigationTitle ? messages[investigationTitle] : item.to === '/data-requests' ? emailCorrectionMessages[locale].adminTitle : messages[item.label]}{item.to === '/secure' && count ? ' (' + count + ')' : ''}</span>
        </>
        return item.to === '/content/recordings' ? (
          <Link key={item.to} to={target ?? item.to} className={mediaWorkspaceActive ? 'active' : undefined}
            aria-current={mediaWorkspaceActive ? 'page' : undefined} onClick={onNavigate}>{content}</Link>
        ) : (
          <NavLink key={item.to} to={item.to === resourceListPath ? workspaceEntry ?? resourceListPath : target ?? item.to} end={item.to === '/' || item.to === '/memberships'} onClick={onNavigate}>{content}</NavLink>
        )
      })}
    </div>
  )

  return (
    <nav className={`sidebar-nav ${className}`.trim()} aria-label={label}>
      {groups.map((group) => group.collapsible ? (
        <NavigationDisclosure
          active={group.items.some((item) => item.to === '/content/recordings' ? mediaWorkspaceActive : location.pathname.startsWith(item.to))}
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

export type MobileEditorTitleKey =
  | 'createNewsletter'
  | 'newsletters'
  | 'createSchedule'
  | 'schedules'
  | 'latestNews'
  | 'weeklyBulletins'
  | 'memberVideos'
  | 'recordingAnalytics'
  | 'liveBroadcasts'
  | 'liveControlRoom'
  | 'bulletinInvestigations'
  | 'recordingInvestigations'
  | 'siteSettings'
  | 'users'
  | 'rolesPermissions'
  | 'servicePrincipals'
  | 'lineHarness'
  | 'meetings'
  | 'resources'
  | 'reservations'

export function isMediaWorkspacePath(pathname: string): boolean {
  return /^\/content\/(?:recordings|broadcasts|studio)(?:\/|$)/.test(pathname)
}

export function mobileEditorTitleKey(pathname: string): MobileEditorTitleKey | null {
  if (pathname === '/campaigns/new') return 'createNewsletter'
  if (/^\/campaigns\/[^/]+$/.test(pathname)) return 'newsletters'
  if (pathname === '/campaign-schedules/new') return 'createSchedule'
  if (/^\/campaign-schedules\/[^/]+$/.test(pathname)) return 'schedules'
  if (/^\/content\/news\/[^/]+$/.test(pathname)) return 'latestNews'
  if (pathname === '/content/bulletins/investigations') return 'bulletinInvestigations'
  if (pathname === '/content/recordings/investigations') return 'recordingInvestigations'
  if (/^\/content\/recordings\/analytics\/?$/i.test(pathname)) return 'recordingAnalytics'
  if (/^\/content\/bulletins\/[^/]+$/.test(pathname)) return 'weeklyBulletins'
  if (/^\/content\/recordings(?:\/[^/]+)?$/.test(pathname)) return 'memberVideos'
  if (pathname === '/content/broadcasts') return 'liveBroadcasts'
  if (/^\/content\/(?:broadcasts|studio)\/[^/]+$/.test(pathname)) return 'liveControlRoom'
  if (/^\/content\/pages\/[^/]+(?:\/(?:history|videos)\/(?:new|[^/]+))?$/.test(pathname)) return 'siteSettings'
  if (/^\/users\/[^/]+$/.test(pathname)) return 'users'
  if (/^\/service-principals\/[^/]+$/.test(pathname)) return 'servicePrincipals'
  if (/^\/access\/roles\/[^/]+$/.test(pathname)) return 'rolesPermissions'
  if (pathname === '/line-harness' || pathname === '/line-harness/setup') return 'lineHarness'
  if (/^\/operations\/meetings\/(?:new|[^/]+)$/.test(pathname)) return 'meetings'
  if (/^\/operations\/resources\/reservations(?:\/[^/]+)?$/.test(pathname)) return 'reservations'
  if (/^\/operations\/resources\/[^/]+(?:\/edit)?$/.test(pathname)) return 'resources'
  return null
}

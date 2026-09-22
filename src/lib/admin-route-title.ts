export type MobileEditorTitleKey =
  | 'createNewsletter'
  | 'newsletters'
  | 'createSchedule'
  | 'schedules'
  | 'latestNews'
  | 'weeklyBulletins'
  | 'bulletinInvestigations'
  | 'siteSettings'
  | 'users'
  | 'rolesPermissions'
  | 'mediaSync'
  | 'meetings'

export function mobileEditorTitleKey(pathname: string): MobileEditorTitleKey | null {
  if (pathname === '/campaigns/new') return 'createNewsletter'
  if (/^\/campaigns\/[^/]+$/.test(pathname)) return 'newsletters'
  if (pathname === '/campaign-schedules/new') return 'createSchedule'
  if (/^\/campaign-schedules\/[^/]+$/.test(pathname)) return 'schedules'
  if (/^\/content\/news\/[^/]+$/.test(pathname)) return 'latestNews'
  if (pathname === '/content/bulletins/investigations') return 'bulletinInvestigations'
  if (/^\/content\/bulletins\/[^/]+$/.test(pathname)) return 'weeklyBulletins'
  if (/^\/content\/pages\/[^/]+(?:\/(?:history|videos)\/(?:new|[^/]+))?$/.test(pathname)) return 'siteSettings'
  if (/^\/users\/[^/]+$/.test(pathname)) return 'users'
  if (/^\/access\/roles\/[^/]+$/.test(pathname)) return 'rolesPermissions'
  if (/^\/operations\/media-sync\/[^/]+$/.test(pathname)) return 'mediaSync'
  if (/^\/operations\/meetings\/(?:new|[^/]+)$/.test(pathname)) return 'meetings'
  return null
}

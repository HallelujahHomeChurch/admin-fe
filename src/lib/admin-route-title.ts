export type MobileEditorTitleKey =
  | 'createNewsletter'
  | 'newsletters'
  | 'createSchedule'
  | 'schedules'
  | 'latestNews'
  | 'weeklyBulletins'
  | 'history'
  | 'kingdomJoy'
  | 'siteSettings'
  | 'users'
  | 'rolesPermissions'
  | 'mediaSync'

export function mobileEditorTitleKey(pathname: string): MobileEditorTitleKey | null {
  if (pathname === '/campaigns/new') return 'createNewsletter'
  if (/^\/campaigns\/[^/]+$/.test(pathname)) return 'newsletters'
  if (pathname === '/campaign-schedules/new') return 'createSchedule'
  if (/^\/campaign-schedules\/[^/]+$/.test(pathname)) return 'schedules'
  if (/^\/content\/news\/[^/]+$/.test(pathname)) return 'latestNews'
  if (/^\/content\/bulletins\/[^/]+$/.test(pathname)) return 'weeklyBulletins'
  if (/^\/content\/history\/[^/]+$/.test(pathname)) return 'history'
  if (/^\/content\/videos\/[^/]+$/.test(pathname)) return 'kingdomJoy'
  if (/^\/content\/pages\/[^/]+$/.test(pathname)) return 'siteSettings'
  if (/^\/users\/[^/]+$/.test(pathname)) return 'users'
  if (/^\/access\/roles\/[^/]+$/.test(pathname)) return 'rolesPermissions'
  if (/^\/media-sync\/[^/]+$/.test(pathname)) return 'mediaSync'
  return null
}

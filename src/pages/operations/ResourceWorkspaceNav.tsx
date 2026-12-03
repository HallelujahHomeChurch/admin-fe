import { NavLink } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasCapability, routeCapabilities } from '../../lib/access-control'
import { useLocale } from '../../preferences/locale-context'
import { resourceLabels } from './resource-labels'
import { reservationListPath, resourceListPath } from './resource-routes'
import './resource-workspace-nav.css'

const listLabels = {
  'zh-Hant': '資源清單',
  'zh-Hans': '资源列表',
  en: 'Resource list',
} as const

export function ResourceWorkspaceNav() {
  const { profile, operationsAccess } = useAuth()
  const { locale, messages } = useLocale()
  const title = resourceLabels[locale].title
  return <header>
    <h1 className="sr-only">{title}</h1>
    <nav className="resource-workspace-nav" aria-label={title}>
      {hasCapability(profile, routeCapabilities[resourceListPath], operationsAccess) &&
        <NavLink end to={resourceListPath}>{listLabels[locale]}</NavLink>}
      {hasCapability(profile, routeCapabilities[reservationListPath], operationsAccess) &&
        <NavLink to={reservationListPath}>{messages.reservations}</NavLink>}
    </nav>
  </header>
}

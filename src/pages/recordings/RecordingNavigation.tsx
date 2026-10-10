import { NavLink } from 'react-router-dom'
import { useLocale } from '../../preferences/locale-context'

export function RecordingNavigation() {
  const { locale } = useLocale()
  return <nav className="recording-navigation" aria-label={locale === 'en' ? 'Video management' : '影音管理'}>
    <NavLink to="/content/recordings" end>{locale === 'en' ? 'Recordings' : locale === 'zh-Hans' ? '录影' : '錄影'}</NavLink>
    <NavLink to="/content/broadcasts" end>{locale === 'en' ? 'Broadcasts' : locale === 'zh-Hans' ? '直播场次' : '直播場次'}</NavLink>
  </nav>
}

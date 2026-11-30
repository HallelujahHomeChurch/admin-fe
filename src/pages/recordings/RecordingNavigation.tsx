import {Tabs} from '@hallelujahhomechurch/ui'
import type {ReactNode} from 'react'
import {matchPath,useLocation,useNavigate} from 'react-router-dom'
import {useLocale} from '../../preferences/locale-context'
import {recordingAnalyticsPath} from './recording-analytics-query'

export function RecordingNavigation({children, actions}: {children: ReactNode; actions?: ReactNode}) {
  const {locale, messages} = useLocale()
  const {pathname} = useLocation()
  const navigate = useNavigate()
  const tabs = [
    {id: '/content/recordings', label: locale === 'en' ? 'Recordings' : locale === 'zh-Hans' ? '录影' : '錄影'},
    {id: '/content/broadcasts', label: locale === 'en' ? 'Live' : '直播'},
    {id: recordingAnalyticsPath, label: messages.recordingAnalytics},
  ]
  const selected = tabs.find(tab => matchPath(tab.id, pathname))?.id ?? '/content/recordings'
  return (
    <div className={actions ? 'recording-library' : 'recording-library recording-library--no-actions'}>
      {actions ? <div className="recording-library-actions">{actions}</div> : null}
      <Tabs label={locale === 'en' ? 'Video management' : '影音管理'} selectedKey={selected}
        onSelectionChange={key => {
          const tab = tabs.find(value => value.id === key)
          if (tab && tab.id !== selected) navigate(tab.id)
        }}
        items={tabs.map(tab => ({...tab, content: tab.id === selected ? children : null}))} />
    </div>
  )
}

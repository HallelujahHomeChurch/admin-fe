import {Tabs} from '@hallelujahhomechurch/ui'
import type {ReactNode} from 'react'
import {useLocation,useNavigate} from 'react-router-dom'
import {useLocale} from '../../preferences/locale-context'
export function RecordingNavigation({children,actions}:{children:ReactNode;actions:ReactNode}){
 const {locale,messages}=useLocale(),{pathname}=useLocation(),navigate=useNavigate(),selected=pathname==='/content/broadcasts'?'live':'recordings'
 return <div className="recording-library"><div className="recording-library-actions">{actions}</div><Tabs label={locale==='en'?'Video management':'影音管理'} selectedKey={selected} onSelectionChange={key=>navigate(key==='live'?'/content/broadcasts':'/content/recordings')} items={[{id:'recordings',label:locale==='en'?'Recordings':locale==='zh-Hans'?'录影':'錄影',content:selected==='recordings'?children:null},{id:'live',label:messages.liveBroadcasts,content:selected==='live'?children:null}]}/></div>
}

import {Button} from '@hallelujahhomechurch/ui'
import {useId,type ReactNode} from 'react'
import {useLocale} from '../../preferences/locale-context'
import {studioRoomLabels} from './studio-labels'
import {chatText} from './studio-chat-labels'

type MonitorPanel='chat'|'information'

export function StudioMonitorLayout({preview,information,chat,panel,onPanelChange}:{
 panel:MonitorPanel
 onPanelChange:(panel:MonitorPanel)=>void
 preview:ReactNode
 information:ReactNode
 chat:ReactNode
}){
 const {locale}=useLocale(),text=studioRoomLabels[locale]
 const id=useId()
 return <div className="studio-workspace">
  <div className="studio-workspace-grid" data-panel={panel}>
   <div className="studio-workspace-preview">{preview}</div>
   <div className="studio-workspace-switch" role="group" aria-label={text.monitoring}>
    <Button variant={panel==='chat'?'secondary':'tertiary'} aria-pressed={panel==='chat'}
      aria-controls={`${id}-chat`} onPress={()=>onPanelChange('chat')}>{chatText[locale].title}</Button>
    <Button variant={panel==='information'?'secondary':'tertiary'} aria-pressed={panel==='information'}
      aria-controls={`${id}-information`} onPress={()=>onPanelChange('information')}>{text.information}</Button>
   </div>
   <div className="studio-workspace-information" id={`${id}-information`} onFocusCapture={()=>onPanelChange('information')}>{information}</div>
   <div className="studio-workspace-chat" id={`${id}-chat`} onFocusCapture={()=>onPanelChange('chat')}>{chat}</div>
  </div>
 </div>
}

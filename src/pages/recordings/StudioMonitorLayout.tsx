import {Button} from '@hallelujahhomechurch/ui'
import {ArrowLeft,Calendar,Radio} from 'lucide-react'
import {useId,useRef,type FocusEvent,type ReactNode} from 'react'
import {Link} from 'react-router-dom'
import {useLocale} from '../../preferences/locale-context'
import {studioLabels,studioRoomLabels} from './studio-labels'
import {chatText} from './studio-chat-labels'

type MonitorPanel='chat'|'information'

export function StudioMonitorLayout({preview,information,chat,panel,onPanelChange,desktop,mode,backHref,backLabel}:{
 panel:MonitorPanel
 onPanelChange:(panel:MonitorPanel)=>void
 preview:ReactNode
 information:ReactNode
 chat:ReactNode
 desktop:boolean
 mode:string
 backHref:string
 backLabel:string
}){
 const {locale}=useLocale(),text=studioRoomLabels[locale],labels=studioLabels[locale]
 const id=useId()
 const chatPanel=useRef<HTMLDivElement>(null)
 function revealFocusedControl(event:FocusEvent<HTMLDivElement>) {
  if (!desktop || !chatPanel.current || event.target===event.currentTarget) return
  const hiddenWidth=event.target.getBoundingClientRect().right-chatPanel.current.getBoundingClientRect().left
  if (hiddenWidth>0) event.currentTarget.scrollBy({left:hiddenWidth+8})
 }
 return <div className="studio-workspace">
  <div className="studio-workspace-grid" data-panel={panel}>
   <div className="studio-scroll" role="region" aria-label={text.monitoring} tabIndex={desktop?0:undefined} onFocusCapture={revealFocusedControl}>
    <div className="studio-canvas">
     {desktop&&<nav className="studio-rail" aria-label={labels.studio}>
      <Link to="/content/studio/direct" aria-current={mode==='direct'?'page':undefined}><Radio/>{labels.direct}</Link>
      <Link to="/content/studio/scheduled" aria-current={mode==='scheduled'?'page':undefined}><Calendar/>{labels.scheduled}</Link>
      <Link to={backHref}><ArrowLeft/>{backLabel}</Link>
     </nav>}
     <div className="studio-workspace-preview">{preview}</div>
     <div className="studio-workspace-switch" role="group" aria-label={text.monitoring}>
      <Button variant={panel==='information'?'secondary':'tertiary'} aria-pressed={panel==='information'}
        aria-controls={`${id}-information`} onPress={()=>onPanelChange('information')}>{text.information}</Button>
      <Button variant={panel==='chat'?'secondary':'tertiary'} aria-pressed={panel==='chat'}
        aria-controls={`${id}-chat`} onPress={()=>onPanelChange('chat')}>{chatText[locale].shortTitle}</Button>
     </div>
     <div className="studio-workspace-information" id={`${id}-information`} onFocusCapture={()=>onPanelChange('information')}>{information}</div>
    </div>
   </div>
   <div ref={chatPanel} className="studio-workspace-chat" id={`${id}-chat`} onFocusCapture={()=>onPanelChange('chat')}>{chat}</div>
  </div>
 </div>
}

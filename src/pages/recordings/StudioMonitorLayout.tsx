import {Button} from '@hallelujahhomechurch/ui'
import {useId,useState,type ReactNode} from 'react'
import {useLocale} from '../../preferences/locale-context'
import {studioRoomLabels} from './studio-labels'
import {chatText} from './studio-chat-labels'

export function StudioMonitorLayout({preview,information,chat}:{
 preview:ReactNode
 information:ReactNode
 chat:ReactNode
}){
 const {locale}=useLocale(),text=studioRoomLabels[locale]
 const [panel,setPanel]=useState<'chat'|'information'>('chat')
 const id=useId()
 return <div className="studio-workspace">
  <div className="studio-workspace-grid" data-panel={panel}>
   <div className="studio-workspace-preview">{preview}</div>
   <div className="studio-workspace-switch" role="group" aria-label={text.monitoring}>
    <Button variant={panel==='chat'?'secondary':'tertiary'} aria-pressed={panel==='chat'}
      aria-controls={`${id}-chat`} onPress={()=>setPanel('chat')}>{chatText[locale].title}</Button>
    <Button variant={panel==='information'?'secondary':'tertiary'} aria-pressed={panel==='information'}
      aria-controls={`${id}-information`} onPress={()=>setPanel('information')}>{text.information}</Button>
   </div>
   <div className="studio-workspace-information" id={`${id}-information`} onFocusCapture={()=>setPanel('information')}>{information}</div>
   <div className="studio-workspace-chat" id={`${id}-chat`} onFocusCapture={()=>setPanel('chat')}>{chat}</div>
  </div>
 </div>
}

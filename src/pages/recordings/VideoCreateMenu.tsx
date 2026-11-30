import {Button,Menu} from '@hallelujahhomechurch/ui'
import {Plus} from 'lucide-react'
import {useNavigate} from 'react-router-dom'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {useLocale} from '../../preferences/locale-context'
import {studioLabels} from './studio-labels'
export function VideoCreateMenu({onUpload,isDisabled=false}:{onUpload?:()=>void;isDisabled?:boolean}){
 const navigate=useNavigate(),{profile}=useAuth(),{locale}=useLocale(),t=studioLabels[locale]
 if(!hasPermission(profile,'cms:recordings:write'))return null
 const canPublish=hasPermission(profile,'cms:recordings:publish')
 return <Menu
  label={t.create}
  trigger={<Button isDisabled={isDisabled}><Plus size={17} aria-hidden="true"/>{t.create}</Button>}
  items={[
   {id:'upload',label:t.upload},
   {id:'direct',label:t.direct,isDisabled:!canPublish},
   {id:'scheduled',label:t.newSchedule,isDisabled:!canPublish},
  ]}
  onAction={id=>{
   if(isDisabled)return
   if(id==='direct'&&canPublish)navigate('/content/studio/direct')
   if(id==='scheduled'&&canPublish)navigate('/content/studio/scheduled?create=1')
   if(id==='upload'){
    if(onUpload)onUpload()
    else navigate('/content/recordings?upload=1')
   }
  }}
 />
}

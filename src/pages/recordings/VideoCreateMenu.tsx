import {Button,Menu} from '@hallelujahhomechurch/ui'
import {Plus} from 'lucide-react'
import {useNavigate} from 'react-router-dom'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {useLocale} from '../../preferences/locale-context'
import {studioLabels} from './studio-labels'
export function VideoCreateMenu({onUpload}:{onUpload?:()=>void}){
 const navigate=useNavigate(),{profile}=useAuth(),{locale}=useLocale(),t=studioLabels[locale]
 if(!hasPermission(profile,'cms:recordings:write'))return null
 return <Menu label={t.create} trigger={<Button><Plus size={17} aria-hidden="true"/>{t.create}</Button>} items={[{id:'upload',label:t.upload},{id:'live',label:t.createLive,isDisabled:!hasPermission(profile,'cms:recordings:publish')}]} onAction={id=>id==='live'?navigate('/content/studio/direct'):onUpload?onUpload():navigate('/content/recordings?upload=1')}/>
}

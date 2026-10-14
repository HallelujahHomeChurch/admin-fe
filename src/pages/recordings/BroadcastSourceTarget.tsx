import {StatusBadge} from '@hallelujahhomechurch/ui'
import {type BroadcastView} from '@hallelujahhomechurch/hhc-web-client'
import {Link} from 'react-router-dom'
import {type CmsApi} from '../../lib/cms-api'
import {useLocale} from '../../preferences/locale-context'
import {broadcastLabels,broadcastPhases} from './broadcast-labels'
import {broadcastSourceLabels} from './broadcast-source-labels'

type Source=Awaited<ReturnType<CmsApi['getBroadcastSource']>>
export function BroadcastSourceTarget({source,target,error=false,missing=false}:{source:Source;target:BroadcastView|null;error?:boolean;missing?:boolean}){
 const {locale}=useLocale(),t=broadcastSourceLabels[locale],b=broadcastLabels[locale]
 const id=source.targetRecordingId
 if(!id)return <p>{t.idle}</p>
 if(missing)return <p>{t.missingTarget}</p>
 const current=target?.recordingId===id?target:null
 const previous=Boolean(current&&!source.inputBusy&&['processing','archived','cancelled','failed'].includes(current.phase))
 const publicState=!current?null:current.phase==='archived'&&current.archive?.state==='published'?t.publicPublished:
  current.boundaries.startSequence===null&&['processing','cancelled','failed'].includes(current.phase)?t.neverPublic:
  ['cancelled','failed'].includes(current.phase)||current.phase==='processing'&&(current.boundaries.endSequenceExclusive===null||current.archive?.state==='published')?t.publicUnavailable:
  !current.announced?t.publicPrivate:current.boundaries.endSequenceExclusive!==null?t.publicEnded:
  ['live','end_pending'].includes(current.phase)?t.publicLive:current.phase==='start_pending'?broadcastPhases[locale].start_pending:t.publicWaiting
 const health=current?.health.state
 const signal=health==='healthy'?b.healthy:health==='recovering'?b.recovering:health==='interrupted'?b.interrupted:health==='waiting'?b.waiting:b.unknownSignal
 return <div>
  <p>{previous?t.previousTarget:t.target}: <Link to={`/content/broadcasts/${id}`} aria-label={current?`${t.openCurrent}: ${current.title}`:t.openCurrent}>{current?.title??t.openCurrent}</Link></p>
  {current?<>
   <p className="toolbar-actions">{previous?<span>{t.inputAvailable}</span>:<><span>{b.health}:</span><StatusBadge tone={health==='healthy'?'success':'neutral'}>{signal}</StatusBadge></>}<span>{t.publicStatus}:</span><StatusBadge tone={publicState===t.publicLive?'success':'neutral'}>{publicState}</StatusBadge></p>
  </>:<p role={error?undefined:'status'}>{error?t.targetLoadError:t.loading}</p>}
 </div>
}

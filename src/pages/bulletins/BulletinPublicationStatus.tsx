import {BookOpen, FileText} from 'lucide-react'
import type {BulletinIssue} from '../../lib/cms-api'
import {bulletinIsPublic} from './bulletin-publication-state'
import {Button,StatusBadge} from '@hallelujahhomechurch/ui'
import type {BulletinPublicationOutcome} from '@hallelujahhomechurch/hhc-web-client'
import {useLocale} from '../../preferences/locale-context'
import {tw2s} from '../../lib/zh-hans'
import './bulletin-publication-status.css'

type Props={outcome?:BulletinPublicationOutcome;busy?:boolean;disabled?:boolean;refreshError?:boolean;onAction?:(action:NonNullable<BulletinPublicationOutcome['nextAction']>)=>void}
const en={published:'Published',draft:'Draft',withdrawn:'Withdrawn',checking:'Checking publication status…',sending:'Submitting your request. Please wait for confirmation.',preparing:'Preparing your bulletin. You can leave this page.',updating:'Updating your bulletin. The published version remains available.',refresh:'Unable to refresh. Showing the last confirmed status.',failed:'The update could not be completed.',retained:'The published version remains available.',source:'This PDF could not be read. Please upload a corrected file.',metadata:'The bulletin details do not match the PDF. Please check them.',review:'Some content needs checking.',publish:'Publish bulletin',update:'Publish changes',retry:'Retry update',replace:'Replace PDF',correct:'Check details',check:'Check content'}
const hant:typeof en={published:'已發布',draft:'草稿',withdrawn:'已下架',checking:'正在確認發布狀態…',sending:'正在送出操作，請稍候確認。',preparing:'正在製作週報，可以離開此頁。',updating:'正在更新週報，目前發布的版本仍可使用。',refresh:'無法更新狀態，目前顯示上次確認的結果。',failed:'這次更新未能完成。',retained:'目前發布的版本仍可使用。',source:'無法讀取這份 PDF，請上傳修正後的檔案。',metadata:'週報資料與 PDF 不符，請核對資料。',review:'有部分內容需要核對。',publish:'發布週報',update:'更新發布',retry:'重試更新',replace:'更換 PDF',correct:'核對資料',check:'核對內容'}
function useCopy(){const {locale}=useLocale();return locale==='en'?en:locale==='zh-Hans'?Object.fromEntries(Object.entries(hant).map(([k,v])=>[k,tw2s(v)])) as typeof en:hant}

export function BulletinPublicationBadge({outcome}:Pick<Props,'outcome'>){
 const c=useCopy();if(!outcome)return null
 const published=bulletinIsPublic(outcome)
 return <StatusBadge tone={published?'success':outcome.status==='withdrawn'?'neutral':'neutral'}>{published?c.published:outcome.status==='withdrawn'?c.withdrawn:c.draft}</StatusBadge>
}
export function BulletinPublicationAction({outcome,busy=false,disabled=false,onAction}:Props){
 const c=useCopy(),action=outcome?.nextAction
 if(!action||!onAction||action!=='publish'&&outcome?.status!=='needs_attention')return null
 const label=action==='publish'?(bulletinIsPublic(outcome)?c.update:c.publish):action==='replace_source'?c.replace:action==='update_metadata'?c.correct:action==='review'?c.check:c.retry
 return <Button isPending={busy} isDisabled={busy||disabled} onPress={()=>onAction(action)}>{label}</Button>
}
/** Contextual feedback only. Public status and actions belong to the page header. */
export function BulletinPublicationStatus({outcome,busy=false,refreshError=false}:Props){
 const c=useCopy(),available=bulletinIsPublic(outcome)
 const message=busy?c.sending:refreshError?c.refresh:!outcome?c.checking:outcome.status==='preparing'?(available?c.updating:c.preparing):outcome.status==='needs_attention'?outcome.reason==='source_invalid'||outcome.reason==='unsupported_source'?c.source:outcome.reason==='metadata_mismatch'?c.metadata:outcome.reason==='review_required'?c.review:`${c.failed}${available?` ${c.retained}`:''}`:null
 return message?<p className="bulletin-publication-notice" role="status">{message}</p>:null
}

type Availability = 'current' | 'previous' | 'unavailable' | 'unknown'
type EditionVersion = BulletinIssue['versions'][number]

function pdfAvailability(version?: EditionVersion): Availability {
  if (!version) return 'unavailable'
  if ('pdfAvailability' in version) {
    const state = version.pdfAvailability
    if (state === 'current' || state === 'previous' || state === 'unavailable') return state
  }
  // Older servers do not distinguish a retained projection from a new draft.
  if (version.status === 'published') return 'current'
  if (version.status === 'unpublished') return 'unavailable'
  return 'unknown'
}

export function BulletinEditionAvailability({outcome, versions}: Pick<Props, 'outcome'> & {versions: EditionVersion[]}) {
  const {locale} = useLocale()
  if (!outcome) return null
  const label = (hant: string, en: string) => locale === 'en' ? en : locale === 'zh-Hans' ? tw2s(hant) : hant
  const channel = (key: keyof BulletinPublicationOutcome['availability']): Availability =>
    !outcome.availability[key] ? 'unavailable' : outcome.current[key] ? 'current' : 'previous'
  const pdf = (language: string) => pdfAvailability(versions.find(v => v.series === 'general' && v.locale === language))
  const traditional = label('繁中', 'Traditional Chinese')
  const simplified = label('簡中', 'Simplified Chinese')
  const states = {
    current: label('已上架', 'Available'),
    previous: label('前一版可閱讀', 'Previous version available'),
    unavailable: label('尚未上架', 'Unavailable'),
    unknown: label('狀態待確認', 'Status unconfirmed'),
  }
  const groups = [
    {name: 'PDF', Icon: FileText, editions: [[traditional, channel('pdf')], [simplified, pdf('zh-Hans')], [label('英文', 'English'), pdf('en')]]},
    {name: label('線上閱讀', 'Online reading'), Icon: BookOpen, editions: [[traditional, channel('traditional')], [simplified, channel('simplified')]]},
  ] as const
  return <section className="bulletin-editor-section bulletin-availability-card" aria-labelledby="bulletin-availability-title">
    <h2 id="bulletin-availability-title">{label('上架狀態', 'Publication status')}</h2>
    {groups.map(({name, Icon, editions}) => <div className="bulletin-availability-group" key={name}>
      <h3><Icon size={16} aria-hidden="true"/>{name}</h3>
      <dl>{editions.map(([language, status]) => <div key={language}>
        <dt>{language}</dt>
        <dd><StatusBadge tone={status === 'current' ? 'success' : status === 'previous' ? 'warning' : 'neutral'}>{states[status]}</StatusBadge></dd>
      </div>)}</dl>
    </div>)}
  </section>
}

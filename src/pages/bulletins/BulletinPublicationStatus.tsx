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

export function BulletinEditionAvailability({outcome}:Pick<Props,'outcome'>){
 const {locale}=useLocale()
 if(!outcome)return null
 const english=locale==='en'
 const label=(hant:string,en:string)=>english?en:locale==='zh-Hans'?tw2s(hant):hant
 const editions=[['pdf','PDF'],['traditional',label('繁中線上版','Traditional online')],['simplified',label('簡中線上版','Simplified online')]] as const
 return <dl className="bulletin-edition-availability">{editions.map(([key,name])=><div key={key}><dt>{name}</dt><dd>{!outcome.availability[key]?label('尚未上架','Unavailable'):outcome.current[key]?label('已上架','Available'):label('前一版可閱讀','Previous version available')}</dd></div>)}</dl>
}

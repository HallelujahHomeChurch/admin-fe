import {Button} from '@hallelujahhomechurch/ui'
import {Check,FileText,LoaderCircle} from 'lucide-react'
import type {BulletinPublicationOutcome} from '@hallelujahhomechurch/hhc-web-client'
import {useLocale} from '../../preferences/locale-context'
import {tw2s} from '../../lib/zh-hans'
import './bulletin-publication-status.css'

const en={submitting:'Submitting your request',stay:'Please keep this page open until the request is confirmed.',region:'Bulletin publication',withdrawn:'Withdrawn',published:'Published',preparing:'Preparing your bulletin',draft:'Draft',attention:'The update needs your attention',checking:'Checking publication status…',leave:'You can leave this page.',previous:'Previous edition available',waiting:'Not yet available',current:'Available',source:'This PDF could not be read. Please upload a corrected file.',metadata:'The bulletin details do not match the PDF. Please check them.',failed:'The update could not be completed.',retained:'Your published editions are still available.',review:'Part of the content needs checking.',publish:'Publish bulletin',retry:'Retry update',replace:'Replace PDF',correct:'Check details',check:'Check content',pdf:'PDF',traditional:'Traditional online',simplified:'Simplified online',refreshError:'Unable to refresh. Showing the last confirmed status.'}
const hant:typeof en={submitting:'正在送出操作',stay:'請先留在此頁，等待確認操作已送達。',region:'週報發布',withdrawn:'已下架',published:'已發布',preparing:'正在製作週報',draft:'草稿',attention:'更新需要處理',checking:'正在確認發布狀態…',leave:'可以離開此頁，系統會繼續處理。',previous:'仍可閱讀上一版',waiting:'尚未完成',current:'已可使用',source:'無法讀取這份 PDF，請上傳修正後的檔案。',metadata:'週報資料與 PDF 不符，請核對資料。',failed:'這次更新未能完成。',retained:'已發布的版本仍可使用。',review:'有部分內容需要核對。',publish:'發布週報',retry:'重試更新',replace:'更換 PDF',correct:'核對資料',check:'核對內容',pdf:'PDF',traditional:'繁中線上閱讀',simplified:'簡中線上閱讀',refreshError:'無法更新狀態，目前顯示上次確認的結果。'}

export function BulletinPublicationStatus({issueNumber,outcome,busy=false,disabled=false,refreshError=false,onAction}:{issueNumber?:number;outcome?:BulletinPublicationOutcome;busy?:boolean;disabled?:boolean;refreshError?:boolean;onAction?:(action:NonNullable<BulletinPublicationOutcome['nextAction']>)=>void}){
 const {locale}=useLocale(),c=locale==='zh-Hant'?hant:locale==='zh-Hans'?Object.fromEntries(Object.entries(hant).map(([key,value])=>[key,tw2s(value)])) as typeof en:en
 const available=outcome&&Object.values(outcome.availability).some(Boolean)
 const reason=outcome?.reason
 const explanation=busy?c.stay:reason==='source_invalid'||reason==='unsupported_source'?c.source:reason==='metadata_mismatch'?c.metadata:reason==='review_required'?c.review:outcome?.status==='needs_attention'?`${c.failed}${available?` ${c.retained}`:''}`:outcome?.status==='preparing'?c.leave:''
 const action=busy?undefined:outcome?.nextAction==='publish'?outcome.nextAction:outcome?.status==='needs_attention'?outcome.nextAction:undefined
 const actionLabel=action==='publish'?c.publish:action==='replace_source'?c.replace:action==='update_metadata'?c.correct:action==='review'?c.check:c.retry
 const base=`https://www.alive.org.tw/${locale}/literature-ministry`
 const channels=[{key:'pdf',label:c.pdf,href:`${base}?series=general&issueNumber=${issueNumber}&contentLocale=zh-Hant`},{key:'traditional',label:c.traditional,href:`${base}/${issueNumber}/read/general/zh-Hant`},{key:'simplified',label:c.simplified,href:`${base}/${issueNumber}/read/general/zh-Hans`}] as const
 return <section className="bulletin-publication-status" aria-label={c.region}>
  <div className="bulletin-outcome-heading">{outcome?.status==='preparing'?<LoaderCircle size={20} aria-hidden="true"/>:outcome?.status==='published'?<Check size={20} aria-hidden="true"/>:<FileText size={20} aria-hidden="true"/>}<div><h2>{busy?c.submitting:!outcome?c.checking:outcome.status==='published'?c.published:outcome.status==='preparing'?c.preparing:outcome.status==='draft'?c.draft:outcome.status==='withdrawn'?c.withdrawn:c.attention}</h2>{explanation&&<p role="status">{explanation}</p>}</div>{action&&onAction&&<Button isPending={busy} isDisabled={disabled} onPress={()=>onAction(action)}>{actionLabel}</Button>}</div>
  {outcome&&<ul className="bulletin-outcome-channels">{channels.map(({key,label,href})=><li key={key}>{outcome.availability[key]&&issueNumber?<a href={href} target="_blank" rel="noopener noreferrer">{label}</a>:<span>{label}</span>}<small>{outcome.current[key]?c.current:outcome.availability[key]?c.previous:outcome.status==='withdrawn'?c.withdrawn:c.waiting}</small></li>)}</ul>}
  {refreshError&&<p role="status">{c.refreshError}</p>}
 </section>
}

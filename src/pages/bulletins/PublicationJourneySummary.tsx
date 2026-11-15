import './publication-journey.css'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {usePublicationJourneyCopy,usePublicationJourneyLabels} from './publication-journey-copy'
export function PublicationJourneySummary({traditional,simplified,refreshError=false}:{traditional?:OnlineBulletinState|null;simplified?:OnlineBulletinState|null;refreshError?:boolean}){
 const c=usePublicationJourneyCopy(),release=simplified?.derivedPublication,notification=traditional?.notification
 const label=usePublicationJourneyLabels()
 const availability=(state?:OnlineBulletinState|null)=>state?state.publishedRevision?`${c.available} · v${state.publishedRevision}`:c.unavailable:c.unknown
 return <section className="publication-journey" aria-label={c.title}>
  <h2>{c.title}</h2><dl className="publication-journey-channels">
   <div data-testid="journey-pdf"><dt>{c.pdf}</dt><dd>{traditional?traditional.pdfStatus==='published'?c.available:traditional.pdfStatus==='publishing'||traditional.pdfStatus==='unpublishing'?c.processing:c.unavailable:c.unknown}</dd></div>
   <div data-testid="journey-traditional"><dt>{c.traditional}</dt><dd>{availability(traditional)}</dd></div>
   <div data-testid="journey-simplified"><dt>{c.simplified}</dt><dd>{availability(simplified)}</dd></div>
   <div data-testid="journey-notification"><dt>{c.notification}</dt><dd>{notification?.generation===0?notification.status==='accepted'?c.accepted:label(notification.status):c.unknown}</dd></div>
  </dl><p>{c.acceptanceHint}</p>{refreshError&&<p role="status">{c.refreshError}</p>}
  {release&&<div className="publication-journey-operation"><p>{label(release.sourceCurrent===true?'currentSource':release.sourceCurrent===false?'replacedSource':'unknownSource')}</p><p>{c.source}: v{release.source.revision} · {c.status}: {label(release.status)} · {c.phase}: {label(release.phase)}</p>
   {release.errorCode&&<p>{c.currentReason}: {label(release.errorCode)} · <code>{release.errorCode}</code></p>}
   {release.attempts!==null&&<p>{c.attempts}: {release.attempts}</p>}{release.failureCount!==null&&<p>{c.failures}: {release.failureCount}</p>}
   {release.lastFailure&&<p>{c.lastFailure}: {label(release.lastFailure.phase)} · {label(release.lastFailure.code)} · <code>{release.lastFailure.code}</code> · <time dateTime={release.lastFailure.at}>{release.lastFailure.at}</time></p>}
   {release.recovery&&<p>{c.recovery}: <code>{release.recovery.authorizationId}</code> · v{release.recovery.revision}</p>}
   <details><summary>{c.history}</summary><p>{c.coverage}: {label(release.historyCoverage)}</p><ol>{release.history.map((entry,index)=><li key={`${entry.at}:${index}`}>{label(entry.kind)} · {label(entry.phase)} · {label(entry.code)} · <code>{entry.code}</code> · <time dateTime={entry.at}>{entry.at}</time></li>)}</ol>{release.hasMore&&<p>{c.more}</p>}</details>
  </div>}
 </section>
}

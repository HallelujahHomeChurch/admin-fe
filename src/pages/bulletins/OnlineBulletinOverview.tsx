import {Button} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinDocument,OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {bulletinProductionPending,bulletinProductionFailed,blockText} from './online-content'
import {useOnlineCopy} from './online-copy'

export function OnlineBulletinOverview({state,document,sourceDocument=document,dirty,onEdit}:{state:OnlineBulletinState;document:OnlineBulletinDocument;sourceDocument?:OnlineBulletinDocument;dirty:boolean;onEdit?:(id:string)=>void}) {
  const c=useOnlineCopy()
  const published=Boolean(state.local&&state.publishedRevision===state.local.revision&&!dirty&&!state.metadataSyncPending&&!bulletinProductionPending(state)&&(!state.automation?.autoPublish||!bulletinProductionFailed(state))&&(!state.automation||state.pdfStatus==='published'))
  // Preserve the original article order so staff can check it against the PDF.
  const articles=document.components.filter(component=>component.type==='bodySection')
  const reader=`https://www.alive.org.tw/${state.contentLocale}/literature-ministry/${state.canonicalMetadata.issueNumber}/read/general/${state.contentLocale}`
  return <section className="online-overview" aria-label={c.overview}>
    <div className="online-overview-summary"><div><h2>{published?c.onlineAvailable:dirty?c.draftChanges:c.overview}</h2><p>{published?c.overviewPublishedHint:state.automation?.autoPublish?bulletinProductionFailed(state)?c.automaticStoppedHint:c.automaticProcessingHint:c.overviewDraftHint}</p></div>{state.publishedRevision&&<a className="online-reader-link" href={reader} target="_blank" rel="noopener noreferrer">{c.openOnline}</a>}</div>
    {articles.length>0&&<table className="online-article-table"><caption>{c.articleOverview} <span>{articles.length}</span></caption><thead><tr><th data-sort-excluded="organization-order" scope="col">{c.heading}</th><th data-sort-excluded="organization-order" scope="col">{c.articlePerson}</th><th data-sort-excluded="organization-order" scope="col">{c.articlePage}</th>{onEdit&&<th data-sort-excluded="action" scope="col"><span className="sr-only">{c.edit}</span></th>}</tr></thead><tbody>{articles.map(component=>{
      const article=component.bodySection,title=blockText(article.title)||c.bodySection
      const people=(article.contributors??[]).filter(person=>person.role==='speaker'||person.role==='author').map(person=>blockText(person.name)).filter(Boolean)
      const original=sourceDocument.components.find(source=>source.id===component.id)
      const page=original?.type==='bodySection'?original.bodySection.title.sentences.find(sentence=>sentence.source)?.source?.page:undefined
      return <tr key={component.id}><th data-sort-excluded="organization-order" scope="row">{title}</th><td>{people.join('、')||c.personNotListed}</td><td>{page??'—'}</td>{onEdit&&<td><Button size="sm" variant="ghost" aria-label={`${c.correctArticle} ${title}`} onPress={()=>onEdit(component.id)}>{c.correctArticle}</Button></td>}</tr>
    })}</tbody></table>}
  </section>
}

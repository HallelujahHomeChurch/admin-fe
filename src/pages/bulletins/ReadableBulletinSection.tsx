import {bulletinBlocks} from '@hallelujahhomechurch/ui'
import {blockText,type Component} from './online-content'
import {useOnlineCopy} from './online-copy'

export function ReadableBulletinSection({component}:{component:Component}){
 const c=useOnlineCopy()
 const title=component.type==='bodySection'?blockText(component.bodySection.title):c[component.type]
 const titleID=component.type==='bodySection'?component.bodySection.title.id:undefined
 const people=component.type==='bodySection'?(component.bodySection.contributors??[]).map(p=>blockText(p.name)).filter(Boolean):[]
 const peopleIDs=new Set(component.type==='bodySection'?(component.bodySection.contributors??[]).map(p=>p.name.id):[])
 return <article className="online-readable-content"><h2 tabIndex={-1}>{title||c.bodySection}</h2>{people.length>0&&<p className="online-readable-byline">{people.join('、')}</p>}{bulletinBlocks({components:[component]}).filter(({block})=>block.id!==titleID&&!peopleIDs.has(block.id)).map(({block})=><p key={block.id}>{blockText(block)}</p>)}</article>
}

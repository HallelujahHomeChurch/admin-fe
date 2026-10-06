import type {OnlineBulletinPublishInput} from '@hallelujahhomechurch/hhc-web-client'

export type MappingChoice={kind:'auto'|'removed'|'split'|'merged';targets:string[]}
export function resolvePublicationMappings(before:string[],after:string[],choices:Record<string,MappingChoice>) {
  const previous=new Set(before),next=new Set(after),hasNew=after.some(id=>!previous.has(id))
  const mappings:NonNullable<OnlineBulletinPublishInput['mappings']>=[]
  const owners=new Map<string,{id:string;merged:boolean}[]>()
  const invalidIds=new Set<string>()
  for(const id of before) {
    const choice=choices[id]
    const explicit=choice&&choice.kind!=='auto'
    const targets=explicit?choice.targets:next.has(id)?[id]:[]
    if(!explicit&&!next.has(id)&&hasNew)invalidIds.add(id)
    if(new Set(targets).size!==targets.length||targets.some(target=>!next.has(target))||targets.length>1024)invalidIds.add(id)
    if(next.has(id)&&!targets.includes(id))invalidIds.add(id)
    if(choice&&choice.kind!=='auto') {
      if(choice.kind==='removed'&&(next.has(id)||targets.length!==0))invalidIds.add(id)
      if(choice.kind==='split'&&targets.length<2)invalidIds.add(id)
      if(choice.kind==='merged'&&targets.length!==1)invalidIds.add(id)
      mappings.push({fromSentenceId:id,status:choice.kind,toSentenceIds:targets})
    }
    for(const target of targets)owners.set(target,[...(owners.get(target)??[]),{id,merged:choice?.kind==='merged'}])
  }
  for(const group of owners.values())if(group.some(owner=>owner.merged!==(group.length>=2)))for(const owner of group)invalidIds.add(owner.id)
  return {valid:invalidIds.size===0,mappings,invalidIds:[...invalidIds]}
}

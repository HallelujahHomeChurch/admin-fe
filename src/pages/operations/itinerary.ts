import { parseZonedDateTime } from '@internationalized/date'
import { identifier, platformName } from './ticket-draft'
import { registrationId } from './registration-receipts'
import { downloadSheet, spreadsheet } from './ticket-tools'
import type { OfficeTable } from './office-rows'
import type { TicketProgress } from './ticket-progress'
export type GuestIdentity={Entry:string;Subject:string;Code:string;Name:string;GroupLabel:string}
import {segmentGroups,type SegmentOption,type Flight,type GroupFlight} from './ticket-flight'

export type Leg={selfArranged?:boolean;office?:true;direction:'out'|'back';date:string;time:string;zone:string;route:string;flight:string;bookingCode?:string;ticketNumber?:string;platform?:string;purchaseDate?:string}

// Normalize only at submission, including restored drafts. Keep in-progress input and retry payloads intact.
export function cleanLeg(leg: Leg): Leg {
  return {
    direction: leg.direction,
    selfArranged: leg.selfArranged || undefined,
    date: leg.date.trim(),
    time: leg.time.trim(),
    zone: leg.zone.trim(),
    flight: leg.flight.trim(),
    route: leg.route.trim(),
    bookingCode: leg.bookingCode?.trim() || undefined,
    ticketNumber: leg.ticketNumber?.trim() || undefined,
    platform: leg.platform?.trim() || undefined,
    purchaseDate: leg.purchaseDate?.trim() || undefined,
  }
}

export function legIssue(leg: Leg, passenger?: number) {
  const d = leg.direction
  if (!leg.flight) return { field: d + 'Flight', message: '請填寫航班號碼。' }
  if (!leg.route) return { field: d + 'Route', message: '請填寫航線。' }
  if (leg.bookingCode && !identifier.test(leg.bookingCode))
    return { field: d + 'booking' + (passenger ?? ''), message: '請核對訂位代號，不可含空格或不支援的符號。' }
  if (leg.ticketNumber && !identifier.test(leg.ticketNumber))
    return { field: d + 'ticket' + (passenger ?? ''), message: '請核對電子機票號碼，不可含空格或不支援的符號。' }
  if (leg.platform && !platformName.test(leg.platform))
    return { field: d + 'Platform', message: '購票平台名稱須以文字或數字開頭，最多 48 字，請檢查特殊符號。' }
  try {
    if (!leg.zone.includes('/')) throw Error()
    new Intl.DateTimeFormat('en', { timeZone: leg.zone })
  } catch {
    return { field: d + 'Zone', message: '請填寫正確時區，例如 Asia/Taipei。' }
  }
}

export function commonDirections(people:Traveler[]) {
  return (['out','back'] as const).filter(d => people.every(p => !p[d]))
}

export function journeyIssue(changes:Leg[], recorded:Leg[] = []) {
  const times = new Map<Leg['direction'],number>()
  for (const leg of [...changes, ...recorded]) {
    if (times.has(leg.direction)) continue
    try {
      const local = leg.date+'T'+leg.time+'['+leg.zone+']'
      const early = parseZonedDateTime(local,'earlier')
      const late = parseZonedDateTime(local,'later')
      if (early.compare(late) !== 0) {
        // The server resolves repeated wall times using its own time-zone data.
        if (early.hour === late.hour && early.minute === late.minute) return
        return {direction:leg.direction,message:'此時區沒有這個出發時間，請核對日期與時間。'}
      }
      times.set(leg.direction,early.toDate().getTime())
    } catch {
      return {direction:leg.direction,message:'請核對出發日期、時間與時區。'}
    }
  }
  if (times.has('out') && times.has('back') && times.get('out')! >= times.get('back')!)
    return {direction:changes.find(l=>l.direction==='back')?.direction ?? changes[0].direction,message:'換算時區後，回程須晚於去程。'}
}

export type Traveler={plannedFlight?:Flight;entryId:string;subjectId:string;revision:string;code:string;name:string;group?:string;out:boolean;back:boolean;legs?:Leg[];mode:'office'|'overseas'|'special'|'review';editable:boolean;progress?:TicketProgress}
export type Change=Pick<Traveler,'entryId'|'subjectId'|'revision'>&{legs:Leg[]}
export type Target=Pick<Traveler,'entryId'|'subjectId'>
export const travelModes={office:'辦公室代訂',overseas:'海外',special:'特殊狀況',review:'待核對'}
export function arrangement(p: Traveler) {
  if (p.mode !== 'office' || !p.legs?.some(l => l.selfArranged)) return
  if (p.legs.every(l => l.selfArranged) && p.legs.length === 2) return '自行安排'
  return p.legs.some(l => l.direction === 'out' && l.selfArranged) ? '去程自行安排' : '回程自行安排'
}
export const keyOf=(r:Target)=>r.entryId+r.subjectId
export type TripData={flightSegments?:SegmentOption[];rows:Traveler[];until:string;flightGroups?:GroupFlight[];partial?:boolean}
export function mergeTrips(previous:TripData,next:TripData,selected:Target[]):TripData{
  const updates=new Map(next.rows.map(row=>[keyOf(row),row]))
  if(!(Date.parse(previous.until)>Date.now())||updates.size!==selected.length||selected.some(id=>!updates.has(keyOf(id))))throw Error()
  const until=Date.parse(previous.until)<Date.parse(next.until)?previous.until:next.until
  return {...previous,flightGroups:next.flightGroups??previous.flightGroups,flightSegments:next.flightSegments??previous.flightSegments,until,partial:previous.partial||next.partial,rows:previous.rows.map(row=>updates.get(keyOf(row))??row)}
}

export function identify(table:OfficeTable,guests:GuestIdentity[]){
  const names=new Map<string,Pick<Traveler,'name'|'code'|'group'>>()
  for(const [code,name] of table.rows){
    const ref=table.participantRefs?.[code]
    if(!ref)continue
    if(names.has(keyOf(ref)))throw Error()
    names.set(keyOf(ref),{name,code})
  }
  for(const g of guests){
    const key=g.Entry+g.Subject
    if(names.has(key))throw Error()
    names.set(key,{name:g.Name,code:g.Code,group:g.GroupLabel})
  }
  return names
}
export function travelers(value:unknown,table:OfficeTable,guests:GuestIdentity[],detail?:Target):TripData{
  const result=value as TripData&{eventId:string;eventVersion:string}
  if(result.eventId!==table.eventId||result.eventVersion!==table.eventVersion||
    !(Date.parse(result.until)>Date.now())||!Array.isArray(result.rows)||detail&&result.rows.length!==1)throw Error()
  const names=identify(table,guests)
  const seen=new Set<string>()
  let partial=!!result.partial
  const rows=result.rows.flatMap(row=>{
    const key=keyOf(row)
    if(seen.has(key)||detail&&key!==keyOf(detail)||!registrationId(row.entryId)||!registrationId(row.subjectId)||
      !registrationId(row.revision)||!Object.hasOwn(travelModes,row.mode)||typeof row.out!=='boolean'||typeof row.back!=='boolean'||
      typeof row.editable!=='boolean'||row.editable&&row.mode!=='overseas'&&row.mode!=='special')throw Error()
    seen.add(key)
    const person=names.get(key)
    // A missing overseas identity must never hide or block an unrelated member.
    if(!person?.name?.trim() || ['-', '資料待確認'].includes(person.name.trim()) || (person.group!==undefined && !person.group.trim())){
      if(detail)throw Error()
      partial=true
      return []
    }
    if(person.code!==row.code)throw Error()
    if(row.mode==='review')partial=true
    if(row.legs!=null&&(!Array.isArray(row.legs)||row.legs.some(l=>l.direction!=='out'&&l.direction!=='back')))throw Error()
    if(detail&&(!Array.isArray(row.legs)||(['out','back'] as const).some(d=>row[d]!==row.legs!.some(l=>l.direction===d))))throw Error()
    return [{...row,...person}]
  })
  return {...result,rows,partial,flightGroups:result.flightSegments?segmentGroups(result.flightSegments):result.flightGroups}
}
export const legText=(l:Leg,missing:string)=>[l.flight,l.route,l.date,l.time,l.zone].filter(Boolean).join(' ')||missing
export function exportTrips(data:TripData,selected?:Pick<Traveler,'entryId'|'subjectId'|'revision'>[]){
  if(selected){
    const expected=new Map(selected.map(p=>[keyOf(p),p.revision]))
    if(!selected.length || selected.length>50 || expected.size!==selected.length)throw Error()
    for(const p of data.rows){
      if(!p.legs || p.mode==='review' || expected.get(keyOf(p))!==p.revision || !expected.delete(keyOf(p)))throw Error()
    }
    if(expected.size)throw Error()
  }
  if(data.partial||!data.rows.length)throw Error()
  const rows=data.rows.map(p=>{
    const cells=[p.name,p.code,arrangement(p) ?? travelModes[p.mode]]
    for(const way of ['out','back'] as const){
      const legs=p.legs?.filter(l=>l.direction===way)??[]
      if(!!legs.length!==p[way])throw Error()
      cells.push(legs.map(l=>(l.selfArranged?'自行安排 · ':p.mode==='review'||arrangement(p)?(l.office?'代訂 · ':'行程登記 · '):'')+legText(l,'航班未記載')).join(' ／ ')||(p.mode==='review'?'待核對':'未登記'),legs.map(l=>l.bookingCode||'—').join(' ／ '),legs.map(l=>l.ticketNumber||'—').join(' ／ '))
    }
    return cells
  })
  const title=selected?'所選行程':'全員行程'
  downloadSheet(title,spreadsheet(title,[['姓名','編號','購票方式','去程','去程 PNR','去程電子票號','回程','回程 PNR','回程電子票號'],...rows],-1),data.until)
}

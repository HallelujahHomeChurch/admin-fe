export type Flight=Record<string,string>
export type Segment={direction:'out'|'back';airline:string;flight:string;route:string;date:string;time:string;zone:string}
export type SegmentOption=Segment & {id:string;default:boolean}
export type GroupFlight={segment?:SegmentOption;id:string;version:string;name:string;flight:Flight;default:boolean}
export type FlightChange={segment?:Segment;kind:'saveSegment'|'defaultSegment'|'removeSegment'|'clearPlan'|'upsert'|'disable'|'assign'|'verify'|'default'|'moveUp';id?:string;name?:string;flight?:Flight}
export const changeLabels={saveSegment:'儲存航班',defaultSegment:'設為預設',removeSegment:'刪除航班',clearPlan:'解除原來回安排',upsert:'儲存航班',disable:'停用',assign:'安排航班',verify:'補登已確認航班',default:'設為預設',moveUp:'上移'}
export function flightLeg(f:Flight,leg:'out'|'back'){
  return ['Flight','Route','Date','Time','Zone'].map(k=>f[leg+k]).filter(Boolean).join(' ')
}
export function itinerary(f:Flight){
  return [flightLeg(f,'out'),flightLeg(f,'back')].join(' ／ ')
}
export function flightLabel(g:GroupFlight){
  return [g.name,g.flight.outFlight,g.flight.outDate,'v'+g.version.slice(0,8)].join(' · ')
}

export function segmentGroups(segments:SegmentOption[]):GroupFlight[]{
  return segments.map(segment=>{
    const {id,flight,date,time,zone,route,direction:d,airline}=segment
    return {id,version:id,name:airline,default:segment.default,segment,
      flight:{[d+'Flight']:flight,[d+'Date']:date,[d+'Time']:time,[d+'Zone']:zone,[d+'Route']:route}}
  }).sort((a,b)=>Number(b.default)-Number(a.default))
}

export function presetLeg(direction:Segment['direction'],groups:GroupFlight[],people:{mode:string;plannedFlight?:Flight}[]){
  if(!people.length||people.some(p=>p.mode!=='office'))return
  const preferred=groups.find(g=>g.segment?.direction===direction&&g.default)?.flight
  const choices=people.map(p=>p.plannedFlight??preferred)
  const f=choices[0]
  if(!f||!f[direction+'Flight']||choices.some(choice=>!choice||flightLeg(choice,direction)!==flightLeg(f,direction)))return
  return {direction,flight:f[direction+'Flight'],date:f[direction+'Date'],time:f[direction+'Time'],
    route:f[direction+'Route'],zone:f[direction+'Zone']||'Asia/Taipei'}
}

export function sameFlight(a:Pick<Segment,'date'|'time'|'flight'|'route'|'zone'>,b?:typeof a){
  return !!b&&a.flight===b.flight&&a.date===b.date&&a.time===b.time&&a.route===b.route&&a.zone===b.zone
}

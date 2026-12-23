export type Flight=Record<string,string>
export type GroupFlight={id:string;version:string;name:string;flight:Flight;default:boolean}
export type FlightChange={kind:'upsert'|'disable'|'assign'|'verify'|'default'|'moveUp';id?:string;name?:string;flight?:Flight}
export const changeLabels={upsert:'儲存航班',disable:'停用',assign:'安排航班',verify:'補登已確認航班',default:'設為預設',moveUp:'上移'}
export function flightLeg(f:Flight,leg:'out'|'back'){
  return ['Flight','Route','Date','Time','Zone'].map(k=>f[leg+k]).filter(Boolean).join(' ')
}
export function itinerary(f:Flight){
  return [flightLeg(f,'out'),flightLeg(f,'back')].join(' ／ ')
}
export function flightLabel(g:GroupFlight){
  return [g.name,g.flight.outFlight,g.flight.outDate,'v'+g.version.slice(0,8)].join(' · ')
}

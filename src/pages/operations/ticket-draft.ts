import { createContext, useContext } from 'react'
import type { Purchase } from './TicketPurchase'

export type DraftFields = {
  values:Record<string,string>;date:string;purchaseDate?:string;ownDate:boolean
  payer:string;split?:string[]
}
export type TicketDraft={
  autoRef:boolean;autoOrder:boolean
  scope:string;until:number;codes:string[];basis:string;fields:DraftFields;editing?:string
}
type Store={captureUnsent?:()=>void;read:(scope:string)=>TicketDraft|undefined;save:(d:TicketDraft)=>void;clear:()=>void}

// One in-memory draft per signed-in registration session. Never save the
// roster, passport, duplicate acknowledgement or a submitted command.
export function createTicketDraftStore():Store{
  let current:TicketDraft|undefined
  let expiry:ReturnType<typeof setTimeout>|undefined
  function clear(){current=undefined;clearTimeout(expiry)}
  return {
    clear,
    read(scope){return current?.scope===scope&&current.until>Date.now()?current:undefined},
    save(d){
      clear()
      if(d.until<=Date.now())return
      current=d
      expiry=setTimeout(clear,d.until-Date.now())
    }
  }
}
export const DraftContext=createContext<Store|undefined>(undefined)
export function useTicketDraft(){return useContext(DraftContext)}
export function draftBasis(codes:string[],desk:{
  ticketRevision?:string;flightRevision?:string;rows:{purchaseBasis?:string;code:string;state:string;bookingState?:string;flightGroup?:{id:string;version:string}}[]
  selectedPurchases?:Purchase[];purchases?:Purchase[]
}){
  if(!desk.ticketRevision||!desk.selectedPurchases||!desk.purchases)return
  const rows=codes.map(code=>desk.rows.find(row=>row.code===code))
  if(rows.some(r=>!r||(r.state==='ready'?(!r.purchaseBasis||!r.flightGroup):!['assigned','issued'].includes(r.state))))return
  const revisions=(items:Purchase[])=>items.map(p=>[p.ref,p.revision,p.lines.map(l=>[l.code,l.leg,l.amount]).sort()]).sort()
  const related=desk.purchases.filter(p=>p.lines.some(l=>codes.includes(l.code)))
  if([...related,...desk.selectedPurchases].some(p=>!p.revision))return
  return JSON.stringify([desk.ticketRevision,desk.flightRevision,rows.map(r=>[r?.code,r?.state,r?.purchaseBasis,r?.flightGroup?.id,r?.flightGroup?.version]),revisions(desk.selectedPurchases),revisions(related)])
}

// Only refresh defaults. A manually entered internal order can link separate charges.
export function restoredFields(draft:TicketDraft,desk:{nextRef?:string;nextOrder?:string}){
  const values={...draft.fields.values}
  if(!draft.editing){
    if(draft.autoRef)values.ref=desk.nextRef??''
    if(draft.autoOrder)values.order=desk.nextOrder??''
  }
  return {...draft.fields,values}
}

const identifier=/^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/
const money=/^[0-9]{1,10}$/
export function draftValues(data:FormData,keys:string[]){
  const values:Record<string,string>={}
  function keep(key:string,pattern:RegExp){
    const value=data.get(key)
    if(typeof value==='string'&&(value===''||pattern.test(value)))values[key]=value
  }
  keep('ref',/^T-[0-9]{4,8}$/)
  keep('order',/^O-[0-9]{4,8}$/)
  keep('amount',money)
  keep('payer',/^(office|P-[0-9]{4,8}|[A-Z0-9]{8}-[0-9]{2,3})$/)
  keep('bookingCode',identifier)
  keep('platformOrder',identifier)
  keep('platform',platformName)
  for(const key of keys){
    keep('ticket'+key,identifier)
    keep('booking'+key,identifier)
    keep('amount'+key,money)
    keep('leg'+key,/^(both|out|back)$/)
  }
  return values
}

export const platformName = /^[\p{L}\p{N}][\p{L}\p{N} .&()（）／_/-]{0,47}$/u

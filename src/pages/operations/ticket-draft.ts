import { createContext, useContext } from 'react'
import type { Purchase } from './TicketPurchase'

export type DraftFields = {
  values:Record<string,string>;date:string;purchaseDate?:string;ownDate:boolean
  payer:string;amounts?:string[]
}
export type TicketDraft={
  autoRef:boolean;autoOrder:boolean
  scope:string;until:number;codes:string[];basis:string;fields:DraftFields;editing?:string
}
type Store={read:(scope:string)=>TicketDraft|undefined;save:(d:TicketDraft)=>void;clear:()=>void}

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
  ticketRevision?:string;rows:{code:string;state:string;bookingState?:string}[]
  selectedPurchases?:Purchase[];purchases?:Purchase[]
}){
  if(!desk.ticketRevision||!desk.selectedPurchases||!desk.purchases)return
  const rows=codes.map(code=>desk.rows.find(row=>row.code===code))
  if(rows.some(r=>!r||!['assigned','issued'].includes(r.state)))return
  const revisions=(items:Purchase[])=>items.map(p=>[p.ref,p.revision]).sort()
  const related=desk.purchases.filter(p=>p.lines.some(l=>codes.includes(l.code)))
  if([...related,...desk.selectedPurchases].some(p=>!p.revision))return
  return JSON.stringify([desk.ticketRevision,rows.map(r=>r?.state),revisions(desk.selectedPurchases),revisions(related)])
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

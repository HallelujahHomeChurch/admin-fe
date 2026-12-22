import { createContext } from 'react'
import type { RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { OfficeTable } from '../office-rows'
import type { Action, Binding, Line } from './ledger'

export type DeskTab = '名單' | '訂票' | '住宿' | '報名表單'
export type Destination = Binding & {eventId:string;eventVersion:string;tab:DeskTab; code?:string; consume?:()=>void}
export const FeeReturn = createContext<Destination|undefined>(undefined)
export const FeeEntry = createContext<((event?:RegistrationWindowSummary, table?:OfficeTable, office?:boolean)=>void) | undefined>(undefined)

// Scoped to the identity-keyed registration session. No raw text, aliases,
// confirmations, complete requests or ledger snapshots go into the draft.
export type FeeInput = {
  action:Action; code?:string; original?:string
  fields:Record<string,string>; parts?:Line[]
}
export type FeeLocation = {
  eventId:string; eventVersion:string; office:boolean; endsAt?:string; studio?:boolean; authorityId?:string; assignmentId?:string
}
export type FeeMemory = {
  expired?:boolean
  interrupted?:{eventId:string; operationId:string; action:Action; office?:boolean}
  location?:FeeLocation
  draft?:{expires:number; version:string; input:FeeInput; source:FeeLocation}
  expiry?:ReturnType<typeof setTimeout>
}
export type RosterNames = {
  eventId:string; eventVersion:string; authorityId:string; assignmentId?:string
  until:string; names:Map<string,string>
}

export function clearFeeDraft(memory:FeeMemory){
  clearTimeout(memory.expiry)
  memory.expiry=undefined
  memory.draft=undefined
}

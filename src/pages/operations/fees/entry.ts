import { createContext } from 'react'
import type { RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { OfficeTable } from '../office-rows'
import type { Action } from './ledger'

export const FeeEntry = createContext<((event?:RegistrationWindowSummary, table?:OfficeTable)=>void) | undefined>(undefined)

// Kept only in the existing identity-keyed registration session. No rows, names,
// financial details or reusable command bodies survive hiding the workspace.
export type FeeMemory = {
  interrupted?:{eventId:string; operationId:string; action:Action}
}
export type RosterNames = {
  eventId:string; eventVersion:string; authorityId:string; assignmentId?:string
  until:string; names:Map<string,string>
}

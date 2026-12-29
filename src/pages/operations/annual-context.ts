import type { RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { DeskTab } from './fees/entry'
import type { OfficeTable } from './office-rows'
import { createContext } from 'react'

export type AnnualTab = Exclude<DeskTab,'報名表單'>

// A desk is keyed to the authenticated session and the current event/authority.
// Never persist queries, display names, documents, or an unsubmitted action.
export type AnnualPosition = {
  people?: import('./AnnualPeople').PeoplePosition
  tab?:DeskTab
  jump?: {code:string; expires:number}
  place?: {
    expires:number; tab:AnnualTab; scope:string; sort:string; direction?:"asc"|"desc"; group:string
    page:number; query?:string; code?:string; neighbor?:string
  }
}

// Keep export inside the authorized roster lifecycle even when shown in the page header.
export const AnnualWorkspace = createContext<{
  target: HTMLElement | null
  stayDesk?: Pick<import('./AnnualOffice').AnnualOfficeProps,'original'|'application'|'reviewRooms'|'allocation'|'finishAllocation'>
  tabs?: HTMLElement | null
  initialTab?: AnnualTab
  onTab?: (tab:AnnualTab)=>void
  edit?: () => void
  openSettings?: () => void
  fees?: (table?:OfficeTable) => void
  billingEvent?: RegistrationWindowSummary
  position?: AnnualPosition
}>({target:null})

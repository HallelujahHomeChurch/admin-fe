import type { DeskTab } from './fees/entry'
import type { OfficeTable } from './office-rows'
import { createContext } from 'react'

// Keep export inside the authorized roster lifecycle even when shown in the page header.
export const AnnualWorkspace = createContext<{target: HTMLElement | null; initialTab?: Exclude<DeskTab,'報名表單'>; onTab?:(tab:Exclude<DeskTab,'報名表單'>)=>void; edit?: () => void; fees?: (table?:OfficeTable) => void}>({target:null})

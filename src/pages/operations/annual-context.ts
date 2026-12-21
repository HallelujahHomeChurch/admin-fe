import type { OfficeTable } from './office-rows'
import { createContext } from 'react'

// Keep export inside the authorized roster lifecycle even when shown in the page header.
export const AnnualWorkspace = createContext<{target: HTMLElement | null; edit?: () => void; fees?: (table:OfficeTable) => void}>({target:null})

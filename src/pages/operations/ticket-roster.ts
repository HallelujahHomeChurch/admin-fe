import { createContext, type ReactNode } from 'react'
import type { Passenger } from './ticket-tools'

type Extra=Passenger&{tasks:string[];status:string;followAt?:string;open:()=>void;action?:ReactNode}
export const TicketRoster=createContext<{extras:Extra[];accounts?:ReactNode;payerPanel?:(use:(code:string)=>void)=>ReactNode}|undefined>(undefined)

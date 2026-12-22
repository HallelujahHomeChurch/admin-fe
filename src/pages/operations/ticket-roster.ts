import { createContext, type ReactNode } from 'react'
import type { Passenger } from './ticket-tools'

type Extra=Passenger&{tasks:string[];status:string;open:()=>void;blockedReason?:string}
export const TicketRoster=createContext<{extras:Extra[];payers?:Map<string,string>;accounts?:ReactNode;payerPanel?:(use:(code:string)=>void)=>ReactNode}|undefined>(undefined)

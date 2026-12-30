import type { DeskAction } from './AnnualControls'
import type { ViewPosition } from './TicketDesk'
import { createContext, type ReactNode, type RefObject } from 'react'
import type { Passenger } from './ticket-tools'

export const RegistrationTools=createContext<{
  flightsSaved?:()=>void
  setLoading?:(loading:boolean)=>void
  setActions?:(items:DeskAction[])=>void
  tickets:boolean
  toolbarSlot?:HTMLElement|null
}|undefined>(undefined)

type Extra=Passenger&{tasks:string[];status:string;open:(section?:string,records?:boolean)=>void;blockedReason?:string}
export const TicketRoster=createContext<{extras:Extra[];ticketPosition?:RefObject<ViewPosition|undefined>;officeActions?:DeskAction[];flightSlot?:HTMLElement|null;payers?:Map<string,string>;accounts?:ReactNode;payerPanel?:(use:(code:string)=>void)=>ReactNode}|undefined>(undefined)

export type NoteDraft={text:string;correction:string}
export const PersonPanel=createContext<{
  code:string;tab:string;target:HTMLDivElement|null;recordOnly:boolean
  purchaseDirty:RefObject<boolean>;draft:NoteDraft;change:(draft:NoteDraft)=>void;saved:()=>void
  setBusy:(busy:boolean)=>void;leave:()=>boolean;openTickets:()=>void
}|undefined>(undefined)

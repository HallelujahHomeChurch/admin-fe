import { createContext } from 'react'
import type { WindowProps } from '../RegistrationWindows'
import type { Client } from '../registration-finance'
import { registrationFailureStatus } from '../registration-receipts'
import { clearFeeDraft, type FeeMemory } from './entry'
import { active, ledger, type Command, type Scope, type View } from './ledger'

export type OfficeLedgerAccess={client:Client; memory:FeeMemory; api:WindowProps['api']}
export const OfficeLedger = createContext<OfficeLedgerAccess | undefined>(undefined)

// Both desks share one in-flight receipt. A timeout, unmount, or invalid receipt
// must block further postings until the operator checks the original operation.
export async function postEntry(client:Client, memory:FeeMemory, scope:Scope, view:View,
  command:Command, signal:AbortSignal, office?:WindowProps['api'], receipt?:(operationId:string)=>void) {
  signal.throwIfAborted()
  if (memory.interrupted || document.hidden || !active(view.expiresAt)) throw Error()
  const remind=command.action==='remind'
  if (remind && (!office || !view.mail?.enabled || view.status!=='published' || !view.publication)) throw Error()
  const operationId=crypto.randomUUID()
  clearFeeDraft(memory)
  memory.interrupted={eventId:scope.eventId, action:command.action, operationId, office:!!office}
  try {
    const result=await ledger(client,scope,signal,{command,version:view.version,operationId,...(remind?{publication:view.publication}:{})},office)
    signal.throwIfAborted()
    if (document.hidden || memory.interrupted?.operationId!==operationId) throw Error()
    memory.interrupted=undefined
    receipt?.(operationId)
    return result
  } catch (error) {
    if (!signal.aborted && !document.hidden && memory.interrupted?.operationId===operationId &&
        [400,401,403,404,409,410,422].includes(registrationFailureStatus(error))) {
      memory.interrupted=undefined
    }
    throw error
  }
}

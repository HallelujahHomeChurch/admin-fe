import { createContext, useContext } from 'react'

export type AdminHeaderSlots = {
  leading: HTMLElement | null
  search: HTMLElement | null
  actions: HTMLElement | null
}

// Allows workspaces such as Annual Registration to place their contextual
// title, tabs, actions, and in-memory search inside the global AppLayout topbar.
export const AdminHeaderContext = createContext<AdminHeaderSlots | null>(null)

export function useAdminHeader() {
  return useContext(AdminHeaderContext)
}

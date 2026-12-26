import { createContext, useContext } from 'react'

export type AdminHeaderSlots = {
  leading: HTMLElement | null
  center: HTMLElement | null
  search: HTMLElement | null
}

// Allows workspaces such as Annual Registration to reuse the global AppLayout
// topbar (leading title, centered tabs, and shared in-memory search alongside
// the native account avatar).
export const AdminHeaderContext = createContext<AdminHeaderSlots | null>(null)

export function useAdminHeader() {
  return useContext(AdminHeaderContext)
}

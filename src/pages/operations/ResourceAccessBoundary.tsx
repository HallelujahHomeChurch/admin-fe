import { Outlet } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'

/** Discard private roster, schedule and return data when the account's access changes. */
export function ResourceAccessBoundary() {
  const { profile, operationsAccess } = useAuth()
  const scope = operationsAccess?.status === 'available' ? operationsAccess.snapshot.version : operationsAccess?.status
  const permissions = [...(profile?.permissions ?? [])].sort()
  return <Outlet key={JSON.stringify([profile?.id, permissions, scope])} />
}

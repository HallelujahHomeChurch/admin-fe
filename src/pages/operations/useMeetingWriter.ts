import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'

export function useMeetingWriter() {
  const { profile, operationsAccess } = useAuth()
  return hasPermission(profile, 'operations:meetings:write') ||
    operationsAccess.status === 'available' && operationsAccess.snapshot.orgRoles.some(({ role }) => role === 'meeting_manager')
}

import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { ReviewContext, useReview } from './use-membership-review'

function Session({children}: {children: ReactNode}) {
  const { operationsAccess, isCheckingSession, profile, status } = useAuth()
  const review = useReview()
  // Keep only navigation and decision locks alive while the guards revalidate.
  if (status === 'authenticated' && profile && (isCheckingSession || operationsAccess.status === 'loading')) {
    return <div role="status" aria-busy="true">…</div>
  }
  return <ReviewContext.Provider value={review}>{children}</ReviewContext.Provider>
}

export function MembershipWorkspace({children}: {children?: ReactNode}) {
  const { profile, status } = useAuth()
  const { pathname, search } = useLocation()
  const [actor, setActor] = useState(profile?.id)
  const changed = actor && (status === 'anonymous' || (profile?.id && actor !== profile.id))
  const redirect = Boolean(changed && (pathname !== '/memberships' || search))
  useEffect(() => {
    if (profile?.id && !redirect) setActor(profile.id)
  }, [profile?.id, redirect])
  if (redirect) return <Navigate replace to="/memberships" />
  return <Session key={profile?.id}>{children ?? <Outlet />}</Session>
}

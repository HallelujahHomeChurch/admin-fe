import { safeReturnTo } from '@hallelujahhomechurch/account-client'
import { BrandLoadingScreen } from '@hallelujahhomechurch/ui'
import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { useLocale } from '../preferences/locale-context'

export function LoginPage() {
  const { signIn } = useAuth()
  const { messages } = useLocale()
  const location = useLocation()
  const navigate = useNavigate()
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    const from = location.state?.from
    const returnTo = from ? safeReturnTo(`${from.pathname}${from.search}${from.hash}`) : '/'
    void signIn(returnTo).then((destination) => {
      if (destination) navigate(destination, { replace: true })
    })
  }, [location.state, navigate, signIn])

  return <BrandLoadingScreen label={messages.checkingSession} />
}

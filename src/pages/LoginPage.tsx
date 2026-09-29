import { safeReturnTo } from '@hallelujahhomechurch/account-client'
import { BrandLoadingScreen } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { useLocale } from '../preferences/locale-context'
import { LineBrowserNotice, shouldOfferLineNotice } from '../components/LineBrowserNotice'

export function LoginPage() {
  const { signIn } = useAuth()
  const { messages } = useLocale()
  const location = useLocation()
  const navigate = useNavigate()
  const started = useRef(false)
  const [continueLogin, setContinueLogin] = useState(() => !shouldOfferLineNotice())
  const from = location.state?.from
  const returnTo = from ? safeReturnTo(`${from.pathname}${from.search}${from.hash}`) : '/'

  useEffect(() => {
    if (!continueLogin || started.current) return
    started.current = true
    void signIn(returnTo).then((destination) => {
      if (destination) navigate(destination, { replace: true })
    })
  }, [continueLogin, navigate, returnTo, signIn])

  if (!continueLogin) return <main className="line-browser-login"><LineBrowserNotice targetPath={returnTo} onDismiss={() => setContinueLogin(true)} /></main>
  return <BrandLoadingScreen label={messages.checkingSession} />
}

import { safeReturnTo } from '@hallelujahhomechurch/account-client'
import { BrandLoadingScreen, Button } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { useReleaseHold } from '../lib/use-release-hold'
import { useLocale } from '../preferences/locale-context'

export function LoginPage() {
  const { signIn } = useAuth()
  const { messages } = useLocale()
  const location = useLocation()
  const navigate = useNavigate()
  const started = useRef(false)
  const [failed, setFailed] = useState(false)
  useReleaseHold(!failed)
  const from = location.state?.from
  const returnTo = from?.pathname ? safeReturnTo(`${from.pathname}${from.search ?? ''}${from.hash ?? ''}`) : '/'

  const start = useCallback(() => {
    if (started.current) return
    started.current = true
    setFailed(false)
    void signIn(returnTo).then((destination) => {
      if (destination) navigate(destination, { replace: true })
    }).catch(() => {
      started.current = false
      setFailed(true)
    })
  }, [navigate, returnTo, signIn])

  useEffect(() => { if (!failed) start() }, [failed, start])

  if (failed) return <main className="center-screen">
    <div className="loading-panel">
      <h1>{messages.cannotSignIn}</h1>
      <p role="alert">{messages.sessionStartError}</p>
      <Button onPress={start}>{messages.tryAgain}</Button>
    </div>
  </main>

  return <BrandLoadingScreen label={messages.checkingSession} />
}

import { BrandLoadingScreen, Button } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { useLocale } from '../preferences/locale-context'

export function OAuthCallbackPage() {
  const { completeOAuthCallback } = useAuth()
  const { messages } = useLocale()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const completionRef = useRef<string | null>(null)

  useEffect(() => {
    const callbackError = params.get('error')
    const code = params.get('code')
    const state = params.get('state')
    if ((!code && !callbackError) || !state) {
      setError(messages.missingOAuthParameters)
      return
    }
    const completionKey = `${code ?? callbackError}:${state}`
    if (completionRef.current === completionKey) return
    completionRef.current = completionKey

    if (callbackError) {
      if (callbackError === 'login_required') {
        setError(messages.sessionStartError)
        return
      }
      setError(callbackError === 'access_denied' ? messages.signInCancelled : messages.sessionStartError)
      return
    }

    completeOAuthCallback()
      .then((returnTo) => navigate(returnTo, { replace: true }))
      .catch(() => {
        setError(messages.oauthCallbackError)
      })
  }, [completeOAuthCallback, messages.missingOAuthParameters, messages.oauthCallbackError, messages.sessionStartError, messages.signInCancelled, navigate, params])

  if (!error) return <BrandLoadingScreen label={messages.completingSignIn} />

  return (
    <main className="center-screen">
      <div className="loading-panel">
        <h1>{messages.cannotSignIn}</h1>
        <p role="alert">{error}</p>
        <Button variant="primary" onPress={() => navigate('/login', { replace: true })}>{messages.tryAgain}</Button>
      </div>
    </main>
  )
}

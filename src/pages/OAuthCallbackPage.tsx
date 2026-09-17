import { Button } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { useLocale } from '../preferences/locale-context'

export function OAuthCallbackPage() {
  const { completeOAuthCallback, signIn } = useAuth()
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
        completionRef.current = null
        setError(messages.oauthCallbackError)
      })
  }, [completeOAuthCallback, messages.missingOAuthParameters, messages.oauthCallbackError, messages.sessionStartError, messages.signInCancelled, navigate, params, signIn])

  if (!error) return <span className="hhc-sr-only" role="status">{messages.completingSignIn}</span>

  return (
    <main className="center-screen">
      <div className="loading-panel">
        <h1>{messages.cannotSignIn}</h1>
        <p>{error}</p>
        <Button variant="primary" onPress={() => void signIn('/')}>{messages.tryAgain}</Button>
      </div>
    </main>
  )
}

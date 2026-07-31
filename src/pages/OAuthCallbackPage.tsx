import { Button } from '@hallelujahhomechurch/ui'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { clearOAuthTransaction } from '../auth/pkce'
import { useLocale } from '../preferences/locale-context'

export function OAuthCallbackPage() {
  const { completeOAuthCallback, signIn } = useAuth()
  const { messages } = useLocale()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const callbackError = params.get('error')
    if (callbackError) {
      clearOAuthTransaction()
      setError(callbackError === 'access_denied' ? messages.signInCancelled : messages.sessionStartError)
      return
    }
    const code = params.get('code')
    const state = params.get('state')
    if (!code || !state) {
      setError(messages.missingOAuthParameters)
      return
    }

    completeOAuthCallback(code, state)
      .then((returnTo) => navigate(returnTo, { replace: true }))
      .catch(async (err: unknown) => {
        if (err instanceof Error && err.message === 'OAuth state did not match this browser session.') {
          clearOAuthTransaction()
          await signIn('/')
          return
        }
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

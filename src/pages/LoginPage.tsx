import { safeReturnTo } from '@hallelujahhomechurch/account-client'
import { Button, Card } from '@hallelujahhomechurch/ui'
import { ShieldCheck } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { useLocale } from '../preferences/locale-context'

export function LoginPage() {
  const { signIn, authError } = useAuth()
  const { messages } = useLocale()
  const location = useLocation()
  const navigate = useNavigate()

  async function continueToAccount() {
    const from = location.state?.from
    const returnTo = from ? safeReturnTo(`${from.pathname}${from.search}${from.hash}`) : '/'
    const destination = await signIn(returnTo)
    if (destination) navigate(destination, { replace: true })
  }

  return (
    <main className="login-screen">
      <section className="login-panel" aria-labelledby="login-title">
        <div className="login-brand">
          <img src="/assets/brand/logo.png" alt="" />
          <div>
            <h1 id="login-title">{messages.loginTitle}</h1>
            <p>{messages.churchName}</p>
          </div>
        </div>

        <Card className="login-card">
          <Card.Header>
            <ShieldCheck size={28} aria-hidden="true" />
            <div>
              <Card.Title>{messages.signInRequired}</Card.Title>
              <Card.Description>{authError ? messages.authUnavailable : messages.signInDescription}</Card.Description>
            </div>
          </Card.Header>
          <Card.Content>
            <Button
              className="login-action"
              variant="primary"
              onPress={() => void continueToAccount()}
            >
              {authError ? messages.tryAgain : messages.continueWithAccount}
            </Button>
          </Card.Content>
        </Card>
      </section>
    </main>
  )
}

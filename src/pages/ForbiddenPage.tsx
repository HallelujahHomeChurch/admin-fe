import { Link } from 'react-router-dom'

import { useLocale } from '../preferences/locale-context'

export function ForbiddenPage() {
  const { messages } = useLocale()

  return (
    <section className="page-stack">
      <header className="page-header">
        <h1>{messages.accessDenied}</h1>
      </header>
      <p>{messages.accessDeniedDescription}</p>
      <Link className="text-link" to="/">{messages.backToOverview}</Link>
    </section>
  )
}

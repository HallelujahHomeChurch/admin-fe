import { ArrowLeft } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useLocale } from '../../preferences/locale-context'

import { resourceListReturn } from './resource-routes'

export function ResourceBackLink({ to, fromList, label, text }: { to?: string; fromList?: boolean; label?: string; text?: string } = {}) {
  const { messages } = useLocale()
  const location = useLocation()
  const navigate = useNavigate()
  const canGoBack = fromList ?? location.state?.fromResourceList
  return <Link replace aria-label={label} className="hhc-button hhc-button--ghost hhc-button--md" to={to ?? resourceListReturn(location.search)}
    onClick={event => {
      if (canGoBack && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && event.button === 0) {
        event.preventDefault()
        void navigate(-1)
      }
    }}><ArrowLeft size={17} aria-hidden="true" />{text ?? messages.back}</Link>
}

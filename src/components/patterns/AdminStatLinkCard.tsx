import { ChevronRight } from 'lucide-react'
import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'

export interface AdminStatLinkCardProps {
  to: string
  icon: ReactNode
  label: string
  description?: string
  count?: ReactNode
  ariaLabel?: string
  tone?: 'primary' | 'teal' | 'neutral'
  footer?: ReactNode
  className?: string
}

/**
 * Clickable overview navigation card pairing a tonal icon badge, workspace label,
 * and right-aligned tabular count. Supports an optional footer for inline retry states.
 */
export function AdminStatLinkCard({
  to,
  icon,
  label,
  description,
  count,
  ariaLabel,
  tone = 'primary',
  footer,
  className = '',
}: AdminStatLinkCardProps) {
  return (
    <article
      className={[
        'admin-stat-card',
        tone !== 'primary' ? `admin-stat-card--${tone}` : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Link className="admin-stat-card__link" to={to} aria-label={ariaLabel}>
        <span className="admin-stat-card__icon" aria-hidden="true">
          {icon}
        </span>
        <span className="admin-stat-card__copy">
          <span className="admin-stat-card__label">{label}</span>
          {description ? <span className="admin-stat-card__description">{description}</span> : null}
        </span>
        <span className="admin-stat-card__meta">
          {count !== undefined && count !== null ? (
            <span className="admin-stat-card__count">{count}</span>
          ) : null}
          <ChevronRight size={16} aria-hidden="true" />
        </span>
      </Link>
      {footer ? <div className="admin-stat-card__footer">{footer}</div> : null}
    </article>
  )
}

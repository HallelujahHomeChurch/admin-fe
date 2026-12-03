import { type ReactNode } from 'react'

export interface AdminSectionCardProps {
  title?: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  flush?: boolean
  tone?: 'default' | 'danger'
  headingLevel?: 'h2' | 'h3'
  id?: string
  className?: string
  headerClassName?: string
}

/**
 * Hairline-bordered Warm Paper container for form sections, settings panels,
 * embedded tables, and isolated danger zones.
 */
export function AdminSectionCard({
  title,
  description,
  actions,
  children,
  flush = false,
  tone = 'default',
  headingLevel = 'h2',
  id,
  className = '',
  headerClassName = '',
}: AdminSectionCardProps) {
  const Heading = headingLevel
  const hasHeader = Boolean(title || description || actions)

  return (
    <section
      id={id}
      className={[
        'admin-section-card',
        flush ? 'admin-section-card--flush' : '',
        tone === 'danger' ? 'admin-section-card--danger' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {hasHeader ? (
        <div className={`admin-section-card__header ${headerClassName}`.trim()}>
          {description ? (
            <div className="admin-section-card__heading">
              {title ? <Heading className="admin-section-card__title">{title}</Heading> : null}
              <p className="admin-section-card__description">{description}</p>
            </div>
          ) : title ? (
            <Heading className="admin-section-card__title">{title}</Heading>
          ) : null}
          {actions ? <div className="admin-section-card__actions">{actions}</div> : null}
        </div>
      ) : null}
      {flush ? children : <div className="admin-section-card__body">{children}</div>}
    </section>
  )
}

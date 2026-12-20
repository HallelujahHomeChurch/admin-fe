import { ArrowLeft } from 'lucide-react'
import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'

export interface AdminPageHeaderProps {
  beforeTitle?: ReactNode
  title: string
  eyebrow?: string
  description?: string
  countLabel?: ReactNode
  badges?: ReactNode
  actions?: ReactNode
  backLink?: {
    to: string
    label: string
  }
  bordered?: boolean
  titleHidden?: boolean
  className?: string
}

/**
 * Standardized header for Admin Console workspaces, list views, and editors.
 * Keeps title scale compact (24px) with optional back navigation, status badges,
 * and right-aligned action controls.
 */
export function AdminPageHeader({
  beforeTitle,
  title,
  eyebrow,
  description,
  countLabel,
  badges,
  actions,
  backLink,
  bordered = false,
  titleHidden = false,
  className = '',
}: AdminPageHeaderProps) {
  if (titleHidden && !beforeTitle && !actions && !badges && !backLink && !description && !eyebrow && !countLabel) {
    return <h1 className="sr-only">{title}</h1>
  }

  return (
    <header
      className={`admin-page-header ${bordered ? 'admin-page-header--bordered' : ''} ${className}`.trim()}
    >
      <div className="admin-page-header__main">
        {backLink ? (
          <Link className="admin-page-header__back" to={backLink.to}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>{backLink.label}</span>
          </Link>
        ) : null}
        {eyebrow ? <p className="admin-page-header__eyebrow">{eyebrow}</p> : null}
        <div className="admin-page-header__title-row">
          {beforeTitle}
          <h1 className={titleHidden ? 'sr-only' : 'admin-page-header__title'}>{title}</h1>
          {countLabel ? <span className="admin-page-header__count">{countLabel}</span> : null}
          {badges}
        </div>
        {description ? <p className="admin-page-header__description">{description}</p> : null}
      </div>
      {actions ? <div className="admin-page-header__actions">{actions}</div> : null}
    </header>
  )
}

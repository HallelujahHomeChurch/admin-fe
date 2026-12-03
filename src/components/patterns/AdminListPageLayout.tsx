import { type ReactNode } from 'react'

import { AdminPageHeader } from './AdminPageHeader'

export interface AdminListPageLayoutProps {
  title: string
  description?: string
  countLabel?: ReactNode
  headerActions?: ReactNode
  titleHidden?: boolean
  toolbarLeft?: ReactNode
  toolbarActions?: ReactNode
  notices?: ReactNode
  children: ReactNode
  className?: string
}

/**
 * Bounded 100dvh list workspace archetype for resource directories and CMS tables.
 * Preserves desktop scroll containment inside DataTableFrame while providing
 * consistent header, filter toolbar, alert, and table slots.
 */
export function AdminListPageLayout({
  title,
  description,
  countLabel,
  headerActions,
  titleHidden = false,
  toolbarLeft,
  toolbarActions,
  notices,
  children,
  className = '',
}: AdminListPageLayoutProps) {
  const hasToolbar = Boolean(toolbarLeft || toolbarActions)

  return (
    <section className={`page-stack cms-list-page admin-list-page ${className}`.trim()}>
      <AdminPageHeader
        title={title}
        description={description}
        countLabel={countLabel}
        actions={headerActions}
        titleHidden={titleHidden}
      />

      {hasToolbar ? (
        <div className="list-toolbar">
          {toolbarLeft ? <div className="toolbar-left">{toolbarLeft}</div> : <div />}
          {toolbarActions ? <div className="toolbar-actions">{toolbarActions}</div> : null}
        </div>
      ) : null}

      {notices ? <div className="admin-list-page__notices">{notices}</div> : null}

      <div className="admin-list-page__body">{children}</div>
    </section>
  )
}

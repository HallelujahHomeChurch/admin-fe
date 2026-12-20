import { type ReactNode } from 'react'

import { AdminPageHeader, type AdminPageHeaderProps } from './AdminPageHeader'

export interface AdminEditorPageLayoutProps {
  beforeTitle?: ReactNode
  title: string
  description?: string
  backLink?: AdminPageHeaderProps['backLink']
  badges?: ReactNode
  actions?: ReactNode
  statusBar?: ReactNode
  notices?: ReactNode
  children: ReactNode
  dangerZone?: ReactNode
  className?: string
}

/**
 * Standardized detail and content editor archetype.
 * Pairs a bordered top header bar with a bounded 1040px stacked form workspace
 * and an optional isolated danger zone section.
 */
export function AdminEditorPageLayout({
  beforeTitle,
  title,
  description,
  backLink,
  badges,
  actions,
  statusBar,
  notices,
  children,
  dangerZone,
  className = '',
}: AdminEditorPageLayoutProps) {
  return (
    <section className={`page-stack admin-editor-page ${className}`.trim()}>
      <AdminPageHeader
        beforeTitle={beforeTitle}
        title={title}
        description={description}
        backLink={backLink}
        badges={badges}
        actions={actions}
        bordered
      />
      {statusBar}
      {notices}
      <div className="admin-editor-page__body">
        {children}
        {dangerZone}
      </div>
    </section>
  )
}

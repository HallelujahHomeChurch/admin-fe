import { Button, DataTableFrame } from '@hallelujahhomechurch/ui'
import { type ComponentPropsWithoutRef, type ReactNode, type RefObject, useCallback } from 'react'
import { useStaffCopy } from '../../preferences/staff-copy'
import { fitAnnualTable } from './annual-table-size'
import './annual-matrix.css'
import './annual-table.css'

type TableProps = ComponentPropsWithoutRef<'table'> & {
  grid?: RefObject<HTMLTableElement | null>
  frameClass?: string
  footer?: ReactNode
  empty?: ReactNode
  annual?: boolean
  onCompactChange?: (compact: boolean) => void
}

// Keep the table directly inside the scrolling body so returning from details can restore its position.
export function AnnualTable({ grid, frameClass = '', className = '', footer, empty, annual = true, onCompactChange, ...props }: TableProps) {
  const attach = useCallback((node: HTMLTableElement | null) => {
    if (grid) grid.current = node
    if (!node) return
    const release = fitAnnualTable(node, onCompactChange)
    return () => {
      release?.()
      if (grid?.current === node) grid.current = null
    }
  }, [grid, onCompactChange])
  return <DataTableFrame className={annual ? 'cms-list-frame annual-matrix-frame '+frameClass : 'cms-list-frame'} footer={footer}>
    <table {...props} ref={annual ? attach : undefined} className={'data-table '+className}/>
    {empty}
  </DataTableFrame>
}

export function AnnualTableToolbar({ annual = true, actions, className = '', children, ...props }: ComponentPropsWithoutRef<'div'> & { actions?: ReactNode; annual?: boolean }) {
  if (!annual) return <>{children}{actions}</>
  return <div {...props} className={'list-toolbar annual-query annual-table-toolbar '+className}>
    {children}
    {actions && <div className="annual-ops">{actions}</div>}
  </div>
}

export function AnnualActionHeader() {
  const tr = useStaffCopy()
  return <th scope="col" className="annual-row-action" data-sort-excluded="action">{tr('操作')}</th>
}

export function AnnualActionCell({ children, onPress, isDisabled }: Pick<ComponentPropsWithoutRef<typeof Button>, 'onPress' | 'isDisabled'> & { children?: ReactNode }) {
  return <td className="annual-row-action">
    {onPress ? <Button variant="ghost" isDisabled={isDisabled} onPress={onPress}>{children}</Button> : children || '—'}
  </td>
}

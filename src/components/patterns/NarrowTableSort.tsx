import { Select } from '@hallelujahhomechurch/ui'
import type { SortDirection } from '../../lib/table-sort'
import { useLocale } from '../../preferences/locale-context'
import { listCopy } from './list-copy'
import '../../styles/directory-tables.css'

type Sort<K extends string> = { key: K; direction: SortDirection }

export function NarrowTableSort<K extends string>({ columns, current, onChange }: {
  columns: readonly { key: K; label: string }[]
  current?: Sort<K> | null
  onChange: (sort: Sort<K>) => void
}) {
  const labels = listCopy[useLocale().locale]
  const items = columns.flatMap(({ key, label }) => (['asc', 'desc'] as const).map(direction => ({
    id: key + '-' + direction, label: label + ' · ' + labels[direction], key, direction,
  })))
  return <div className="directory-sort">
    <Select hideLabel label={labels.sort} placeholder={labels.sort} items={items}
      selectedKey={current ? current.key + '-' + current.direction : undefined}
      onSelectionChange={id => {
        const item = items.find(option => option.id === id)
        if (item) onChange({ key: item.key, direction: item.direction })
      }} />
  </div>
}

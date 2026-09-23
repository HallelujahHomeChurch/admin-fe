export type SortDirection = 'asc' | 'desc'
export type SortValue = string | number | boolean | null | undefined

export function sortTableRows<T>(rows: T[], value: (row: T) => SortValue, direction: SortDirection, locale: string): T[] {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
  const multiplier = direction === 'asc' ? 1 : -1
  return rows.map((row, index) => ({ row, index })).sort((left, right) => {
    const a = value(left.row)
    const b = value(right.row)
    const comparison = typeof a === 'number' && typeof b === 'number'
      ? a - b
      : collator.compare(String(a ?? ''), String(b ?? ''))
    return comparison ? comparison * multiplier : left.index - right.index
  }).map(({ row }) => row)
}

export function nextSort<K extends string>(current: { key: K; direction: SortDirection } | null, key: K, firstDirection: SortDirection = 'asc') {
  return current?.key === key ? { key, direction: current.direction === 'asc' ? 'desc' as const : 'asc' as const } : { key, direction: firstDirection }
}

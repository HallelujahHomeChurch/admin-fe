import { describe, expect, it } from 'vitest'

import { sortTableRows } from './table-sort'

describe('sortTableRows', () => {
  it('sorts text naturally, stays stable, and does not mutate the input', () => {
    const rows = [{ id: 'a', value: 'Group 10' }, { id: 'b', value: 'group 2' }, { id: 'c', value: 'Group 2' }]

    expect(sortTableRows(rows, (row) => row.value, 'asc', 'en').map((row) => row.id)).toEqual(['b', 'c', 'a'])
    expect(rows.map((row) => row.id)).toEqual(['a', 'b', 'c'])
  })

  it('sorts numeric values in either direction', () => {
    const rows = [{ value: 2 }, { value: 10 }, { value: 1 }]

    expect(sortTableRows(rows, (row) => row.value, 'asc', 'en').map((row) => row.value)).toEqual([1, 2, 10])
    expect(sortTableRows(rows, (row) => row.value, 'desc', 'en').map((row) => row.value)).toEqual([10, 2, 1])
  })
})

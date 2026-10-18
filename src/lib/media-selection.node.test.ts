import { describe, expect, it } from 'vitest'

import { selectMediaItem } from './media-selection'

describe('selectMediaItem', () => {
  it('plain click selects only the loaded item and sets focus and anchor', () => {
    const next = selectMediaItem(
      { selectedIds: new Set(['item-1', 'missing']), anchorId: 'item-1', focusedId: 'item-1' },
      ['item-1', 'item-2'],
      'item-2',
      { toggle: false, range: false },
    )

    expect([...next.selectedIds]).toEqual(['item-2'])
    expect(next).toMatchObject({ anchorId: 'item-2', focusedId: 'item-2' })
  })

  it('uses the shared toggle flag for Ctrl, Cmd, and Space selection', () => {
    const start = { selectedIds: new Set(['item-1']), anchorId: 'item-1' }
    const added = selectMediaItem(start, ['item-1', 'item-2'], 'item-2', { toggle: true, range: false })
    const removed = selectMediaItem(added, ['item-1', 'item-2'], 'item-1', { toggle: true, range: false })

    expect([...added.selectedIds]).toEqual(['item-1', 'item-2'])
    expect(added).toMatchObject({ anchorId: 'item-2', focusedId: 'item-2' })
    expect([...removed.selectedIds]).toEqual(['item-2'])
  })

  it('selects only the loaded range and caps it at 100', () => {
    const ids = Array.from({ length: 120 }, (_, index) => `item-${index}`)
    const start = selectMediaItem({ selectedIds: new Set() }, ids, 'item-0', { toggle: false, range: false })
    const range = selectMediaItem(start, ids, 'item-119', { toggle: false, range: true })

    expect([...range.selectedIds]).toHaveLength(100)
    expect(range.selectedIds.has('item-100')).toBe(false)
    expect(range).toMatchObject({ anchorId: 'item-0', focusedId: 'item-119' })
  })

  it('clamps a caller-supplied maximum above 100', () => {
    const ids = Array.from({ length: 120 }, (_, index) => `item-${index}`)
    const start = selectMediaItem({ selectedIds: new Set() }, ids, 'item-0', { toggle: false, range: false }, 101)
    const range = selectMediaItem(start, ids, 'item-119', { toggle: false, range: true }, 101)

    expect([...range.selectedIds]).toHaveLength(100)
    expect(range.selectedIds.has('item-100')).toBe(false)
  })

  it('keeps selection for loaded items when a later page is appended', () => {
    const selected = selectMediaItem(
      { selectedIds: new Set(['item-1']), anchorId: 'item-1' },
      ['item-1', 'item-2', 'item-3'],
      'item-3',
      { toggle: true, range: false },
    )
    const appended = selectMediaItem(selected, ['item-1', 'item-2', 'item-3', 'item-4'], 'missing', { toggle: false, range: false })

    expect([...appended.selectedIds]).toEqual(['item-1', 'item-3'])
    expect(appended).toMatchObject({ anchorId: 'item-3', focusedId: 'item-3' })
  })

  it('keeps the existing loaded selection when Shift has no loaded anchor', () => {
    const next = selectMediaItem(
      { selectedIds: new Set(['item-1']), anchorId: 'missing' },
      ['item-1', 'item-2', 'item-3'],
      'item-3',
      { toggle: false, range: true },
    )

    expect([...next.selectedIds]).toEqual(['item-1', 'item-3'])
    expect(next).toMatchObject({ anchorId: 'item-3', focusedId: 'item-3' })
  })
})

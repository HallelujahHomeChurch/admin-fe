import { createRef } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { AnnualTable, AnnualTableToolbar } from './AnnualTable'
import { TicketReport } from './TicketReport'

it('keeps actions separate from filters and the footer outside the scrolling table', () => {
  const grid = createRef<HTMLTableElement>()
  const { unmount } = render(<>
    <AnnualTableToolbar actions={<button>匯出名單</button>}><button>篩選</button></AnnualTableToolbar>
    <AnnualTable grid={grid} footer={<footer>1 人</footer>}>
      <thead><tr><th scope="col" data-sort-excluded="detail">姓名</th></tr></thead>
      <tbody><tr><td>測試</td></tr></tbody>
    </AnnualTable>
  </>)
  const actions = screen.getByText('匯出名單').closest('.annual-ops')
  expect(actions?.parentElement).toBe(screen.getByText('篩選').parentElement)
  expect(grid.current).toBe(screen.getByRole('table'))
  const body = grid.current?.parentElement
  expect(body).toHaveClass('hhc-data-table-frame__body')
  expect(body).not.toContainElement(screen.getByText('1 人'))
  unmount()
  expect(grid.current).toBeNull()
})

it('jumps between report pages without losing the overall amount or triggering an export', () => {
  const lines = Array.from({length:41}, (_,i)=>({code:'A'+i,leg:'both' as const,amount:100}))
  const purchases = [{ref:'T-1',order:'O-1',payer:'office',date:'2027-01-01',amount:4100,lines}]
  const download = vi.fn()
  render(<TicketReport rows={[]} purchases={purchases} download={download} back={vi.fn()}/>)
  const table = screen.getByRole('table',{name:'全場票務對帳'})
  const body = table.parentElement!
  body.scrollTop = 150
  body.scrollLeft = 85
  const jump = screen.getByLabelText('跳至頁碼')
  fireEvent.change(jump,{target:{value:'2'}})
  expect(body.scrollTop).toBe(0)
  expect(body.scrollLeft).toBe(85)
  expect(within(table).getAllByRole('row')).toHaveLength(21)
  fireEvent.change(jump,{target:{value:'3'}})
  expect(within(table).getAllByRole('row')).toHaveLength(2)
  expect(within(table).getByText('A40')).toBeVisible()
  expect(screen.getByText(/合計.*4,100/)).toBeVisible()
  expect(screen.getByRole('button',{name:'下一頁'})).toBeDisabled()
  expect(download).not.toHaveBeenCalled()
})

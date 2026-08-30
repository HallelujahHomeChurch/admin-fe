import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { LocaleTabs } from './LocaleTabs'

const localeTabID = (locale: string) => `locale-tab-${locale}`
const localePanelID = (locale: string) => `locale-panel-${locale}`

const items = [
  { id: 'zh-Hant', label: '繁中' },
  { id: 'zh-Hans', label: '簡中' },
  { id: 'en', label: 'EN' },
  { id: 'ja', label: '日本語' },
  { id: 'ko', label: '한국어' },
]

describe('LocaleTabs', () => {
  it('connects the selected tab to its separately rendered panel', () => {
    render(<><LocaleTabs label="Content locale" items={items} selectedKey="en" onSelectionChange={vi.fn()} /><section aria-labelledby={localeTabID('en')} id={localePanelID('en')} role="tabpanel">English form</section></>)

    expect(screen.getByRole('tablist', { name: 'Content locale' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'EN' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'EN' })).toHaveAttribute('aria-controls', localePanelID('en'))
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', localeTabID('en'))
    expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([-1, -1, 0, -1, -1])
  })

  it('moves focus and selection with arrow, Home, and End keys', async () => {
    const onSelectionChange = vi.fn()
    render(<LocaleTabs label="Content locale" items={items} selectedKey="zh-Hant" onSelectionChange={onSelectionChange} />)
    const tabs = screen.getAllByRole('tab')
    tabs[0].focus()

    await userEvent.keyboard('{ArrowLeft}')
    expect(tabs[4]).toHaveFocus()
    expect(onSelectionChange).toHaveBeenLastCalledWith('ko')
    await userEvent.keyboard('{Home}')
    expect(tabs[0]).toHaveFocus()
    await userEvent.keyboard('{End}')
    expect(tabs[4]).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
    expect(tabs[0]).toHaveFocus()
  })

  it('slides one shared glass indicator to the selected tab', async () => {
    function Harness() {
      const [selected, setSelected] = useState('zh-Hant')
      return <LocaleTabs label="Content locale" items={items} selectedKey={selected} onSelectionChange={setSelected} />
    }
    const { container } = render(<Harness />)
    const tabs = screen.getAllByRole('tab')
    Object.defineProperties(tabs[0], { offsetLeft: { configurable: true, value: 4 }, offsetWidth: { configurable: true, value: 54 } })
    Object.defineProperties(tabs[3], { offsetLeft: { configurable: true, value: 172 }, offsetWidth: { configurable: true, value: 76 } })

    await userEvent.click(tabs[3])

    const indicator = container.querySelector<HTMLElement>('[data-locale-indicator]')
    await waitFor(() => expect(indicator).toHaveStyle({ width: '76px', transform: 'translate3d(172px, 0, 0)' }))
    expect(tabs[3]).toHaveAttribute('aria-selected', 'true')
  })
})

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
})

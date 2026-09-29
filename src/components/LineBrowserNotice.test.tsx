import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { LocaleProvider } from '../preferences/locale-context'
import { externalBrowserHref, LineBrowserNotice } from './LineBrowserNotice'

afterEach(() => {
  sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('Admin LINE browser notice', () => {
  it('does not appear in ordinary browsers or callback pages', () => {
    render(<MemoryRouter initialEntries={['/users']}><LocaleProvider><LineBrowserNotice /></LocaleProvider></MemoryRouter>)
    expect(screen.queryByRole('complementary', { name: 'Browser opening notice' })).not.toBeInTheDocument()
  })

  it('opens a deep link externally and remembers dismissal', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 LINE/15.0.0')
    render(<MemoryRouter initialEntries={['/users?page=2#detail']}><LocaleProvider><LineBrowserNotice /></LocaleProvider></MemoryRouter>)
    const notice = screen.getByRole('complementary', { name: 'Browser opening notice' })
    const url = new URL(screen.getByRole('link', { name: 'Open in default browser' }).getAttribute('href')!)
    expect(url.pathname).toBe('/users')
    expect(url.searchParams.get('page')).toBe('2')
    expect(url.searchParams.get('openExternalBrowser')).toBe('1')
    expect(url.hash).toBe('#detail')
    await userEvent.click(screen.getByRole('button', { name: 'Close browser notice and continue sign-in' }))
    expect(notice).not.toBeInTheDocument()
    expect(sessionStorage.getItem('hhc:admin:line-browser-notice:dismissed')).toBe('1')
  })

  it('replaces a prior LINE parameter only once', () => {
    const url = new URL(externalBrowserHref('/?openExternalBrowser=0&source=line#top', 'https://admin.alive.org.tw'))
    expect(url.searchParams.getAll('openExternalBrowser')).toEqual(['1'])
    expect(url.searchParams.get('source')).toBe('line')
    expect(url.hash).toBe('#top')
  })

  it('keeps dismissal after remount when session storage is unavailable', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 LINE/15.0.0')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('storage denied') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage denied') })
    const first = render(<MemoryRouter initialEntries={['/users']}><LocaleProvider><LineBrowserNotice /></LocaleProvider></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: 'Close browser notice and continue sign-in' }))
    first.unmount()

    render(<MemoryRouter initialEntries={['/audit']}><LocaleProvider><LineBrowserNotice /></LocaleProvider></MemoryRouter>)
    expect(screen.queryByRole('complementary', { name: 'Browser opening notice' })).not.toBeInTheDocument()
  })
})

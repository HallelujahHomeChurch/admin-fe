import { describe, expect, it } from 'vitest'

import { applyTheme, getAdminLocaleCookie, getInitialAdminUiLocale, getInitialLocale, getInitialTheme } from './preferences'

describe('shared account preferences', () => {
  it('reads supported locale and theme cookies', () => {
    const cookie = 'hhc_locale=zh-Hant; hhc_theme=dark'

    expect(getInitialLocale(cookie, ['en-US'])).toBe('zh-Hant')
    expect(getInitialTheme(cookie, false)).toBe('dark')
  })

  it('uses the browser locale but defaults theme to light', () => {
    expect(getInitialLocale('', ['zh-CN'])).toBe('zh-Hans')
    expect(getInitialTheme('', true)).toBe('light')
  })

  it('applies a before-paint compatible root theme', () => {
    applyTheme('dark')

    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(document.documentElement).toHaveClass('dark')
  })

  it('isolates the Admin locale cookie from the public site cookie', () => {
    expect(getInitialAdminUiLocale('hhc_locale=zh-Hant', ['ja-JP'])).toBe('en')
    expect(getInitialAdminUiLocale('hhc_admin_locale=zh-Hans; hhc_locale=en', ['en-US'])).toBe('zh-Hans')
  })

  it('writes a host-only Admin locale cookie that can be read after reload', () => {
    const cookie = getAdminLocaleCookie('zh-Hant', { hostname: 'admin.alive.org.tw', protocol: 'https:' })

    expect(cookie).toContain('hhc_admin_locale=zh-Hant')
    expect(cookie).toContain('Secure')
    expect(cookie).not.toContain('Domain=')
    expect(getInitialAdminUiLocale(cookie, ['en-US'])).toBe('zh-Hant')
  })
})

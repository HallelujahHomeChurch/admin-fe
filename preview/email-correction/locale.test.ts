import { afterEach, describe, expect, it } from 'vitest'
import { getAdminLocaleCookie, getInitialAdminUiLocale } from '../../src/preferences/preferences'
import { initializePreviewLocale } from './locale'

afterEach(() => { document.cookie = 'hhc_admin_locale=; Max-Age=0; Path=/' })
describe('isolated Admin preview locale', () => {
  it.each(['en', 'zh-Hans', 'zh-Hant'] as const)('initializes the actual Admin provider preference to %s', locale => {
    document.cookie = getAdminLocaleCookie('zh-Hant')
    document.cookie = 'hhc_locale=ko; Path=/'
    initializePreviewLocale(`?locale=${locale}`)
    expect(getInitialAdminUiLocale(document.cookie, ['zh-TW'])).toBe(locale)
    expect(document.cookie).toContain('hhc_locale=ko')
  })
  it('ignores locales outside the existing Admin set', () => {
    document.cookie = getAdminLocaleCookie('en')
    initializePreviewLocale('?locale=ja')
    expect(getInitialAdminUiLocale(document.cookie, ['zh-TW'])).toBe('en')
  })
})

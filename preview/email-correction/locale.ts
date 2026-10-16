import { adminUiLocales, getAdminLocaleCookie, type AdminUiLocale } from '../../src/preferences/preferences'

export function initializePreviewLocale(search: string) {
  const locale = new URLSearchParams(search).get('locale')
  if (adminUiLocales.includes(locale as AdminUiLocale)) document.cookie = getAdminLocaleCookie(locale as AdminUiLocale)
}

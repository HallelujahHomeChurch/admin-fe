import { tw2s } from '../lib/zh-hans'
import { useStaffLocale } from './locale-context'
import type { AdminUiLocale } from './preferences'
import { staffEnglish } from './staff-en'

// Only UI text and known status labels belong here. Keep names, entered text,
// identifiers and server values separate, including during interpolation.
function translator(locale: AdminUiLocale) {
  const translate = (source: string, ...values: unknown[]) => {
    // The shared office client returns a formatted retry delay.
    const retry = source?.match(/^查詢次數較多，請(\d+) 秒後再試。$/)
    if (retry) {
      source = '查詢次數較多，請{0} 秒後再試。'
      values = [retry[1]]
    }
    if (!source || !Object.hasOwn(staffEnglish, source)) return source
    const template = locale === 'en' ? staffEnglish[source]
      : locale === 'zh-Hans' ? tw2s(source) : source
    if (locale === 'en' && values[0] === 1) {
      if (source === '{0} 人') return '1 person'
      if (source === '{0} 件') return '1 request'
    }
    return template.replace(/\{(\d+)\}/g, (_, index) => {
      const value = values[Number(index)]
      return value == null || typeof value === 'boolean' ? '' : String(value)
    })
  }
  return Object.assign(translate, { locale })
}

const translations = {
  en: translator('en'),
  'zh-Hant': translator('zh-Hant'),
  'zh-Hans': translator('zh-Hans'),
}

export function useStaffCopy() {
  return translations[useStaffLocale()]
}

import { CmsApiError } from './cms-api'
import type { AdminMessages } from '../preferences/locale-context'
import { contentLocales, type ContentLocale } from '../preferences/preferences'

export type TranslationTargetLocale = Exclude<ContentLocale, 'zh-Hant'>

export function missingTranslationTargets(savedLocales: readonly ContentLocale[]) {
  return contentLocales.filter((locale): locale is TranslationTargetLocale => locale !== 'zh-Hant' && !savedLocales.includes(locale))
}

export async function mapWithConcurrency<T, R>(values: readonly T[], limit: 2, run: (value: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = Array(values.length)
  let nextIndex = 0
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (nextIndex < values.length) {
      const index = nextIndex++
      try {
        results[index] = { status: 'fulfilled', value: await run(values[index]!) }
      } catch (reason) {
        results[index] = { status: 'rejected', reason }
      }
    }
  }))
  return results
}

export function translationErrorMessage(error: unknown, messages: AdminMessages) {
  if (!(error instanceof CmsApiError)) return messages.translationPreviewError
  if (error.code === 'translation_content_filtered') return messages.translationContentFiltered
  if (error.status === 412) return messages.translationSourceChanged
  if (error.status === 429) return messages.translationRateLimited
  if (error.status === 503 && error.code === 'translation_disabled') return messages.translationUnavailable
  if (error.status === 504) return messages.translationTimeout
  if (error.status === 502 || error.status === 503) return messages.translationProviderError
  return messages.translationPreviewError
}

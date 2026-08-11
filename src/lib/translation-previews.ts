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

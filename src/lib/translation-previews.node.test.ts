import { describe, expect, it } from 'vitest'

import { mapWithConcurrency, missingTranslationTargets } from './translation-previews'

describe('translation preview batching', () => {
  it('runs independent targets with at most two active requests and preserves result order', async () => {
    let active = 0
    let maxActive = 0
    const releases: Array<() => void> = []
    const values = ['zh-Hans', 'en', 'ja', 'ko'] as const
    const pending = mapWithConcurrency(values, 2, async (locale) => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise<void>((resolve) => releases.push(resolve))
      active--
      if (locale === 'en') throw new Error('failed independently')
      return locale
    })

    await Promise.resolve()
    expect(active).toBe(2)
    releases.shift()?.()
    releases.shift()?.()
    await Promise.resolve()
    await Promise.resolve()
    expect(maxActive).toBe(2)
    releases.shift()?.()
    releases.shift()?.()

    const results = await pending
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled'])
  })

  it('treats every saved locale row, including a partial row, as existing', () => {
    expect(missingTranslationTargets(['zh-Hant', 'en'])).toEqual(['zh-Hans', 'ja', 'ko'])
  })
})

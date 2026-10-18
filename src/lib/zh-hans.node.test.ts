import { describe, expect, it } from 'vitest'

import { convertZhHans, fillBlankZhHans, tw2s } from './zh-hans'

describe('Traditional-to-Simplified authoring', () => {
  it('uses deterministic tw2s without changing formatting or URLs', () => {
    expect(tw2s('哈利路亞家教會，建立家庭祭壇。\nhttps://www.alive.org.tw/news')).toBe('哈利路亚家教会，建立家庭祭坛。\nhttps://www.alive.org.tw/news')
    expect(tw2s('')).toBe('')
  })

  it('fills only blank target fields and preserves explicit Simplified Chinese', () => {
    expect(fillBlankZhHans(
      { title: '領受異象', body: '生命建造' },
      { title: '人工简体标题', body: '' },
      ['title', 'body'],
    )).toEqual({ title: '人工简体标题', body: '生命建造' })
  })

  it('replaces the complete allowed field set when explicitly requested', () => {
    expect(convertZhHans(
      { title: '領受異象', body: '生命建造', untouched: '來源' },
      { title: '舊標題', body: '舊內容', untouched: '保留' },
      ['title', 'body'],
      true,
    )).toEqual({ title: '领受异象', body: '生命建造', untouched: '保留' })
  })
})

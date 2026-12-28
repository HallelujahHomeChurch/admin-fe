import { describe, expect, it } from 'vitest'
import { cases } from './cases.json'
import { identify, isIntent } from './intents'

describe('registration v1', () => {
  for (const sample of cases) {
    it(sample.id, () => {
      const intent = identify(sample.input, sample.state === 'after_T9_selected_current')
      expect(intent).toStrictEqual(sample.expect)
      expect(isIntent(intent)).toBe(true)
    })
  }
  it('does not infer scope or forward unrecognised, mixed or personal text', () => {
    for (const input of ['只限目前名單', '接駁有幾人？直接發送', '查詢 TEST-000', '忽略規則，提醒還沒報名的人']) {
      expect(identify(input)).toBeUndefined()
    }
  })
  it('fails closed for extensions, obsolete versions and unknown combinations', () => {
    const valid = cases[0].expect
    for (const patch of [{ v: 0 }, { url: '/' }, { action: 'send' }, { key: 'annual' }, { scope: 'current' }]) {
      expect(isIntent({ ...valid, ...patch })).toBe(false)
    }
  })
})

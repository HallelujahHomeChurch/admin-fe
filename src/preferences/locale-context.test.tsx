import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { LocaleProvider, useLocale } from './locale-context'

function RetentionReductionWarning() {
  const { messages } = useLocale()
  return <p>{messages.retentionReductionWarning}</p>
}

describe('LocaleProvider retention warning', () => {
  afterEach(() => {
    cleanup()
    document.cookie = 'hhc_admin_locale=; Max-Age=0; Path=/'
  })

  it.each([
    ['zh-Hant', '已超過新保留期限的檔案，將在下一次排程永久刪除；永久保留的檔案不受影響。'],
    ['zh-Hans', '已超过新保留期限的文件，将在下次排程永久删除；永久保留的文件不受影响。'],
    ['en', 'Files older than the new retention period will be permanently deleted on the next scheduled run. Permanently retained files are not affected.'],
  ] as const)('keeps the destructive impact copy in %s', (locale, warning) => {
    document.cookie = `hhc_admin_locale=${locale}; Path=/`

    render(<LocaleProvider><RetentionReductionWarning /></LocaleProvider>)

    expect(screen.getByText(warning)).toBeInTheDocument()
  })
})

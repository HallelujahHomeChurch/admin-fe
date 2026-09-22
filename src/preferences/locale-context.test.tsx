import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { LocaleProvider, useLocale } from './locale-context'

function RetentionReductionWarning() {
  const { messages } = useLocale()
  return <p>{messages.retentionReductionWarning}</p>
}

function MediaDeleteMessages() {
  const { messages } = useLocale()
  return <><p>{messages.mediaDeleteResult}</p><p>{messages.mediaDeleteResultWithAlreadyRemoved}</p></>
}

function MediaBindingCardTitle() {
  const { messages } = useLocale()
  return <h2>{messages.mediaSyncBinding}</h2>
}

function MediaFolderPresentationMessages() {
  const { messages } = useLocale()
  return <>
    <p>{messages.deleteMediaCollection}</p>
    <p>{messages.retentionState}</p>
    <p>{messages.retentionPeriod}</p>
    <p>{messages.permanentRetention}</p>
  </>
}

function DSRMessages() {
  const { messages } = useLocale()
  return <><h1>{messages.dataRequests}</h1><p>{messages.dsrStatusActionRequired}</p><p>{messages.dsrTypeRestrictProcessing}</p></>
}

function NotificationDeleteMessages() {
  const { messages } = useLocale()
  return <><h1>{messages.deleteNotificationTitle}</h1><p>{messages.deleteNotificationDescription}</p><p>{messages.notificationDeleted}</p></>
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

  it.each([
    ['zh-Hant', '已刪除 {deleted} 個檔案。', '已刪除 {deleted} 個檔案；{alreadyRemoved} 個檔案先前已移除。'],
    ['zh-Hans', '已删除 {deleted} 个文件。', '已删除 {deleted} 个文件；{alreadyRemoved} 个文件此前已移除。'],
    ['en', 'Deleted {deleted} files.', 'Deleted {deleted} files; {alreadyRemoved} were already removed.'],
  ] as const)('keeps conditional media deletion copy in %s', (locale, deleted, withAlreadyRemoved) => {
    document.cookie = `hhc_admin_locale=${locale}; Path=/`

    render(<LocaleProvider><MediaDeleteMessages /></LocaleProvider>)

    expect(screen.getByText(deleted)).toBeInTheDocument()
    expect(screen.getByText(withAlreadyRemoved)).toBeInTheDocument()
  })

  it.each([
    ['zh-Hant', 'LINE 群組與保留政策'],
    ['zh-Hans', 'LINE 群组与保留政策'],
    ['en', 'LINE group and retention policy'],
  ] as const)('names the combined binding and retention card in %s', (locale, title) => {
    document.cookie = `hhc_admin_locale=${locale}; Path=/`

    render(<LocaleProvider><MediaBindingCardTitle /></LocaleProvider>)

    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
  })

  it.each([
    ['zh-Hant', '刪除資料夾', '保留', '{days} 天', '永久'],
    ['zh-Hans', '删除资料夹', '保留', '{days} 天', '永久'],
    ['en', 'Delete folder', 'Retention', '{days} days', 'Permanent'],
  ] as const)('keeps media folder presentation copy in %s', (locale, deleteFolder, retention, retentionPeriod, permanent) => {
    document.cookie = `hhc_admin_locale=${locale}; Path=/`
    render(<LocaleProvider><MediaFolderPresentationMessages /></LocaleProvider>)
    expect(screen.getByText(deleteFolder)).toBeInTheDocument()
    expect(screen.getByText(retention)).toBeInTheDocument()
    expect(screen.getByText(retentionPeriod)).toBeInTheDocument()
    expect(screen.getByText(permanent)).toBeInTheDocument()
  })

  it.each([
    ['zh-Hant', '資料請求', '需要處理', '限制處理'],
    ['zh-Hans', '资料请求', '需要处理', '限制处理'],
    ['en', 'Data requests', 'Action required', 'Restrict processing'],
  ] as const)('provides neutral DSR operations labels in %s', (locale, title, status, type) => {
    document.cookie = `hhc_admin_locale=${locale}; Path=/`
    render(<LocaleProvider><DSRMessages /></LocaleProvider>)
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    expect(screen.getByText(status)).toBeInTheDocument()
    expect(screen.getByText(type)).toBeInTheDocument()
  })

  it('keeps the approved Traditional Chinese notification deletion copy', () => {
    document.cookie = 'hhc_admin_locale=zh-Hant; Path=/'
    render(<LocaleProvider><NotificationDeleteMessages /></LocaleProvider>)
    expect(screen.getByRole('heading', { name: '刪除這則通知？' })).toBeInTheDocument()
    expect(screen.getByText('尚未送交服務商的通知將停止；已送出或已送達的通知無法收回。')).toBeInTheDocument()
    expect(screen.getByText('通知已刪除。')).toBeInTheDocument()
  })
})

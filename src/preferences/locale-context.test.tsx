import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { LocaleProvider, useLocale } from './locale-context'

function NotificationDeleteMessages() {
  const { messages } = useLocale()
  return <><h1>{messages.deleteNotificationTitle}</h1><p>{messages.deleteNotificationDescription}</p><p>{messages.notificationDeleted}</p></>
}

describe('LocaleProvider notification copy', () => {
  afterEach(() => {
    cleanup()
    document.cookie = 'hhc_admin_locale=; Max-Age=0; Path=/'
  })

  it('keeps the approved Traditional Chinese notification deletion copy', () => {
    document.cookie = 'hhc_admin_locale=zh-Hant; Path=/'
    render(<LocaleProvider><NotificationDeleteMessages /></LocaleProvider>)
    expect(screen.getByRole('heading', { name: '刪除這則通知？' })).toBeInTheDocument()
    expect(screen.getByText('尚未送交服務商的通知將停止；已送出或已送達的通知無法收回。')).toBeInTheDocument()
    expect(screen.getByText('通知已刪除。')).toBeInTheDocument()
  })
})

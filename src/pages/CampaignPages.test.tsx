import { ToastProvider } from '@hallelujahhomechurch/ui'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../auth/auth-context'
import { convertCampaignZhHans, fillBlankCampaignZhHans } from '../lib/campaign-click-behavior'
import { CmsApiError } from '../lib/cms-api'
import { LocaleProvider } from '../preferences/locale-context'
import { CampaignEditorPage } from './CampaignPages'

vi.mock('../auth/auth-context', () => ({ useAuth: vi.fn() }))

function renderEditor(initialEntry = '/campaigns/new') {
  const router = createMemoryRouter([
    { path: '/campaigns/new', element: <LocaleProvider><ToastProvider dismissLabel="Close"><CampaignEditorPage /></ToastProvider></LocaleProvider> },
    { path: '/campaigns/:campaignId', element: <LocaleProvider><ToastProvider dismissLabel="Close"><CampaignEditorPage /></ToastProvider></LocaleProvider> },
    { path: '/campaigns', element: <h1>Newsletter list</h1> },
  ], { initialEntries: [initialEntry] })
  render(<RouterProvider router={router} />)
  return router
}

describe('campaign discard navigation', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({
      cmsApi: {},
      profile: { permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send'] },
    } as never)
  })

  it('leaves a dirty new campaign after one discard confirmation', async () => {
    const router = renderEditor()
    await userEvent.type(screen.getByLabelText(/^Internal name/), 'Draft newsletter')

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))

    expect(await screen.findByRole('heading', { name: 'Newsletter list' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/campaigns')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('keeps the dirty campaign when discard is cancelled', async () => {
    const router = renderEditor()
    const name = screen.getByLabelText(/^Internal name/)
    await userEvent.type(name, 'Draft newsletter')

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))

    expect(router.state.location.pathname).toBe('/campaigns/new')
    expect(name).toHaveValue('Draft newsletter')
  })

  it('shows but disables AI translation until the new campaign is saved', () => {
    renderEditor()
    expect(screen.getByRole('button', { name: 'Translate all' })).toBeDisabled()
    expect(screen.getByText('Save the Traditional Chinese content before generating AI translations.')).toBeInTheDocument()
    expect(document.querySelector('.campaign-editor-layout')).toBeInTheDocument()
    expect(document.querySelector('.campaign-editor-sidebar > .campaign-editor-card')).toBeInTheDocument()
    expect(document.querySelector('.campaign-editor-content.campaign-editor-card')).toBeInTheDocument()
    expect(document.querySelector('form.content-editor')).not.toBeInTheDocument()
  })

  it('shows a spinner while translations are being generated', async () => {
    const item = {
      id: '10000000-0000-4000-8000-000000000001', version: 7, name: 'Newsletter', channel: 'email', audienceType: 'newsletter', roleId: '', userIds: [], status: 'draft', recipientCount: 0,
      translations: { 'zh-Hant': { subject: '主旨', body: '內容' } }, createdBy: 'user-1', createdAt: '', updatedAt: '',
    }
    const preview = vi.fn(() => new Promise(() => {}))
    vi.mocked(useAuth).mockReturnValue({ cmsApi: { getCampaign: vi.fn().mockResolvedValue(item), previewCampaignTranslation: preview }, profile: { permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send'] } } as never)
    renderEditor('/campaigns/10000000-0000-4000-8000-000000000001')

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))

    expect(document.querySelector('.translation-spinner')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generating translations' })).toBeDisabled()
  })

  it('generates three local previews for a saved campaign and confirms replacement', async () => {
    const item = {
      id: '10000000-0000-4000-8000-000000000001', version: 7, name: 'Newsletter', channel: 'email', audienceType: 'newsletter', roleId: '', userIds: [], status: 'draft', recipientCount: 0,
      translations: { 'zh-Hant': { subject: '主旨', body: '內容' }, en: { subject: 'Old', body: 'Old body' } }, createdBy: 'user-1', createdAt: '', updatedAt: '',
    }
    const preview = vi.fn(async (_id: string, version: number, locale: 'en' | 'ja' | 'ko', replaceExisting: boolean) => ({ sourceLocale: 'zh-Hant' as const, targetLocale: locale, sourceVersion: version, translation: { subject: `${locale} subject`, body: `${locale} body` }, retryAfterSeconds: 600, replaceExisting }))
    vi.mocked(useAuth).mockReturnValue({ cmsApi: { getCampaign: vi.fn().mockResolvedValue(item), previewCampaignTranslation: preview }, profile: { permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send'] } } as never)
    renderEditor('/campaigns/10000000-0000-4000-8000-000000000001')

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    await userEvent.click(screen.getByRole('button', { name: 'Replace and generate' }))

    await waitFor(() => expect(preview).toHaveBeenCalledTimes(3))
    expect(screen.getByRole('button', { name: 'Try again in 600 seconds' })).toBeDisabled()
    expect(preview.mock.calls.every((call) => call[3] === true)).toBe(true)
    await userEvent.click(screen.getByRole('tab', { name: '简体中文' }))
    expect(screen.getByLabelText('Subject')).toHaveValue('主旨')
    expect(screen.getByLabelText('Body')).toHaveValue('内容')
    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getByLabelText('Subject')).toHaveValue('ja subject')
    expect(screen.getByText('AI-generated preview · Not saved')).toBeInTheDocument()
  })

  it('preserves successful sibling previews and displays the shared cooldown', async () => {
    const item = {
      id: '10000000-0000-4000-8000-000000000001', version: 7, name: 'Newsletter', channel: 'email', audienceType: 'newsletter', roleId: '', userIds: [], status: 'draft', recipientCount: 0,
      translations: { 'zh-Hant': { subject: '主旨', body: '內容' } }, createdBy: 'user-1', createdAt: '', updatedAt: '',
    }
    const preview = vi.fn(async (_id: string, version: number, locale: 'en' | 'ja' | 'ko') => {
      if (locale === 'ja') throw Object.assign(new CmsApiError(429, 'translation_rate_limited', ''), { retryAfterSeconds: 73 })
      return { sourceLocale: 'zh-Hant' as const, targetLocale: locale, sourceVersion: version, translation: { subject: `${locale} subject`, body: `${locale} body` } }
    })
    vi.mocked(useAuth).mockReturnValue({ cmsApi: { getCampaign: vi.fn().mockResolvedValue(item), previewCampaignTranslation: preview }, profile: { permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send'] } } as never)
    renderEditor('/campaigns/10000000-0000-4000-8000-000000000001')

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(3))
    expect(screen.getByRole('button', { name: 'Try again in 73 seconds' })).toBeDisabled()
    await userEvent.click(screen.getByRole('tab', { name: 'English' }))
    expect(screen.getByLabelText('Subject')).toHaveValue('en subject')
    await userEvent.click(screen.getByRole('tab', { name: '한국어' }))
    expect(screen.getByLabelText('Subject')).toHaveValue('ko subject')
    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getByText('Too many translation requests. Try again later.')).toBeInTheDocument()
  })

  it('keeps successful campaign siblings and does not retry content-filtered copy', async () => {
    const item = {
      id: '10000000-0000-4000-8000-000000000001', version: 7, name: 'Newsletter', channel: 'email', audienceType: 'newsletter', roleId: '', userIds: [], status: 'draft', recipientCount: 0,
      translations: { 'zh-Hant': { subject: '主旨', body: '內容' } }, createdBy: 'user-1', createdAt: '', updatedAt: '',
    }
    const preview = vi.fn(async (_id: string, version: number, locale: 'en' | 'ja' | 'ko') => {
      if (locale === 'ja') throw new CmsApiError(422, 'translation_content_filtered', 'sensitive provider body')
      return { sourceLocale: 'zh-Hant' as const, targetLocale: locale, sourceVersion: version, translation: { subject: `${locale} subject`, body: `${locale} body` } }
    })
    vi.mocked(useAuth).mockReturnValue({ cmsApi: { getCampaign: vi.fn().mockResolvedValue(item), previewCampaignTranslation: preview }, profile: { permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send'] } } as never)
    renderEditor('/campaigns/10000000-0000-4000-8000-000000000001')

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(3))
    await userEvent.click(screen.getByRole('tab', { name: 'English' }))
    expect(screen.getByLabelText('Subject')).toHaveValue('en subject')
    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getByText('The AI safety filter rejected this content. Translate it manually or contact an administrator.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry 日本語 preview' })).not.toBeInTheDocument()
    expect(screen.queryByText('sensitive provider body')).not.toBeInTheDocument()
  })
})

describe('campaign Simplified Chinese completion', () => {
  it('fills only blank fields and preserves editor copy', () => {
    const result = fillBlankCampaignZhHans({
      'zh-Hant': { subject: '聚會提醒', body: '請攜帶聖經。' },
      'zh-Hans': { subject: '自訂标题', body: '' },
    })
    expect(result['zh-Hans']).toEqual({ subject: '自訂标题', body: '请携带圣经。' })
  })

  it('replaces both Simplified Chinese fields when confirmed', () => {
    expect(convertCampaignZhHans({
      'zh-Hant': { subject: '聚會提醒', body: '請攜帶聖經。' },
      'zh-Hans': { subject: '舊標題', body: '舊內容' },
    }, true)['zh-Hans']).toEqual({ subject: '聚会提醒', body: '请携带圣经。' })
  })
})

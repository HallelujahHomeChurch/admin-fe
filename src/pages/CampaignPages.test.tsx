import { ToastProvider } from '@hallelujahhomechurch/ui'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { pasteText } from '../test/paste-text'

import { useAuth } from '../auth/auth-context'
import { convertCampaignZhHans, fillBlankCampaignZhHans } from '../lib/campaign-click-behavior'
import { CmsApiError } from '../lib/cms-api'
import { LocaleProvider, useLocale } from '../preferences/locale-context'
import { CampaignEditorPage, CampaignsPage } from './CampaignPages'

function LocaleSwitch() { const { setLocale } = useLocale(); return <button onClick={() => setLocale('zh-Hant')}>Change UI language</button> }

vi.mock('../auth/auth-context', () => ({ useAuth: vi.fn() }))

function renderEditor(initialEntry = '/campaigns/new') {
  const router = createMemoryRouter([
    { path: '/campaigns/new', element: <LocaleProvider><LocaleSwitch /><ToastProvider dismissLabel="Close"><CampaignEditorPage /></ToastProvider></LocaleProvider> },
    { path: '/campaigns/:campaignId', element: <LocaleProvider><LocaleSwitch /><ToastProvider dismissLabel="Close"><CampaignEditorPage /></ToastProvider></LocaleProvider> },
    { path: '/campaigns', element: <h1>Newsletter list</h1> },
  ], { initialEntries: [initialEntry] })
  render(<RouterProvider router={router} />)
  return router
}

function renderList() {
  const router = createMemoryRouter([
    { path: '/campaigns', element: <LocaleProvider><LocaleSwitch /><ToastProvider dismissLabel="Close"><CampaignsPage /></ToastProvider></LocaleProvider> },
    { path: '/campaigns/new', element: <h1>Composer</h1> },
  ], { initialEntries: ['/campaigns'] })
  render(<RouterProvider router={router} />)
  return router
}

describe('logical notification list', () => {
  beforeEach(() => {
    document.cookie = 'hhc_admin_locale=en; Path=/'
  })

  it('shows one bulletin row with ordered channels and aggregate delivery totals', async () => {
    const item = {
      key: 'bulletin:issue-1:general:0', primaryCampaignId: '10000000-0000-4000-8000-000000000001', name: 'Weekly bulletin', status: 'partial_failure', updatedAt: '2026-09-22T00:00:00Z',
      channels: [
        { campaignId: '10000000-0000-4000-8000-000000000002', channel: 'web_push', status: 'completed_with_failures', deliverySummary: { total: 188, sent: 187, failed: 1, retryableFailed: 0, pending: 0, processing: 0, submitted: 0, suppressed: 0 } },
        { campaignId: '10000000-0000-4000-8000-000000000001', channel: 'email', status: 'completed', deliverySummary: { total: 200, sent: 200, failed: 0, retryableFailed: 0, pending: 0, processing: 0, submitted: 0, suppressed: 0 } },
      ],
      deliverySummary: { total: 388, sent: 387, failed: 1, retryableFailed: 0, pending: 0, processing: 0, submitted: 0, suppressed: 0 },
    }
    const listNotificationSummaries = vi.fn().mockResolvedValue({ items: [item], total: 1 })
    vi.mocked(useAuth).mockReturnValue({ cmsApi: { listNotificationSummaries }, profile: { permissions: ['campaigns:read', 'campaigns:write'] } } as never)

    renderList()

    expect(await screen.findByText('Weekly bulletin')).toBeInTheDocument()
    expect(screen.getByText('Web Push / Email')).toBeInTheDocument()
    expect(screen.getByText('387 / 388')).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', `/campaigns/${item.primaryCampaignId}`)
    expect(listNotificationSummaries).toHaveBeenCalledWith(1, 20, '', expect.any(AbortSignal), 'updatedAt', 'desc')
  })
})

describe('notification composer', () => {
  beforeEach(() => {
    document.cookie = 'hhc_admin_locale=en; Path=/'
  })

  it('opens the shared template selector and routes to the selected composer', async () => {
    vi.mocked(useAuth).mockReturnValue({ cmsApi: { listNotificationSummaries: vi.fn().mockResolvedValue({ items: [], total: 0 }) }, profile: { permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send', 'cms:bulletins:read'] } } as never)
    const router = renderList()

    await userEvent.click(await screen.findByRole('button', { name: 'Create newsletter' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Blank notification')
    await userEvent.click(screen.getByRole('button', { name: "Children's bulletin notification" }))

    expect(router.state.location.pathname).toBe('/campaigns/new')
    expect(router.state.location.search).toBe('?template=weekly_bulletin_children')
  })

  it('protects edited custom content on return', async () => {
    vi.mocked(useAuth).mockReturnValue({cmsApi: {}, api: {}, profile: { permissions: ['campaigns:read','campaigns:write','campaigns:send'] }} as never)
    renderEditor('/campaigns/new?template=custom')
    await pasteText(screen.getByLabelText('Notification name'), 'Unsaved')
    await userEvent.click(screen.getByRole('button', {name: 'Back'}))
    await userEvent.click(screen.getByRole('button', {name: 'Keep editing'}))
    expect(screen.getByLabelText('Notification name')).toHaveValue('Unsaved')
  })

  it.each(['custom','weekly_bulletin_general'])('does not submit a %s template with write alone', template => {
    vi.mocked(useAuth).mockReturnValue({cmsApi: {}, profile: {permissions: ['campaigns:read','campaigns:write']}} as never)
    renderEditor('/campaigns/new?template=' + template)
    expect(screen.getByRole('heading')).toHaveTextContent('Access denied')
  })

  it('submits both custom channels in one request', async () => {
    const submitCustomNotifications = vi.fn().mockResolvedValue(undefined)
    vi.mocked(useAuth).mockReturnValue({ cmsApi: { submitCustomNotifications }, api: {}, profile: { permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send'] } } as never)
    renderEditor('/campaigns/new?template=custom')

    await pasteText(screen.getByLabelText('Notification name'), 'Sunday reminder')
    await pasteText(screen.getByLabelText('Subject'), 'Worship starts soon')
    await pasteText(screen.getByLabelText('Body'), 'Join us at 10:00.')
    await userEvent.click(screen.getByRole('button', { name: 'Send newsletter' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Email · Newsletter subscribers / Web Push · All push subscribers')
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Send newsletter' }))

    await waitFor(() => expect(submitCustomNotifications).toHaveBeenCalledTimes(1))
    const [input, key] = submitCustomNotifications.mock.calls[0]
    expect(input.name).toBe('Sunday reminder')
    for(const notification of input.notifications)expect(notification.translations['zh-Hant']).toMatchObject({subject:'Worship starts soon',body:'Join us at 10:00.'})
    expect(key).toMatch(/^[0-9a-f-]{36}$/)
    expect(input.notifications.map((item: { channel: string; audienceType: string }) => [item.channel, item.audienceType])).toEqual([['email', 'newsletter'], ['web_push', 'all']])
  })

  it('loads only published issues for the selected bulletin series and sends the locked preview', async () => {
    const issue = (id: string, series: 'general' | 'children') => ({ id, issueNumber: Number(id), issueDate: '2026-09-20', status: 'published', version: 1, createdBy: 'user-1', updatedBy: 'user-1', createdAt: '', updatedAt: '', versions: [{ id: `${id}-version`, issueId: id, series, locale: 'zh-Hant', title: id, subtitle: '', pdfAssetId: 'asset-1', pdfFileName: 'weekly.pdf', status: 'published', version: 1, createdAt: '', updatedAt: '' }] })
    const children = issue('1740', 'children')
    const preview = { name: 'Children weekly bulletin 1740', series: 'children', hasPreviousNotification: true, latestGeneration: 1, latestAt: '2026-09-24T00:00:00Z', notifications: [{ channel: 'email', audienceType: 'bulletin_members', translations: { 'zh-Hant': { subject: '兒童週報 1740', body: '已發布' } } }, { channel: 'web_push', audienceType: 'bulletin_members', translations: { 'zh-Hant': { subject: '兒童週報 1740', body: '已發布' } } }] }
    const previewBulletinNotification = vi.fn().mockResolvedValue(preview)
    const submitBulletinNotification = vi.fn().mockResolvedValue({ issueId: children.id, series: 'children', notificationGeneration: 2 })
    vi.mocked(useAuth).mockReturnValue({ cmsApi: { listBulletins: vi.fn().mockResolvedValue({ data: [issue('1739', 'general'), children], meta: { page: 1, pageSize: 100, total: 2 } }), previewBulletinNotification, submitBulletinNotification }, profile: { permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send', 'cms:bulletins:read'] } } as never)
    renderEditor('/campaigns/new?template=weekly_bulletin_children')

    expect(await screen.findByDisplayValue('Children weekly bulletin 1740')).toBeDisabled()
    expect(previewBulletinNotification).toHaveBeenCalledWith(children.id, 'children', expect.any(AbortSignal))
    expect(screen.getByText(/兒童週報 1740/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Send newsletter' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Email · Eligible bulletin members')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('This issue was sent before')
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Send newsletter' }))

    await waitFor(() => expect(submitBulletinNotification).toHaveBeenCalledWith(children.id, 'children', expect.stringMatching(/^[0-9a-f-]{36}$/)))
  })
})

describe('campaign discard navigation', () => {
  beforeEach(() => {
    document.cookie = 'hhc_admin_locale=en; Path=/'
    vi.mocked(useAuth).mockReturnValue({
      cmsApi: {},
      profile: { permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send'] },
    } as never)
  })

  it('preserves an edited campaign when the UI language changes', async () => {
    document.cookie = 'hhc_admin_locale=en; Path=/'
    const item = { id: '10000000-0000-4000-8000-000000000001', version: 7, name: 'Newsletter', channel: 'email', audienceType: 'newsletter', roleId: '', userIds: [], status: 'draft', recipientCount: 0, translations: { 'zh-Hant': { subject: 'Subject', body: 'Body' } }, createdBy: 'user-1', createdAt: '', updatedAt: '' }
    const getCampaign = vi.fn().mockResolvedValue(item)
    vi.mocked(useAuth).mockReturnValue({ cmsApi: { getCampaign }, profile: { permissions: ['campaigns:read', 'campaigns:write'] } } as never)
    renderEditor(`/campaigns/${item.id}`)
    await userEvent.type(await screen.findByDisplayValue('Newsletter'), ' draft')
    await userEvent.click(screen.getByRole('button', { name: 'Change UI language' }))
    expect(await screen.findByDisplayValue('Newsletter draft')).toBeInTheDocument()
    expect(getCampaign).toHaveBeenCalledTimes(1)
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  })

  it('leaves a dirty new campaign after one discard confirmation', async () => {
    const router = renderEditor()
    await userEvent.type(screen.getByLabelText(/^Notification name/), 'Draft newsletter')

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))

    expect(await screen.findByRole('heading', { name: 'Newsletter list' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/campaigns')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('keeps the dirty campaign when discard is cancelled', async () => {
    const router = renderEditor()
    const name = screen.getByLabelText(/^Notification name/)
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

describe('bulletin notification channels', () => {
	beforeEach(() => {
		document.cookie = 'hhc_admin_locale=en; Path=/'
	})

	const summary = (failed: number) => ({ total: 10, pending: 0, processing: 0, submitted: 0, sent: 10 - failed, failed, retryableFailed: failed, suppressed: 0 })
	const email = {
		id: '10000000-0000-4000-8000-000000000001', version: 1, name: 'Weekly bulletin', source: { kind: 'bulletin', issueId: '20000000-0000-4000-8000-000000000001', notificationGeneration: 0 }, channel: 'email' as const, audienceType: 'bulletin_members' as const,
		status: 'completed_with_failures' as const, recipientCount: 10, deliverySummary: summary(2), translations: { 'zh-Hant': { subject: '週報', body: '內容' } }, createdBy: 'user-1', createdAt: '2026-09-24T00:00:00Z', updatedAt: '2026-09-24T00:00:00Z',
	}
	const push = { ...email, id: '10000000-0000-4000-8000-000000000002', channel: 'web_push' as const, deliverySummary: summary(1) }
	const deliveries = { items: [], page: 1, perPage: 20, total: 10, summary: summary(2), campaignStatus: 'completed_with_failures' as const }

	it('shows Email and Web Push siblings and retries each child independently', async () => {
		const retryFailedCampaignDeliveries = vi.fn().mockResolvedValue({})
		const listCampaigns = vi.fn().mockResolvedValue({ items: [email, push], page: 1, perPage: 20, total: 2 })
		vi.mocked(useAuth).mockReturnValue({ cmsApi: { getCampaign: vi.fn().mockResolvedValue(email), listCampaignDeliveries: vi.fn().mockResolvedValue(deliveries), listCampaigns, retryFailedCampaignDeliveries }, profile: { permissions: ['campaigns:read', 'campaigns:send'] } } as never)

		renderEditor(`/campaigns/${email.id}`)

		expect(await screen.findByRole('heading', { name: 'Notification channels' })).toBeInTheDocument()
		expect(listCampaigns).toHaveBeenCalledWith(1, 20, '', expect.any(AbortSignal), email.source.issueId)
		expect(screen.getByRole('link', { name: 'View Email details' })).toHaveAttribute('href', `/campaigns/${email.id}`)
		expect(screen.getByRole('link', { name: 'View Web Push details' })).toHaveAttribute('href', `/campaigns/${push.id}`)
		expect(screen.getAllByText('Recipients 10')).toHaveLength(2)
		expect(screen.getByText('Failed 2')).toBeInTheDocument()
		expect(screen.getByText('Failed 1')).toBeInTheDocument()

		await userEvent.click(screen.getByRole('button', { name: 'Retry failed Email deliveries' }))
		await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Retry failed Email deliveries' }))
		await waitFor(() => expect(retryFailedCampaignDeliveries).toHaveBeenLastCalledWith(email.id))

		await userEvent.click(screen.getByRole('button', { name: 'Retry failed Web Push deliveries' }))
		await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Retry failed Web Push deliveries' }))
		await waitFor(() => expect(retryFailedCampaignDeliveries).toHaveBeenLastCalledWith(push.id))
	})

	it('refreshes an accepted retry without resubmitting after readback fails', async () => {
    const retryFailedCampaignDeliveries = vi.fn().mockResolvedValue({})
    const getCampaign = vi.fn().mockResolvedValueOnce(email).mockRejectedValueOnce(new Error()).mockResolvedValue(email)
    const listCampaigns = vi.fn().mockResolvedValue({items: [email, push], total: 2})
    vi.mocked(useAuth).mockReturnValue({cmsApi:{getCampaign, listCampaignDeliveries: vi.fn().mockResolvedValue(deliveries), listCampaigns, retryFailedCampaignDeliveries},profile:{permissions:['campaigns:read','campaigns:send']}} as never)
    renderEditor('/campaigns/' + email.id)
    const name = 'Retry failed Email deliveries'
    await userEvent.click(await screen.findByRole('button', {name}))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name}))
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry queued')
    expect(screen.queryByRole('button',{name})).toBeNull()
    await userEvent.click(screen.getByRole('button',{name:'Refresh results'}))
    await waitFor(() => expect(getCampaign).toHaveBeenCalledTimes(3))
    expect(retryFailedCampaignDeliveries).toHaveBeenCalledTimes(1)
  })

  it.each(['siblings','deliveries'])('retains the retry receipt when the slower %s read fails', async failed => {
    const retryFailedCampaignDeliveries = vi.fn().mockResolvedValue({})
    const listCampaigns = vi.fn().mockResolvedValue({items:[email,push],total:2})
    const listCampaignDeliveries = vi.fn().mockResolvedValue(deliveries)
    vi.mocked(useAuth).mockReturnValue({cmsApi:{getCampaign: vi.fn().mockResolvedValue(email), listCampaignDeliveries, listCampaigns, retryFailedCampaignDeliveries},profile:{permissions:['campaigns:read','campaigns:send']}} as never)
    renderEditor('/campaigns/' + email.id)
    const name = 'Retry failed Email deliveries'
    await userEvent.click(await screen.findByRole('button', {name}))
    let fail!: () => void
    const slow = failed === 'siblings' ? listCampaigns : listCampaignDeliveries
    slow.mockImplementationOnce(() => new Promise((_,reject) => { fail = () => reject(new Error()) }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name}))
    await waitFor(() => expect(slow).toHaveBeenCalledTimes(2))
    fail()
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry queued')
    expect(screen.queryByRole('button',{name})).toBeNull()
    expect(retryFailedCampaignDeliveries).toHaveBeenCalledTimes(1)
  })

  it('marks a missing sibling as not created', async () => {
		vi.mocked(useAuth).mockReturnValue({ cmsApi: { getCampaign: vi.fn().mockResolvedValue(email), listCampaignDeliveries: vi.fn().mockResolvedValue(deliveries), listCampaigns: vi.fn().mockResolvedValue({ items: [email], page: 1, perPage: 20, total: 1 }) }, profile: { permissions: ['campaigns:read'] } } as never)

		renderEditor(`/campaigns/${email.id}`)

		expect(await screen.findByRole('heading', { name: 'Notification channels' })).toBeInTheDocument()
		expect(screen.getByText('Not created')).toBeInTheDocument()
		expect(screen.queryByRole('link', { name: 'View Web Push details' })).not.toBeInTheDocument()
	})

	it('loads all pages and keeps sibling channels within the same bulletin generation', async () => {
		const currentEmail = { ...email, source: { ...email.source, notificationGeneration: 1 } }
		const currentPush = { ...push, id: '10000000-0000-4000-8000-000000000003', source: { ...push.source, notificationGeneration: 1 } }
		const older = Array.from({ length: 20 }, (_, index) => ({ ...email, id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}` }))
		const listCampaigns = vi.fn().mockImplementation(async (page: number) => page === 1
			? { items: older, page: 1, perPage: 20, total: 22 }
			: { items: [currentEmail, currentPush], page: 2, perPage: 20, total: 22 })
		vi.mocked(useAuth).mockReturnValue({ cmsApi: { getCampaign: vi.fn().mockResolvedValue(currentEmail), listCampaignDeliveries: vi.fn().mockResolvedValue(deliveries), listCampaigns }, profile: { permissions: ['campaigns:read'] } } as never)

		renderEditor(`/campaigns/${currentEmail.id}`)

		expect(await screen.findByRole('link', { name: 'View Web Push details' })).toHaveAttribute('href', `/campaigns/${currentPush.id}`)
		expect(listCampaigns).toHaveBeenCalledWith(2, 20, '', expect.any(AbortSignal), currentEmail.source.issueId)
	})

	it('does not load sibling campaigns for a manually created campaign', async () => {
		const manual = { ...email, source: undefined }
		const listCampaigns = vi.fn()
		vi.mocked(useAuth).mockReturnValue({ cmsApi: { getCampaign: vi.fn().mockResolvedValue(manual), listCampaignDeliveries: vi.fn().mockResolvedValue(deliveries), listCampaigns }, profile: { permissions: ['campaigns:read'] } } as never)

		renderEditor(`/campaigns/${manual.id}`)

		await screen.findByRole('heading', { name: 'Delivery result' })
		expect(listCampaigns).not.toHaveBeenCalled()
		expect(screen.queryByRole('heading', { name: 'Notification channels' })).not.toBeInTheDocument()
	})

	it('shows readable delivery targets and hides retry for permanent failures', async () => {
		const manual = { ...push, source: undefined, deliverySummary: { ...summary(1), retryableFailed: 0 } }
		const results = {
			items: [
				{ recipientId: '30000000-0000-4000-8000-000000000001', userId: '40000000-0000-4000-8000-000000000001', displayName: 'HHC Member', accountAvailable: true, channel: 'web_push', locale: 'zh-Hant', status: 'sent', attemptCount: 1, generationAttemptCount: 1, attemptCountKnown: true, updatedAt: '' },
				{ recipientId: '30000000-0000-4000-8000-000000000002', channel: 'web_push', locale: 'zh-Hant', status: 'failed', attemptCount: 5, generationAttemptCount: 5, attemptCountKnown: false, failureCode: 'invalid_endpoint', updatedAt: '' },
			], page: 1, perPage: 20, total: 2, summary: manual.deliverySummary, campaignStatus: 'completed_with_failures',
		}
		vi.mocked(useAuth).mockReturnValue({ cmsApi: { getCampaign: vi.fn().mockResolvedValue(manual), listCampaignDeliveries: vi.fn().mockResolvedValue(results), listCampaigns: vi.fn() }, profile: { permissions: ['campaigns:read', 'campaigns:send'] } } as never)

		renderEditor(`/campaigns/${manual.id}`)

		expect(await screen.findByText('HHC Member · 30000000…0001')).toBeInTheDocument()
		expect(screen.getByText('Anonymous device · 30000000…0002')).toBeInTheDocument()
		expect(screen.getByText('Historical count unavailable')).toBeInTheDocument()
		expect(screen.queryByRole('button', { name: 'Retry failed' })).not.toBeInTheDocument()
		expect(document.querySelector('.campaign-results-layout')).toBeInTheDocument()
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

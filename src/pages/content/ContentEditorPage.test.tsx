import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import type { ReactNode } from 'react'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { CmsApiError, type ContentWriteInput } from '../../lib/cms-api'
import { LocaleProvider, useLocale } from '../../preferences/locale-context'
import { ContentEditorPage } from './ContentEditorPage'
import { StatementPublicationPanel } from './StatementPublicationPanel'
import { ContentModulePage } from './ContentModulePage'
import type { StatementDocument } from './statement-document'

function LocaleSwitch() { const { setLocale } = useLocale(); return <button onClick={() => setLocale('zh-Hant')}>Change UI language</button> }

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))

const item = {
  id: 'news-1',
  module: 'news' as const,
  status: 'draft' as const,
  version: 1,
  isPublished: false,
  slug: 'summer-gathering',
  displayDate: '2026-07-13',
  featured: true,
  detailLayout: 'left' as const,
  translations: [{ locale: 'zh-Hant' as const, title: 'Summer gathering', summary: 'Summary', summaryStatus: 'ready' as const, body: 'Body', imageAlt: 'Cover' }],
  createdBy: 'admin',
  updatedBy: 'admin',
  createdAt: '2026-07-13T00:00:00Z',
  updatedAt: '2026-07-13T00:00:00Z',
}

const cmsApi = {
  listContent: vi.fn(),
  getContent: vi.fn(),
  createContent: vi.fn(),
  updateContent: vi.fn(),
  publishContent: vi.fn(),
  unpublishContent: vi.fn(),
  deleteContent: vi.fn(),
  listContentRevisions: vi.fn(),
  restoreContentRevision: vi.fn(),
  createNewsCoverUpload: vi.fn(),
  completeNewsCoverUpload: vi.fn(),
  getNewsCoverStatus: vi.fn(),
  retryNewsCoverScan: vi.fn(),
  previewStatementInlineImage: vi.fn(),
  uploadFile: vi.fn(),
  previewContentTranslation: vi.fn(),
}

function Providers({ children }: { children: ReactNode }) {
  return <LocaleProvider><LocaleSwitch /><ToastProvider dismissLabel="Close">{children}</ToastProvider></LocaleProvider>
}

describe('typed content routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.cookie = 'hhc_admin_locale=en; Path=/'
    cmsApi.listContent.mockResolvedValue({ data: [item], meta: { page: 1, pageSize: 20, total: 1 } })
    cmsApi.getContent.mockResolvedValue(item)
    cmsApi.updateContent.mockResolvedValue({ ...item, version: 2 })
    cmsApi.getNewsCoverStatus.mockResolvedValue({ id: 'cover-1', uploadStatus: 'completed', scanStatus: 'clean', processingStatus: 'ready', retryable: false })
    vi.mocked(useAuth).mockReturnValue({
      cmsApi,
      profile: { permissions: ['cms:pages:read', 'cms:pages:write', 'cms:pages:publish', 'cms:news:read', 'cms:news:write', 'cms:news:publish'] },
    } as never)
  })

  it('preserves an edited news draft when the UI language changes', async () => {
    const router = createMemoryRouter([{ path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers> }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)
    await screen.findByDisplayValue('Summer gathering')
    await userEvent.type(screen.getByLabelText('Title'), ' draft')
    await userEvent.click(screen.getByRole('button', { name: 'Change UI language' }))
    expect(await screen.findByDisplayValue('Summer gathering draft')).toBeInTheDocument()
    expect(cmsApi.getContent).toHaveBeenCalledTimes(1)
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  })

  it('shows invalid dates only as a save error toast without retry or API writes', async () => {
    cmsApi.getContent.mockResolvedValue({...item, kind: 'statement', popupStartsAt: '2026-09-20T16:00:00Z', popupEndsAt: '2026-09-08T16:00:00Z'})
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await screen.findByDisplayValue('Summer gathering')
    expect(document.querySelector('.form-error')).toBeNull()
    expect(document.querySelector('.hhc-toast--danger')).toBeNull()
    await userEvent.type(screen.getByLabelText('Title'), '!')
    await userEvent.click(screen.getByRole('button', {name: 'Save draft'}))
    await waitFor(() => expect(document.querySelector('.hhc-toast--danger')).not.toBeNull())
    expect(screen.queryByRole('button', {name: 'Retry'})).not.toBeInTheDocument()
    expect(cmsApi.updateContent).not.toHaveBeenCalled()
  })

  it('locks statement type and removes summary while preserving saved dates and simplified conversion', async () => {
    cmsApi.getContent.mockResolvedValue({...item,kind:'statement',popupStartsAt:'2026-09-07T10:01:16Z',popupEndsAt:'2026-09-21T10:01:16Z',translations:[{locale:'zh-Hant',title:'教會聲明',body:'建立家庭祭壇。',bodyJson:{schemaVersion:1,blocks:[{id:'copy',type:'paragraph',alignment:'start',content:[{type:'text',text:'建立家庭祭壇。'}]}]},summary:'社區關懷',imageAlt:''}]})
    const router=createMemoryRouter([{path:'/content/news/:contentId',element:<Providers><ContentEditorPage module="news" /></Providers>}],{initialEntries:['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await screen.findByDisplayValue('教會聲明')
    expect(document.querySelector('input[type="datetime-local"]')).toBeNull()
    expect(screen.queryByLabelText('Content type')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Manual summary (optional)')).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Translate all'})).toBeInTheDocument()
    expect(screen.getByRole('toolbar',{name:'Text formatting toolbar'})).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button',{name:'Preview'}))
    expect(screen.queryByRole('toolbar',{name:'Text formatting toolbar'})).not.toBeInTheDocument()
    expect(document.querySelector('.statement-editor-preview')).toHaveTextContent('建立家庭祭壇。')
    await userEvent.click(screen.getByRole('button',{name:'Edit'}))
    await userEvent.type(screen.getByLabelText('Title'), '!')
    await userEvent.click(screen.getByRole('button',{name:'Save draft'}))
    await waitFor(()=>expect(cmsApi.updateContent).toHaveBeenCalledWith('news','news-1',1,expect.objectContaining({kind:'statement',popupStartsAt:'2026-09-07T10:01:16Z',popupEndsAt:'2026-09-21T10:01:16Z',translations:expect.arrayContaining([expect.objectContaining({locale:'zh-Hant',body:'建立家庭祭壇。',bodyJson:expect.objectContaining({schemaVersion:1})}),expect.objectContaining({locale:'zh-Hans',body:'建立家庭祭坛。',bodyJson:expect.objectContaining({schemaVersion:1})})])})))
  })

  it('previews a selected statement image locally and uploads it only when saving', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:statement-photo')
    URL.revokeObjectURL = vi.fn()
    const statement = {...item, kind: 'statement' as const, translations: [{locale: 'zh-Hant' as const, title: 'Statement', body: 'Before', bodyJson: {schemaVersion: 1 as const, blocks: [{id: 'copy', type: 'paragraph' as const, alignment: 'start' as const, content: [{type: 'text' as const, text: 'Before'}]}]}}]}
    cmsApi.getContent.mockResolvedValue(statement)
    cmsApi.createNewsCoverUpload.mockResolvedValue({asset: {id: 'stored-photo'}, uploadTarget: {url: 'https://upload.example/photo', method: 'PUT', headers: {}, expiresAt: '2026-09-20T00:00:00Z'}})
    cmsApi.completeNewsCoverUpload.mockResolvedValue(statement)
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await screen.findByDisplayValue('Statement')
    expect(screen.getByRole('button', {name: 'Insert image'})).toBeEnabled()
    await userEvent.upload(document.querySelector('.statement-editor-toolbar input[type="file"]') as HTMLInputElement, new File(['image'], 'photo.png', {type: 'image/png'}))
    expect(URL.createObjectURL).toHaveBeenCalled()
    expect(document.querySelector('.statement-editor .tiptap')?.innerHTML).toContain('figure')
    await waitFor(() => expect(document.querySelector('.statement-editor-image img')).not.toBeNull())
    expect(cmsApi.createNewsCoverUpload).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', {name: 'Save draft'}))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalled())
    expect(cmsApi.createNewsCoverUpload).toHaveBeenCalledWith('news-1', expect.objectContaining({usage: 'inline'}), expect.any(String))
    const input = cmsApi.updateContent.mock.calls.at(-1)![3] as ContentWriteInput
    expect((input.translations.find((translation) => translation.locale === 'zh-Hant')!.bodyJson as StatementDocument).blocks.find((block) => block.type === 'image')).toMatchObject({type: 'image', assetId: 'stored-photo'})
  })

  it('saves a pasted image instead of losing it when the statement is reloaded', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:pasted-statement-photo')
    URL.revokeObjectURL = vi.fn()
    const statement = {...item, kind: 'statement' as const, translations: [{locale: 'zh-Hant' as const, title: 'Statement', body: 'Before', bodyJson: {schemaVersion: 1 as const, blocks: [{id: 'copy', type: 'paragraph' as const, alignment: 'start' as const, content: [{type: 'text' as const, text: 'Before'}]}]}}]}
    cmsApi.getContent.mockResolvedValue(statement)
    cmsApi.createNewsCoverUpload.mockResolvedValue({asset: {id: 'pasted-photo'}, uploadTarget: {url: 'https://upload.example/photo', method: 'PUT', headers: {}, expiresAt: '2026-09-20T00:00:00Z'}})
    cmsApi.completeNewsCoverUpload.mockResolvedValue(statement)
    cmsApi.updateContent.mockImplementation(async (_module, _id, _version, input: ContentWriteInput) => ({...statement, version: 2, translations: input.translations}))
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    const page = render(<RouterProvider router={router} />)
    await screen.findByDisplayValue('Statement')

    const file = new File(['image'], 'pasted.png', {type: 'image/png'})
    fireEvent.paste(document.querySelector('.statement-editor .tiptap')!, {clipboardData: {files: [file], items: [{kind: 'file', type: 'image/png', getAsFile: () => file}], getData: () => ''}})
    await waitFor(() => expect(document.querySelector('.statement-editor-image img')).not.toBeNull())
    expect(cmsApi.createNewsCoverUpload).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', {name: 'Save draft'}))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalled())
    const input = cmsApi.updateContent.mock.calls.at(-1)![3] as ContentWriteInput
    expect((input.translations.find((translation) => translation.locale === 'zh-Hant')!.bodyJson as StatementDocument).blocks.find((block) => block.type === 'image')).toMatchObject({type: 'image', assetId: 'pasted-photo'})
    await waitFor(() => expect(screen.queryByRole('button', {name: 'Saving'})).not.toBeInTheDocument())
    expect(screen.getByRole('button', {name: 'Save draft'})).toBeDisabled()
    await waitFor(() => expect(screen.getByRole('button', {name: 'Publish'})).toBeEnabled())
    expect(document.querySelector('.statement-editor-image img')).not.toBeNull()
    page.unmount()
    cmsApi.getContent.mockResolvedValue({...statement, version: 2, translations: input.translations})
    cmsApi.previewStatementInlineImage.mockResolvedValue(new Blob(['image'], {type: 'image/png'}))
    cmsApi.publishContent.mockResolvedValue({...statement, version: 2, status: 'publishing'})
    const reloaded = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={reloaded} />)
    await waitFor(() => expect(document.querySelector('.statement-editor-image img')).not.toBeNull())
    expect(screen.getByRole('button', {name: 'Publish'})).toBeEnabled()
    await userEvent.click(screen.getByRole('button', {name: 'Publish'}))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Publish'}))
    await waitFor(() => expect(cmsApi.publishContent).toHaveBeenCalledWith('news', 'news-1', 2, expect.any(Object)))
  })

  it('pastes and saves every image in a multi-file clipboard event', async () => {
    URL.createObjectURL = vi.fn((file: File) => `blob:${file.name}`)
    URL.revokeObjectURL = vi.fn()
    cmsApi.getContent.mockResolvedValue({...item, kind: 'statement'})
    cmsApi.createNewsCoverUpload.mockReset()
      .mockResolvedValueOnce({asset: {id: 'first-photo'}, uploadTarget: {url: 'https://upload.example/first', method: 'PUT', headers: {}, expiresAt: '2026-09-20T00:00:00Z'}})
      .mockResolvedValueOnce({asset: {id: 'second-photo'}, uploadTarget: {url: 'https://upload.example/second', method: 'PUT', headers: {}, expiresAt: '2026-09-20T00:00:00Z'}})
    cmsApi.completeNewsCoverUpload.mockResolvedValue(item)
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await screen.findByRole('button', {name: 'Insert image'})
    const files = [new File(['first'], 'first.png', {type: 'image/png'}), new File(['second'], 'second.png', {type: 'image/png'})]
    fireEvent.paste(document.querySelector('.statement-editor .tiptap')!, {clipboardData: {files, items: files.map((file) => ({kind: 'file', type: file.type, getAsFile: () => file})), getData: () => ''}})
    await waitFor(() => expect(document.querySelectorAll('.statement-editor-image img')).toHaveLength(2))
    await userEvent.click(screen.getByRole('button', {name: 'Save draft'}))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalled())
    const input = cmsApi.updateContent.mock.calls.at(-1)![3] as ContentWriteInput
    expect((input.translations.find((translation) => translation.locale === 'zh-Hant')!.bodyJson as StatementDocument).blocks.filter((block) => block.type === 'image').map((block) => block.assetId)).toEqual(['first-photo', 'second-photo'])
  })

  it('warns instead of silently dropping an image pasted beyond the 10-image limit', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:existing-photo')
    URL.revokeObjectURL = vi.fn()
    const bodyJson: StatementDocument = {schemaVersion: 1, blocks: Array.from({length: 10}, (_, index) => ({id: `photo-${index}`, type: 'image' as const, assetId: `photo-${index}`, size: 'full' as const, alignment: 'center' as const, alt: {mode: 'decorative' as const}}))}
    cmsApi.getContent.mockResolvedValue({...item, kind: 'statement', translations: [{locale: 'zh-Hant', title: 'Statement', body: '', bodyJson}]})
    cmsApi.previewStatementInlineImage.mockResolvedValue(new Blob(['image'], {type: 'image/png'}))
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await screen.findByDisplayValue('Statement')
    const file = new File(['image'], 'eleventh.png', {type: 'image/png'})
    fireEvent.paste(document.querySelector('.statement-editor .tiptap')!, {clipboardData: {files: [file], items: [{kind: 'file', type: file.type, getAsFile: () => file}], getData: () => ''}})
    await waitFor(() => expect(document.querySelector('.hhc-toast--danger')).toHaveTextContent('A statement can contain up to 10 images.'))
    expect(cmsApi.createNewsCoverUpload).not.toHaveBeenCalled()
  })

  it.each(['<img src="https://example.com/photo.png">', '<img/>'])('rejects an HTML-only image instead of displaying an image that cannot be saved: %s', async (html) => {
    cmsApi.getContent.mockResolvedValue({...item, kind: 'statement'})
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await screen.findByRole('button', {name: 'Insert image'})
    fireEvent.paste(document.querySelector('.statement-editor .tiptap')!, {clipboardData: {files: [], items: [], getData: (format: string) => format === 'text/html' ? html : ''}})
    await waitFor(() => expect(document.querySelector('.hhc-toast--danger')).toHaveTextContent('Paste an image file or use Insert image.'))
    expect(document.querySelector('.statement-editor-image')).toBeNull()
  })

  it('starts a second image upload while the first is processing, then saves both references', async () => {
    URL.createObjectURL = vi.fn((file: File) => `blob:${file.name}`)
    URL.revokeObjectURL = vi.fn()
    cmsApi.getContent.mockResolvedValue({...item, kind: 'statement'})
    let finishFirst!: (value: unknown) => void
    cmsApi.createNewsCoverUpload.mockImplementationOnce(() => new Promise((resolve) => {finishFirst = resolve}))
      .mockResolvedValueOnce({asset: {id: 'second-photo'}, uploadTarget: {url: 'https://upload.example/second', method: 'PUT', headers: {}, expiresAt: '2026-09-20T00:00:00Z'}})
    cmsApi.completeNewsCoverUpload.mockResolvedValue(item)
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await screen.findByRole('button', {name: 'Insert image'})
    const fileInput = document.querySelector('.statement-editor-toolbar input[type="file"]') as HTMLInputElement
    await userEvent.upload(fileInput, new File(['first'], 'first.png', {type: 'image/png'}))
    await userEvent.upload(fileInput, new File(['second'], 'second.png', {type: 'image/png'}))
    await userEvent.click(screen.getByRole('button', {name: 'Save draft'}))
    await waitFor(() => expect(cmsApi.createNewsCoverUpload).toHaveBeenCalledTimes(2))
    expect(cmsApi.updateContent).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Title')).toBeDisabled()
    expect(screen.getByRole('button', {name: 'Publish'})).toBeDisabled()
    await screen.findByText('Uploaded 1 of 2 images. Saving content after upload.')
    finishFirst({asset: {id: 'first-photo'}, uploadTarget: {url: 'https://upload.example/first', method: 'PUT', headers: {}, expiresAt: '2026-09-20T00:00:00Z'}})
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledTimes(1))
    const input = cmsApi.updateContent.mock.calls[0]![3] as ContentWriteInput
    expect((input.translations.find((translation) => translation.locale === 'zh-Hant')!.bodyJson as StatementDocument).blocks.filter((block) => block.type === 'image').map((block) => block.assetId)).toEqual(['first-photo', 'second-photo'])
  })

  it('saves all six uploaded images without waiting for background processing and retains their previews', async () => {
    URL.createObjectURL = vi.fn((file: File) => `blob:${file.name}`)
    URL.revokeObjectURL = vi.fn()
    cmsApi.getContent.mockResolvedValue({...item, kind: 'statement'})
    cmsApi.getNewsCoverStatus.mockResolvedValue({uploadStatus: 'completed', scanStatus: 'pending', processingStatus: 'pending'})
    cmsApi.createNewsCoverUpload.mockImplementation((_id, input) => Promise.resolve({asset: {id: input.fileName}, uploadTarget: {url: 'https://upload.example/photo', method: 'PUT', headers: {}}}))
    cmsApi.completeNewsCoverUpload.mockResolvedValue(item)
    cmsApi.updateContent.mockImplementation((_module, _id, _version, input) => Promise.resolve({...item, ...input, version: 2}))
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await screen.findByRole('button', {name: 'Insert image'})
    const fileInput = document.querySelector('.statement-editor-toolbar input[type="file"]') as HTMLInputElement
    for (let i = 1; i <= 6; i++) await userEvent.upload(fileInput, new File(['image'], `photo-${i}.png`, {type: 'image/png'}))
    await userEvent.click(screen.getByRole('button', {name: 'Save draft'}))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledTimes(1))
    const input = cmsApi.updateContent.mock.calls[0]![3] as ContentWriteInput
    expect((input.translations.find((translation) => translation.locale === 'zh-Hant')!.bodyJson as StatementDocument).blocks.filter((block) => block.type === 'image').map((block) => block.assetId)).toEqual(Array.from({length: 6}, (_, i) => `photo-${i + 1}.png`))
    await waitFor(() => expect(document.querySelectorAll('.statement-editor-image img')).toHaveLength(6))
    expect(screen.getByRole('button', {name: 'Save draft'})).toBeDisabled()
    expect(cmsApi.getNewsCoverStatus).not.toHaveBeenCalled()
  })

  it('does not mark a saved statement dirty when its image preview loads', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:saved-statement-photo')
    URL.revokeObjectURL = vi.fn()
    const bodyJson: StatementDocument = {schemaVersion: 1, blocks: [
      {id: 'first', type: 'paragraph', content: [{text: 'First', type: 'text'}], alignment: 'start'},
      {id: 'photo', type: 'image', assetId: 'saved-photo', size: 'full', alignment: 'center', alt: {mode: 'text', text: ''}},
      {id: 'last', type: 'paragraph', content: [], alignment: 'start'},
    ]}
    cmsApi.getContent.mockResolvedValue({...item, kind: 'statement', translations: [{locale: 'zh-Hant', title: 'Statement', body: 'First', bodyJson}]})
    cmsApi.previewStatementInlineImage.mockResolvedValue(new Blob(['image'], {type: 'image/png'}))
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await waitFor(() => expect(document.querySelector('.statement-editor-image img')).not.toBeNull())
    expect(screen.getByRole('button', {name: 'Save draft'})).toBeDisabled()
    expect(screen.getByRole('button', {name: 'Publish'})).toBeEnabled()
    await userEvent.type(screen.getByLabelText('Title'), '!')
    expect(screen.getByRole('button', {name: 'Save draft'})).toBeEnabled()
    expect(screen.getByRole('button', {name: 'Publish'})).toBeDisabled()
  })

  it('reloads a saved image while processing and displays it when ready without blocking editing', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:processed-photo')
    URL.revokeObjectURL = vi.fn()
    const bodyJson: StatementDocument = {schemaVersion: 1, blocks: [{id: 'photo', type: 'image', assetId: 'saved-photo', size: 'full', alignment: 'center', alt: {mode: 'decorative'}}]}
    cmsApi.getContent.mockResolvedValue({...item, kind: 'statement', translations: [{locale: 'zh-Hant', title: 'Statement', body: '', bodyJson}]})
    cmsApi.getNewsCoverStatus.mockResolvedValue({uploadStatus: 'completed', scanStatus: 'clean', processingStatus: 'pending'})
    cmsApi.previewStatementInlineImage.mockResolvedValue(new Blob(['image'], {type: 'image/png'}))
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await waitFor(() => expect(cmsApi.getNewsCoverStatus).toHaveBeenCalled())
    expect(cmsApi.previewStatementInlineImage).not.toHaveBeenCalled()
    expect(screen.getByText('Checking image status')).toBeInTheDocument()
    expect(screen.getByLabelText('Title')).toBeEnabled()
    cmsApi.getNewsCoverStatus.mockResolvedValue({uploadStatus: 'completed', scanStatus: 'clean', processingStatus: 'ready'})
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(document.querySelector('.statement-editor-image img')).not.toBeNull())
    expect(screen.getByRole('button', {name: 'Save draft'})).toBeDisabled()
  })

  it('creates a statement without pending image IDs, then saves the uploaded image in place', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:new-statement-photo')
    URL.revokeObjectURL = vi.fn()
    cmsApi.createContent.mockResolvedValue({...item, kind: 'statement', translations: [{locale: 'zh-Hant', title: '哈利路亞家教會聲明', body: ''}]})
    cmsApi.createNewsCoverUpload.mockResolvedValue({asset: {id: 'new-photo'}, uploadTarget: {url: 'https://upload.example/photo', method: 'PUT', headers: {}, expiresAt: '2026-09-20T00:00:00Z'}})
    cmsApi.completeNewsCoverUpload.mockResolvedValue({...item, kind: 'statement'})
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/new?kind=statement']})
    render(<RouterProvider router={router} />)
    await screen.findByRole('button', {name: 'Insert image'})
    await userEvent.upload(document.querySelector('.statement-editor-toolbar input[type="file"]') as HTMLInputElement, new File(['image'], 'photo.png', {type: 'image/png'}))
    expect(document.querySelector('.statement-editor-image img')).not.toBeNull()
    expect(screen.queryByLabelText('Caption')).not.toBeInTheDocument()
    expect(cmsApi.createContent).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', {name: 'Save draft'}))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalled())
    const create = cmsApi.createContent.mock.calls[0][1] as ContentWriteInput
    const update = cmsApi.updateContent.mock.calls[0][3] as ContentWriteInput
    expect((create.translations.find((translation) => translation.locale === 'zh-Hant')!.bodyJson as StatementDocument).blocks.some((block) => block.type === 'image')).toBe(false)
    expect(create.translations.find((translation) => translation.locale === 'zh-Hant')!.body).toBe('')
    expect((update.translations.find((translation) => translation.locale === 'zh-Hant')!.bodyJson as StatementDocument).blocks.find((block) => block.type === 'image')).toMatchObject({assetId: 'new-photo'})
    expect(update.translations.find((translation) => translation.locale === 'zh-Hant')!.body).toBe('')
    expect((update.translations.find((translation) => translation.locale === 'zh-Hans')!.bodyJson as StatementDocument).blocks.find((block) => block.type === 'image')).toMatchObject({assetId: 'new-photo'})
    expect(update.translations.find((translation) => translation.locale === 'zh-Hans')!.body).toBe('')
  })

  it('keeps the selected image available for retry after upload failure', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:retry-photo')
    URL.revokeObjectURL = vi.fn()
    cmsApi.getContent.mockResolvedValue({...item, kind: 'statement'})
    cmsApi.createNewsCoverUpload.mockRejectedValueOnce(new Error('upload unavailable')).mockResolvedValueOnce({asset: {id: 'retry-photo'}, uploadTarget: {url: 'https://upload.example/photo', method: 'PUT', headers: {}, expiresAt: '2026-09-20T00:00:00Z'}})
    cmsApi.completeNewsCoverUpload.mockResolvedValue({...item, kind: 'statement'})
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await screen.findByRole('button', {name: 'Insert image'})
    await userEvent.upload(document.querySelector('.statement-editor-toolbar input[type="file"]') as HTMLInputElement, new File(['image'], 'photo.png', {type: 'image/png'}))
    await userEvent.click(screen.getByRole('button', {name: 'Save draft'}))
    await waitFor(() => expect(cmsApi.createNewsCoverUpload).toHaveBeenCalledTimes(1))
    expect(document.querySelector('.statement-editor-image img')).not.toBeNull()
    await userEvent.click(await screen.findByRole('button', {name: 'Retry'}))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalled())
    expect(cmsApi.createNewsCoverUpload).toHaveBeenCalledTimes(2)
  })

  it('applies a statement AI preview without changing image identity or layout', async () => {
    const source = {schemaVersion:1 as const,blocks:[{id:'copy',type:'paragraph' as const,alignment:'center' as const,content:[{type:'text' as const,text:'原文'}]},{id:'photo',type:'image' as const,assetId:'asset-1',size:'medium' as const,alignment:'end' as const,alt:{mode:'text' as const,text:'照片'}}]}
    const translated = {...source,blocks:[{...source.blocks[0],content:[{type:'text' as const,text:'Translation'}]},source.blocks[1]]}
    cmsApi.getContent.mockResolvedValue({...item,kind:'statement',translations:[{locale:'zh-Hant',title:'聲明',body:'原文',bodyJson:source}]})
    cmsApi.previewStatementInlineImage.mockResolvedValue(new Blob(['image'],{type:'image/png'}))
    cmsApi.previewContentTranslation.mockResolvedValue({sourceLocale:'zh-Hant',targetLocale:'en',sourceVersion:1,translation:{title:'Statement'},bodyJson:translated})
    const router=createMemoryRouter([{path:'/content/news/:contentId',element:<Providers><ContentEditorPage module="news" /></Providers>}],{initialEntries:['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await screen.findByDisplayValue('聲明')
    await userEvent.click(screen.getByRole('tab',{name:'English'}))
    await userEvent.click(screen.getByRole('button',{name:'Translate'}))
    await waitFor(()=>expect(document.querySelector('.statement-editor .tiptap')).toHaveTextContent('Translation'))
    await userEvent.click(screen.getByRole('button',{name:'Save draft'}))
    await waitFor(()=>expect(cmsApi.updateContent).toHaveBeenCalled())
    const saved=(cmsApi.updateContent.mock.calls.at(-1)![3] as {translations:Array<{locale:string;bodyJson?:typeof source}>}).translations.find((translation)=>translation.locale==='en')!.bodyJson!
    expect(saved.blocks[1]).toMatchObject({id:'photo',assetId:'asset-1',size:'medium',alignment:'end'})
  })

  it.each(['general', 'statement'] as const)('publishes %s with its title and both channels, retaining retry identity', async (kind) => {
    const content = {...item, kind}
    cmsApi.publishContent.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({...content,status:'publishing'})
    render(<Providers><MemoryRouter><StatementPublicationPanel item={content} dirty={false} onUpdated={vi.fn()} actionsContainer={document.body} /></MemoryRouter></Providers>)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Notification subject')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Notification body')).not.toBeInTheDocument()
    expect(cmsApi.publishContent).not.toHaveBeenCalled()
    for (let attempt = 0; attempt < 2; attempt++) {
      await userEvent.click(screen.getByRole('button', {name:'Publish'}))
      await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name:'Publish'}))
      await waitFor(() => expect(cmsApi.publishContent).toHaveBeenCalledTimes(attempt + 1))
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    }
    expect(cmsApi.publishContent).toHaveBeenCalledWith('news','news-1',1,expect.objectContaining({channels:['email','web_push'],subject:'Summer gathering',body:expect.any(String)}))
    expect(cmsApi.publishContent.mock.calls[0]).toEqual(cmsApi.publishContent.mock.calls[1])
  })

  it.each(['general', 'statement'] as const)('opens the published %s public page from the header', async (kind) => {
    cmsApi.getContent.mockResolvedValue({...item, kind, status:'published', isPublished:true})
    const router=createMemoryRouter([{path:'/content/news/:contentId',element:<Providers><ContentEditorPage module="news" /></Providers>}],{initialEntries:['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    const link = await screen.findByRole('link', {name:'Public page'})
    expect(link).toHaveAttribute('href',`https://www.alive.org.tw/zh-Hant/${kind === 'statement' ? 'statements' : 'news'}/summer-gathering`)
    expect(link).toHaveAttribute('target','_blank')
    expect(link).toHaveClass('hhc-button--ghost')
    expect(screen.getByRole('button', { name: 'Unpublish' }).compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('hides the public page link for unpublished content', async () => {
    const router=createMemoryRouter([{path:'/content/news/:contentId',element:<Providers><ContentEditorPage module="news" /></Providers>}],{initialEntries:['/content/news/news-1']})
    render(<RouterProvider router={router} />)
    await screen.findByDisplayValue('Summer gathering')
    expect(screen.queryByRole('link', {name:'Public page'})).not.toBeInTheDocument()
  })

  it('publishes a statement through one confirmation with both channels', async () => {
    const statement = {...item, kind:'statement' as const}
    cmsApi.publishContent.mockResolvedValue({...statement,status:'publishing'})
    render(<Providers><MemoryRouter><StatementPublicationPanel item={statement} dirty={false} onUpdated={vi.fn()} actionsContainer={document.body} /></MemoryRouter></Providers>)
    expect(cmsApi.publishContent).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button',{name:'Publish'}))
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button',{name:'Publish'}))
    await waitFor(() => expect(cmsApi.publishContent).toHaveBeenCalledWith('news','news-1',1,expect.objectContaining({channels:['email','web_push'],subject:'Summer gathering'})))
  })

  it('renders a typed list with create and manage routes', async () => {
    render(<Providers><MemoryRouter initialEntries={['/content/news']}><ContentModulePage module="news" /></MemoryRouter></Providers>)

    expect(await screen.findByRole('button', { name: 'Create' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /summer gathering/i })).toHaveAttribute('href', '/content/news/news-1')
    const cells = screen.getByRole('row', { name: /summer gathering/i }).querySelectorAll('td')
    expect(cells[2]).toHaveTextContent('Draft')
    expect(cells[3]).toHaveTextContent('2026-07-13')
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveTextContent('')
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('table-icon-action', 'table-icon-action--danger')
    expect(screen.queryByLabelText('Slug')).not.toBeInTheDocument()
  })

  it('loads an existing item and saves its draft', async () => {
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByDisplayValue('Summer gathering')).toBeInTheDocument()
    expect(cmsApi.getContent).toHaveBeenCalledWith('news', 'news-1', expect.any(AbortSignal))
    expect(screen.getByRole('heading', { name: 'Basic settings' })).toBeInTheDocument()
    const contentHeader = screen.getByRole('heading', { name: 'Content' }).parentElement!
    expect(contentHeader).toHaveClass('content-editor-section-header')
    expect(within(contentHeader).getByRole('button', { name: 'Translate all' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'News images' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Image left' })).toBeChecked()
    const editorHeader = screen.getByRole('heading', { name: 'Summer gathering' }).closest('header')
    expect(editorHeader).not.toBeNull()
    expect(within(editorHeader!).getByRole('button', { name: 'Save draft' })).toBeInTheDocument()
    expect(document.querySelector('.content-field input[type="date"]')).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Display date' })).toHaveClass('hhc-date-picker__group')
    expect(screen.queryByLabelText('Slug')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Summary')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Feature on home')).not.toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Body'))
    await userEvent.type(screen.getByLabelText('Body'), 'Updated body')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({ featured: false }),
    ))
  })

  it.each([
    ['ordinary news', {...item, status: 'publishing' as const, operationProgress: {status: 'running' as const, stage: 'image_processing', percent: 60, completed: 3, total: 5, updatedAt: '2026-09-21T00:00:00Z', retryAfterMs: 2_500}}, 'Image processing 3/5', '60'],
    ['Statement', {...item, kind: 'statement' as const, status: 'publishing' as const, operationProgress: {status: 'running' as const, stage: 'security_check', percent: 66, completed: 4, total: 6, updatedAt: '2026-09-21T00:00:00Z', retryAfterMs: 2_500}}, 'Security check 4/6', '66'],
  ])('shows determinate publication progress for %s', async (_name, publishing, label, percent) => {
    cmsApi.getContent.mockResolvedValueOnce(publishing).mockImplementation(() => new Promise(() => undefined))
    const router = createMemoryRouter([{path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers>}], {initialEntries: ['/content/news/news-1']})
    render(<RouterProvider router={router} />)

    const progress = await screen.findByRole('progressbar', {name: label})
    expect(progress).toHaveAttribute('aria-valuenow', percent)
  })

  it('preserves local edits when background summary processing finishes', async () => {
    const pending = { ...item, translations: item.translations.map((value) => ({ ...value, summaryStatus: 'pending' })) }
    let finish: (value: typeof item) => void = () => {}
    cmsApi.getContent.mockResolvedValueOnce(pending).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    const router = createMemoryRouter([{ path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers> }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)
    await screen.findByLabelText('Author')
    expect(screen.queryByText('Preparing content in the background. Save to start or retry.')).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Author'), 'Unsaved author')
    finish(item)
    await waitFor(() => expect(screen.queryByText('Preparing content in the background. Save to start or retry.')).not.toBeInTheDocument())
    expect(screen.getByLabelText('Author')).toHaveValue('Unsaved author')
  })

  it('retries failed background processing through ordinary draft save', async () => {
    cmsApi.getContent.mockResolvedValue({ ...item, translations: item.translations.map((value) => ({ ...value, summaryStatus: 'failed' })) })
    const router = createMemoryRouter([{ path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers> }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalled())
    expect(screen.queryByLabelText('Summary')).not.toBeInTheDocument()
  })

  it('explains the background-processing publication guard without exposing provider errors', async () => {
    cmsApi.publishContent.mockRejectedValue(new CmsApiError(409, 'summary_processing', 'private provider detail'))
    const router = createMemoryRouter([{ path: '/content/news/:contentId', element: <Providers><ContentEditorPage module="news" /></Providers> }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Publish' }))
    expect(await screen.findByText('Preparing content in the background. Save to start or retry.')).toBeInTheDocument()
    expect(screen.queryByText('private provider detail')).not.toBeInTheDocument()
  })

  it('edits the author without exposing or submitting AI-owned summaries', async () => {
    cmsApi.getContent.mockResolvedValue({ ...item, authorName: '王牧師' })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByLabelText('Author')).toHaveValue('王牧師')
    expect(screen.getByLabelText('Author')).toHaveAttribute('maxlength', '200')
    expect(screen.queryByLabelText('Summary')).not.toBeInTheDocument()
    expect(screen.queryByText('Summary')).not.toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('Author'))
    await userEvent.type(screen.getByLabelText('Author'), '編輯團隊')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({
        authorName: '編輯團隊',
        translations: expect.arrayContaining([expect.not.objectContaining({ summary: expect.anything() })]),
      }),
    ))
  })

  it('retains Japanese and Korean translations when saving an unrelated change', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      translations: [
        ...item.translations,
        { locale: 'ja', title: '夏の集い', summary: '案内', body: '本文そのまま', imageAlt: '表紙' },
        { locale: 'ko', title: '여름 모임', summary: '안내', body: '본문 그대로', imageAlt: '표지' },
      ],
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('tab', { name: '日本語' }))
    expect(screen.getByLabelText('Title')).toHaveValue('夏の集い')
    await userEvent.click(screen.getByRole('radio', { name: 'Image right' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({
        translations: expect.arrayContaining([
          { locale: 'ja', title: '夏の集い', body: '本文そのまま', dateLabel: '', imageAlt: '表紙' },
          { locale: 'ko', title: '여름 모임', body: '본문 그대로', dateLabel: '', imageAlt: '표지' },
        ]),
      }),
    ))
  })

  it('fills blank Simplified Chinese fields from Traditional Chinese on save without an AI request', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      translations: [
        { locale: 'zh-Hant', title: '哈利路亞家教會', summary: '', body: '建立家庭祭壇。\nhttps://www.alive.org.tw', imageAlt: '聚會照片' },
        { locale: 'zh-Hans', title: '人工简体标题', summary: '', body: '', imageAlt: '' },
      ],
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await screen.findByDisplayValue('哈利路亞家教會')
    await userEvent.click(screen.getByRole('radio', { name: 'Image right' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({
        translations: expect.arrayContaining([expect.objectContaining({
          locale: 'zh-Hans',
          title: '人工简体标题',
          body: '建立家庭祭坛。\nhttps://www.alive.org.tw',
          imageAlt: '聚会照片',
        })]),
      }),
    ))
    expect(cmsApi.previewContentTranslation).not.toHaveBeenCalled()
  })

  it('derives deleteLocales after a persisted AI locale is fully cleared without removal controls', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      translations: [...item.translations, { locale: 'ja', title: '夏の集い', body: '本文', imageAlt: '表紙' }],
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('tab', { name: '日本語' }))
    expect(screen.queryByRole('button', { name: /Remove .* translation|Restore .* translation/ })).not.toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Title'))
    await userEvent.clear(screen.getByLabelText('Body'))
    await userEvent.clear(screen.getByLabelText('Image description'))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({ deleteLocales: ['ja'] }),
    ))
  })

  it('keeps a partial persisted locale instead of deriving deletion', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      translations: [...item.translations, { locale: 'ja', title: '夏の集い', body: '本文', imageAlt: '表紙' }],
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('tab', { name: '日本語' }))
    await userEvent.clear(screen.getByLabelText('Title'))
    await userEvent.clear(screen.getByLabelText('Body'))
    await userEvent.clear(screen.getByLabelText('Image description'))
    await userEvent.type(screen.getByLabelText('Title'), '手動タイトル')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalled())
    const saved = cmsApi.updateContent.mock.calls.at(-1)![3] as ContentWriteInput
    expect(saved.deleteLocales).toBeUndefined()
  })

  it('reports completion against all five content locales', async () => {
    render(<Providers><MemoryRouter initialEntries={['/content/news']}><ContentModulePage module="news" /></MemoryRouter></Providers>)

    expect(await screen.findByText('1/5')).toBeInTheDocument()
  })

  it('generates English, Japanese, and Korean previews without Simplified Chinese AI', async () => {
    cmsApi.previewContentTranslation.mockImplementation(async (_module, _id, version, locale) => {
      return {
        sourceLocale: 'zh-Hant',
        targetLocale: locale,
        sourceVersion: version,
        retryAfterSeconds: 600,
        translation: locale === 'ja'
          ? { title: 'AI 日本語', body: '本文', imageAlt: '画像', summary: 'must not be applied', dateLabel: 'must not be applied' }
          : { title: 'AI 한국어', body: '본문', imageAlt: '이미지' },
      }
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    await waitFor(() => expect(cmsApi.previewContentTranslation).toHaveBeenCalledTimes(3))
    expect(screen.getByRole('button', { name: 'Try again in 600 seconds' })).toBeDisabled()
    expect(cmsApi.previewContentTranslation.mock.calls.map((call) => call[3])).toEqual(['en', 'ja', 'ko'])
    expect(cmsApi.previewContentTranslation.mock.calls.every((call) => call[4] === false)).toBe(true)
    expect(cmsApi.updateContent).not.toHaveBeenCalled()
    expect(cmsApi.publishContent).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('tab', { name: '简体中文' }))
    expect(screen.getByLabelText('Title')).toHaveValue('Summer gathering')
    expect(screen.getByLabelText('Body')).toHaveValue('Body')

    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getByLabelText('Title')).toHaveValue('AI 日本語')
    expect(screen.getByLabelText('Body')).toHaveValue('本文')
    expect(screen.getByLabelText('Image description')).toHaveValue('画像')
    expect(screen.getByText('AI-generated preview · Not saved')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalled())
    const saved = cmsApi.updateContent.mock.calls.at(-1)?.[3] as ContentWriteInput
    expect(saved.translations.find((translation) => translation.locale === 'ja')).toMatchObject({
      title: 'AI 日本語', body: '本文', imageAlt: '画像', dateLabel: '',
    })
  })

  it('translates only the selected locale beside the translate-all action', async () => {
    document.cookie = 'hhc_admin_locale=zh-Hant; Path=/'
    const localizedItem = {
      ...item,
      translations: [
        ...item.translations,
        { locale: 'en' as const, title: 'Summer gathering', body: 'Body', imageAlt: 'Cover' },
        { locale: 'ja' as const, title: '夏の集い', body: '本文', imageAlt: '表紙' },
        { locale: 'ko' as const, title: '여름 모임', body: '본문', imageAlt: '표지' },
      ],
    }
    cmsApi.getContent.mockResolvedValue(localizedItem)
    cmsApi.previewContentTranslation.mockResolvedValue({
      sourceLocale: 'zh-Hant', targetLocale: 'ja', sourceVersion: 1, retryAfterSeconds: 600,
      translation: { title: '第432回福音食事会 - 璨恩のルーツ探し', body: '本文', imageAlt: '画像' },
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByRole('button', { name: '翻譯全部' })).toHaveClass('hhc-button--primary')
    expect(screen.queryByRole('button', { name: '翻譯繁體中文' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    await userEvent.click(screen.getByRole('button', { name: '翻譯' }))

    expect(cmsApi.previewContentTranslation).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog', { name: '取代現有翻譯？' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '取代並產生' }))
    await waitFor(() => expect(cmsApi.previewContentTranslation).toHaveBeenCalledTimes(1))
    expect(cmsApi.previewContentTranslation).toHaveBeenCalledWith('news', 'news-1', 1, 'ja', true)
    expect(cmsApi.updateContent).not.toHaveBeenCalled()
    expect(cmsApi.publishContent).not.toHaveBeenCalled()
    expect(screen.getByLabelText('標題')).toHaveValue('第432回福音食事会 - 璨恩のルーツ探し')
    await userEvent.click(screen.getByRole('tab', { name: '한국어' }))
    expect(screen.getByRole('button', { name: '翻譯' })).toBeInTheDocument()
  })

  it('confirms once before replacing all AI target locales', async () => {
    cmsApi.getContent.mockResolvedValue({ ...item, translations: [...item.translations, { locale: 'zh-Hans', title: '手工简体', body: '手工内容' }, { locale: 'en', title: 'Manual English', body: 'Manual body' }] })
    cmsApi.previewContentTranslation.mockResolvedValue({ sourceLocale: 'zh-Hant', targetLocale: 'en', sourceVersion: 1, translation: { title: 'Replacement', body: 'Replacement body', imageAlt: '' } })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    expect(cmsApi.previewContentTranslation).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog', { name: 'Replace existing translations?' })).toHaveTextContent('简体中文')
    expect(screen.getByRole('alertdialog', { name: 'Replace existing translations?' })).toHaveTextContent('English')
    await userEvent.click(screen.getByRole('button', { name: 'Replace and generate' }))

    await waitFor(() => expect(cmsApi.previewContentTranslation).toHaveBeenCalledTimes(3))
    expect(cmsApi.previewContentTranslation.mock.calls.map((call) => [call[3], call[4]])).toEqual([['en', true], ['ja', true], ['ko', true]])
    expect(cmsApi.updateContent).not.toHaveBeenCalled()
  })

  it('requires reload after a stale-source response', async () => {
    cmsApi.previewContentTranslation.mockImplementation(async (_module, _id, version, locale) => {
      if (locale === 'en') throw new CmsApiError(412, 'version_mismatch', 'sensitive provider body')
      return { sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, body: '', imageAlt: '' } }
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    expect(await screen.findByText('The saved Traditional Chinese source changed. Reload before generating again.')).toBeInTheDocument()
    expect(screen.queryByText('sensitive provider body')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Translate all' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Reload content' }))
    expect(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(cmsApi.getContent).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(cmsApi.getContent).toHaveBeenCalledTimes(2))
  })

  it('retries a failed batch target with its original non-replacement mode after manual typing', async () => {
    let japaneseAttempts = 0
    cmsApi.previewContentTranslation.mockImplementation(async (_module, _id, version, locale) => {
      if (locale === 'ja' && japaneseAttempts++ === 0) throw new CmsApiError(502, 'translation_provider_error', '')
      return { sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, body: '', imageAlt: '' } }
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    await userEvent.type(screen.getByLabelText('Title'), 'Manual draft')
    await userEvent.click(screen.getByRole('button', { name: 'Retry 日本語 preview' }))

    await waitFor(() => expect(cmsApi.previewContentTranslation).toHaveBeenLastCalledWith('news', 'news-1', 1, 'ja', false))
  })

  it('keeps successful siblings and does not offer retry for content-filtered copy', async () => {
    cmsApi.previewContentTranslation.mockImplementation(async (_module, _id, version, locale) => {
      if (locale === 'ja') throw new CmsApiError(422, 'translation_content_filtered', 'sensitive provider body')
      return { sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, body: '', imageAlt: '' } }
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    await waitFor(() => expect(cmsApi.previewContentTranslation).toHaveBeenCalledTimes(3))
    await userEvent.click(screen.getByRole('tab', { name: 'English' }))
    expect(screen.getByLabelText('Title')).toHaveValue('AI en')
    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getByText('The AI safety filter rejected this content. Translate it manually or contact an administrator.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry 日本語 preview' })).not.toBeInTheDocument()
    expect(screen.queryByText('sensitive provider body')).not.toBeInTheDocument()
  })

  it('uses Retry-After to disable the section AI action with a localized countdown', async () => {
    const limited = Object.assign(new CmsApiError(429, 'translation_rate_limited', ''), { retryAfterSeconds: 73 })
    cmsApi.previewContentTranslation.mockRejectedValue(limited)
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    const countdown = await screen.findByRole('button', { name: 'Try again in 73 seconds' })
    expect(countdown).toBeDisabled()
  })

  it('guards the publish handler if the draft becomes dirty after confirmation opens', async () => {
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    fireEvent.change(document.querySelector('input[aria-label="Title"]')!, { target: { value: 'Dirty after opening' } })
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Publish' }))

    expect(cmsApi.publishContent).not.toHaveBeenCalled()
  })

  it('disables unpublish while a published item has unsaved edits', async () => {
    cmsApi.getContent.mockResolvedValue({ ...item, status: 'published', isPublished: true })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.type(await screen.findByLabelText('Title'), ' dirty')
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeDisabled()
  })

  it('saves the selected news detail layout', async () => {
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('radio', { name: 'Image right' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({ detailLayout: 'right' }),
    ))
  })

  it.each(['general', 'statement'] as const)('chooses and locks %s before creating a draft', async (kind) => {
    cmsApi.createContent.mockResolvedValue({ ...item, id: 'news-2' })
    const router = createMemoryRouter([{path:'/content/news',element:<Providers><ContentModulePage module="news" /></Providers>}, {
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', {name:'Create'}))
    expect(router.state.location.pathname).toBe('/content/news')
    expect(document.querySelector('table')).not.toBeNull()
    expect(document.querySelector('#content-editor-form')).toBeNull()
    const kindDialog = await screen.findByRole('dialog', {name:'Content type'})
    if (kind === 'statement') {
      await userEvent.click(within(kindDialog).getByRole('button', {name:/Latest news/}))
      await userEvent.click(await screen.findByRole('option', {name:'Church statement'}))
    }
    await userEvent.click(within(kindDialog).getByRole('button', {name:'Create'}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByLabelText('Content type')).not.toBeInTheDocument()
    expect(screen.getByText('Save the Traditional Chinese content before generating AI translations.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Translate all' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Title')).toHaveValue(kind === 'statement' ? '哈利路亞家教會聲明' : '')
    await userEvent.clear(screen.getByLabelText('Title'))
    await userEvent.type(screen.getByLabelText('Title'), 'New story')
    if (kind === 'general') await userEvent.type(screen.getByLabelText('Body'), 'Story body')
    else expect(document.querySelector('.statement-editor .tiptap')).not.toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.createContent).toHaveBeenCalledWith(
      'news',
      expect.objectContaining({ featured: false, kind }),
      expect.any(String),
    ))
  })

  it('offers separate optional detail and listing images', async () => {
    cmsApi.createNewsCoverUpload.mockResolvedValue({
      asset: { id: 'home-cover-1' },
      uploadTarget: { url: 'https://upload.example/home', method: 'PUT', headers: {}, expiresAt: '2026-08-03T00:00:00Z' },
    })
    cmsApi.completeNewsCoverUpload.mockResolvedValue({ ...item, version: 2, homeCoverAssetId: 'home-cover-1' })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByRole('heading', { name: 'News images' })).toBeInTheDocument()
    expect(screen.getByText('Shown on the news detail page. Optional.')).toBeInTheDocument()
    expect(screen.getByText('Used on the home page and news list. Falls back to the detail image.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upload Home and list image' })).toHaveClass('hhc-button--primary')

    const file = new File(['image'], 'home.jpg', { type: 'image/jpeg' })
    await userEvent.upload(screen.getByLabelText('Home and list image'), file)

    await waitFor(() => expect(cmsApi.createNewsCoverUpload).toHaveBeenCalledWith(
      'news-1',
      expect.objectContaining({ usage: 'home', fileName: 'home.jpg' }),
      expect.any(String),
    ))
  })

  it('updates the cover baseline/version without discarding dirty fields or translation previews', async () => {
    cmsApi.previewContentTranslation.mockImplementation(async (_module, _id, version, locale) => ({ sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, body: `Body ${locale}`, imageAlt: '' } }))
    cmsApi.createNewsCoverUpload.mockResolvedValue({ asset: { id: 'cover-2' }, uploadTarget: { url: 'https://upload.example/cover', method: 'PUT', headers: {}, expiresAt: '2026-08-03T00:00:00Z' } })
    cmsApi.completeNewsCoverUpload.mockResolvedValue({ ...item, version: 2, coverAssetId: 'cover-2' })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    await userEvent.type(screen.getByLabelText('Body'), ' locally edited')
    await userEvent.upload(screen.getByLabelText('Detail image'), new File(['image'], 'detail.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(cmsApi.completeNewsCoverUpload).toHaveBeenCalled())

    expect(screen.getByLabelText('Body')).toHaveValue('Body locally edited')
    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getByLabelText('Title')).toHaveValue('AI ja')
    expect(screen.getByText('AI-generated preview · Not saved')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith('news', 'news-1', 2, expect.any(Object)))
  })

  it('disables revision restore while the content draft is dirty', async () => {
    cmsApi.listContentRevisions.mockResolvedValue([{ version: 1, snapshot: item, createdAt: item.updatedAt, createdBy: item.updatedBy }])
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.type(await screen.findByLabelText('Body'), ' dirty')
    await userEvent.click(screen.getByRole('button', { name: 'Revisions' }))
    const restore = await screen.findByRole('button', { name: 'Restore' })
    expect(restore).toBeDisabled()
    fireEvent.click(restore)
    expect(cmsApi.restoreContentRevision).not.toHaveBeenCalled()
  })

  it('keeps edits after a save failure and retries through Save draft', async () => {
    cmsApi.updateContent.mockRejectedValue(new Error('save failed'))
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.type(await screen.findByLabelText('Body'), ' dirty')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(document.querySelector('.hhc-toast--danger')).not.toBeNull())
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Body')).toHaveValue('Body dirty')
    cmsApi.updateContent.mockResolvedValueOnce({...item, version: 2})
    await userEvent.click(screen.getByRole('button', {name: 'Save draft'}))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledTimes(2))
    expect(cmsApi.getContent).toHaveBeenCalledTimes(1)
  })

  it('stops on a failed cover scan and allows an authorized retry', async () => {
    cmsApi.getContent.mockResolvedValue({ ...item, coverAssetId: 'cover-1' })
    cmsApi.getNewsCoverStatus.mockResolvedValue({ id: 'cover-1', uploadStatus: 'completed', scanStatus: 'failed', processingStatus: 'pending', retryable: true })
    cmsApi.retryNewsCoverScan.mockResolvedValue({ id: 'cover-1', uploadStatus: 'completed', scanStatus: 'pending', processingStatus: 'pending', retryable: false })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(cmsApi.retryNewsCoverScan).toHaveBeenCalledWith('news-1', 'cover-1')
    await waitFor(() => expect(cmsApi.getNewsCoverStatus).toHaveBeenCalledTimes(2))
  })

  it('confirms once before the Back action discards unsaved changes', async () => {
    const router = createMemoryRouter([
      {
        path: '/content/news/:contentId',
        element: <Providers><ContentEditorPage module="news" /></Providers>,
      },
      { path: '/content/news', element: <h1>News directory</h1> },
    ], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.type(await screen.findByLabelText('Body'), ' updated')
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'News directory' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Discard changes' }))
    expect(await screen.findByRole('heading', { name: 'News directory' })).toBeInTheDocument()
  })

  it('edits one canonical history date and only localizes title and event', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      id: 'history-1',
      module: 'history',
      eventDate: '2014-03',
      translations: [{ locale: 'zh-Hant', title: '按立國峰夫婦', body: '事件內容', dateLabel: '2014年3月1日' }],
    })
    const router = createMemoryRouter([{
      path: '/content/history/:contentId',
      element: <Providers><ContentEditorPage module="history" /></Providers>,
    }], { initialEntries: ['/content/history/history-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByLabelText('Date')).toHaveValue('2014-03')
    expect(screen.getByLabelText('Date')).toHaveAttribute('placeholder', 'YYYY / YYYY-MM / YYYY-MM-DD')
    expect(screen.queryByLabelText('Date label')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Event')).toHaveValue('事件內容')
  })

  it('accepts a YouTube URL or video ID field', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      id: 'video-1',
      module: 'videos',
      youtubeVideoId: 'tjWbtS6407c',
      translations: [{ locale: 'zh-Hant', title: '江心對話' }],
    })
    const router = createMemoryRouter([{
      path: '/content/videos/:contentId',
      element: <Providers><ContentEditorPage module="videos" /></Providers>,
    }], { initialEntries: ['/content/videos/video-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByLabelText('YouTube link or video ID')).toHaveValue('tjWbtS6407c')
    expect(screen.getByTitle('Video preview')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/tjWbtS6407c')

    await userEvent.clear(screen.getByLabelText('YouTube link or video ID'))
    await userEvent.type(screen.getByLabelText('YouTube link or video ID'), 'https://youtu.be/BlBhGrxS9sI')
    expect(screen.getByTitle('Video preview')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/BlBhGrxS9sI')
  })

})

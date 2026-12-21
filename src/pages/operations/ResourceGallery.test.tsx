import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { useAuth } from '../../auth/auth-context'
import { ResourceGallery } from './ResourceGallery'

vi.mock('../../auth/auth-context', () => ({useAuth: vi.fn()}))
vi.mock('../../preferences/locale-context', () => ({useLocale: () => ({locale:'en',messages:{delete:'Delete',loading:'Loading'}})}))

it('opens a scanned photo with the keyboard and returns focus to its thumbnail', async () => {
  const user = userEvent.setup()
  const api = {
    getGallery: async () => ({version:1,coverPhotoId:'a',photos:[{id:'a',url:'/example'}]}),
    getGalleryImage: async () => new Blob(['fixture'],{type:'image/png'}),
  }
  vi.mocked(useAuth).mockReturnValue({operationsApi:api} as never)
  vi.stubGlobal('IntersectionObserver', undefined)
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() {return 'blob:fixture'}
    static revokeObjectURL() {}
  })
  try {
    // Flush both the gallery read and the image effect before interacting.
    await act(async () => {
      render(<ResourceGallery resourceId="fixture" onState={() => {}}/>)
    })
    const thumb = screen.getByRole('button',{name:'Preview photo 1'})
    thumb.focus()
    await user.keyboard('{Enter}')
    const dialog = await screen.findByRole('dialog',{name:'Preview photo 1'})
    expect(within(dialog).getByRole('img',{name:'Preview photo 1'})).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(thumb).toHaveFocus())
  } finally {vi.unstubAllGlobals()}
})

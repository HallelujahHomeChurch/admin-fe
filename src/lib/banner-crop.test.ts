import { afterEach, describe, expect, it, vi } from 'vitest'

import { createCroppedBannerBlob, maxBannerSourceBytes, validateBannerSource } from './banner-crop'

describe('banner crop', () => {
  afterEach(() => vi.restoreAllMocks())

  it('accepts only non-empty JPG, PNG, or WebP sources up to 10 MiB', () => {
    expect(validateBannerSource(new File(['image'], 'banner.png', { type: 'image/png' }))).toBe(true)
    expect(validateBannerSource(new File([], 'empty.jpg', { type: 'image/jpeg' }))).toBe(false)
    expect(validateBannerSource(new File([new Uint8Array(maxBannerSourceBytes + 1)], 'large.webp', { type: 'image/webp' }))).toBe(false)
    expect(validateBannerSource(new File(['image'], 'banner.gif', { type: 'image/gif' }))).toBe(false)
  })

  it('draws the selected crop into one exact 1900x700 JPEG', async () => {
    const drawImage = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: vi.fn(), drawImage, fillStyle: '' } as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => callback(new Blob(['jpeg'], { type: type ?? undefined })))
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) { queueMicrotask(() => this.onload?.()) }
    })

    const blob = await createCroppedBannerBlob('blob:banner', { x: 12, y: 34, width: 950, height: 350 })
    const canvas = document.querySelector('canvas')

    expect(blob.type).toBe('image/jpeg')
    expect(canvas).toBeNull()
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 12, 34, 950, 350, 0, 0, 1900, 700)
    expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.9)
  })
})

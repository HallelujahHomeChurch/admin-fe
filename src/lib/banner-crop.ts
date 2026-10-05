import type { Area } from 'react-easy-crop'

export const maxBannerSourceBytes = 10 * 1024 * 1024
const bannerSourceTypes = ['image/jpeg', 'image/png', 'image/webp'] as const

export function validateBannerSource(file: File) {
  return file.size > 0 && file.size <= maxBannerSourceBytes && (bannerSourceTypes as readonly string[]).includes(file.type)
}

export async function createCroppedBannerBlob(imageSource: string, crop: Area) {
  return createCroppedImageBlob(imageSource,crop,1900,700,0.9)
}

export async function createCroppedImageBlob(imageSource:string,crop:Area,width:number,height:number,quality:number) {
  const image = await loadImage(imageSource)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Image editor is not available in this browser.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error('Could not prepare the Banner image.')),
    'image/jpeg',
    quality,
  ))
}

function loadImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Could not read the selected image.'))
    image.src = source
  })
}

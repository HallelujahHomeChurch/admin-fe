import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import type { OperationsApi } from './operations-api'

type Gallery = Awaited<ReturnType<OperationsApi['getGallery']>>
type Managers = Awaited<ReturnType<OperationsApi['getResourceManagers']>>
const staff: Managers['items'] = [
  {accountId:'10000000-0000-4000-8000-000000000001', displayName:'示範同工 A', email:'manager-a@example.test'},
  {accountId:'10000000-0000-4000-8000-000000000002', displayName:'示範同工 B', email:'manager-b@example.test'},
]

export class MockResourceMedia {
  private readonly galleries = new Map<string,Gallery>()
  private readonly managers = new Map<string,Managers>()
  private readonly images = new Map<string,Blob>()
  private readonly uploads = new Map<string,string>()

  async getResourceManagers(resourceId: string, _signal?: AbortSignal): Promise<Managers> {
    return structuredClone(this.managers.get(resourceId) ?? {version:1, items:[]})
  }
  async findResourceManagers(_resourceId: string, q: string, _signal?: AbortSignal) {
    return {items:staff.filter(m => (m.displayName + m.email).toLowerCase().includes(q.toLowerCase()))}
  }
  async setResourceManagers(resourceId: string, version: number, ids: string[]) {
    if ((await this.getResourceManagers(resourceId)).version !== version) throw new OperationsApiError(412)
    const items = staff.filter(m => ids.includes(m.accountId))
    if (!ids.length || items.length !== ids.length) throw new OperationsApiError(400)
    this.managers.set(resourceId,{version:version+1,items})
    return this.getResourceManagers(resourceId)
  }
  async getGallery(resourceId: string, _signal?: AbortSignal): Promise<Gallery> {
    return structuredClone(this.galleries.get(resourceId) ?? {version:1, coverPhotoId:null, photos:[]})
  }
  async uploadGalleryImage(resourceId: string, file: File, key: string) {
    const current = await this.getGallery(resourceId)
    if (this.uploads.has(resourceId + key)) return current
    const id = crypto.randomUUID().replaceAll('-','')
    this.images.set(resourceId + id,file)
    this.uploads.set(resourceId + key,id)
    current.photos.push({id,url:'/api/admin/operations/resources/'+resourceId+'/photos/'+id})
    this.galleries.set(resourceId,{...current,version:current.version+1,coverPhotoId:current.coverPhotoId ?? id})
    return this.getGallery(resourceId)
  }
  async setGallery(resourceId: string, version: number, ids: string[], coverPhotoId: string | null) {
    const current = await this.getGallery(resourceId)
    if (current.version !== version) throw new OperationsApiError(412)
    const photos = ids.map(id => {
      const photo = current.photos.find(p => p.id === id)
      if (!photo) throw new OperationsApiError(400)
      return photo
    })
    this.galleries.set(resourceId,{version:version+1,photos,coverPhotoId})
    for (const photo of current.photos) if (!ids.includes(photo.id)) this.images.delete(resourceId + photo.id)
    return this.getGallery(resourceId)
  }
  async getGalleryImage(resourceId: string, photoId: string, _signal?: AbortSignal) {
    const image = this.images.get(resourceId + photoId)
    if (!image) throw new OperationsApiError(404)
    return image
  }
}

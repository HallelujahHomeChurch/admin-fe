import { describe, expect, it, vi } from 'vitest'
import { hashRecording, uploadRecording } from './recording-upload'

describe('recording upload', () => {
  it('aborts and settles sibling parts when one part is rejected', async () => {
    const api={createRecordingUpload:vi.fn().mockResolvedValue({id:'session'}),listRecordingUploadedParts:vi.fn().mockResolvedValue([]),signRecordingPart:vi.fn().mockResolvedValue({url:'https://r2.example/upload',headers:{}}),completeRecordingUpload:vi.fn()}
    let calls=0, aborted=0
    const fetcher=vi.fn((_url: string | URL | Request, init?: RequestInit):Promise<Response>=>{
      if (++calls===1) return Promise.resolve(new Response(null,{status:400}))
      return new Promise((_resolve,reject)=>init?.signal?.addEventListener('abort',()=>{aborted++;reject(new DOMException('Aborted','AbortError'))},{once:true}))
    })
    await expect(uploadRecording(api as never,'r1',new File([new Uint8Array((32<<20)+1)],'video.mp4'),vi.fn(),new AbortController().signal,fetcher)).rejects.toThrow('Upload rejected (400)')
    expect(aborted).toBe(2)
    expect(api.completeRecordingUpload).not.toHaveBeenCalled()
  })
  it('hashes a Blob incrementally with the full SHA-256 digest', async () => {
    expect(await hashRecording(new Blob(['abc']))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('signs each part and uploads bytes without website API proxying', async () => {
    const api = {
      createRecordingUpload: vi.fn().mockResolvedValue({id: 'session', assetVersionId: 'file', recordingId: 'recording', status: 'created'}),
      listRecordingUploadedParts: vi.fn().mockResolvedValue([]),
      signRecordingPart: vi.fn().mockResolvedValue({url: 'https://r2.example/upload', method: 'PUT', headers: {'content-type': ['video/mp4']}}),
      completeRecordingUpload: vi.fn().mockResolvedValue({id: 'session', status: 'validating'}),
    }
    const fetcher = vi.fn().mockResolvedValue(new Response(null, {status: 200}))
    const progress = vi.fn()
    const file = new File(['abc'], 'recording.mp4', {type: 'video/mp4'})
    await uploadRecording(api as never, 'recording', file, progress, new AbortController().signal, fetcher)
    expect(api.createRecordingUpload).toHaveBeenCalledWith('recording', 'recording.mp4', 3, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', expect.any(String))
    expect(fetcher).toHaveBeenCalledWith('https://r2.example/upload', expect.objectContaining({method: 'PUT', credentials: 'omit', body: expect.any(Blob)}))
    expect(api.completeRecordingUpload).toHaveBeenCalledWith('recording', 'session')
  })

  it('skips complete parts when resuming an interrupted multipart upload', async () => {
    const api = {
      createRecordingUpload: vi.fn().mockResolvedValue({id: 'session'}),
      listRecordingUploadedParts: vi.fn().mockResolvedValue([1]),
      signRecordingPart: vi.fn().mockResolvedValue({url: 'https://r2.example/upload', method: 'PUT', headers: {}}),
      completeRecordingUpload: vi.fn().mockResolvedValue({id: 'session', status: 'validating'}),
    }
    const fetcher = vi.fn().mockResolvedValue(new Response(null, {status: 200}))
    await uploadRecording(api as never, 'recording', new File([new Uint8Array(16 << 20), 'a'], 'recording.mp4'), vi.fn(), new AbortController().signal, fetcher)
    expect(api.signRecordingPart).toHaveBeenCalledTimes(1)
    expect(api.signRecordingPart).toHaveBeenCalledWith('recording', 'session', 2)
  })
})

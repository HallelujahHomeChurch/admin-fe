import { afterEach, describe, expect, it, vi } from 'vitest'
import { hashRecording, uploadRecording } from './recording-upload'

const sourceID = 'a'.repeat(32)
const checksum = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
// SHA-256 of 32 MiB + 1 zero bytes, computed independently of the uploader.
const threeBlockChecksum = 'bdf7fbb54387c24608fd757a1b31c32cabcd7b6bee8ff3345c897139fffc072a'
// Real 32 MiB + 1 byte hashing took up to 43 s under V8 and CPU contention.
// Keep this allowance local to the three tests that process the full file.
const threeBlockTimeout = 60_000
const threeBlockFile = new File([new Uint8Array((32 << 20) + 1)], 'video.mp4')

afterEach(() => vi.unstubAllGlobals())
function fixture() {
  const source = {sourceId: sourceID, recordingId: 'r1', fileName: 'video.mp4', sizeBytes: 3, checksumSHA256: checksum, blockCount: 1, state: 'uploading', expiresAt: new Date(Date.now()+86400000).toISOString(), confirmedBlocks: [], nextCursor: 0}
  const api = {
    createRecordingSource: vi.fn().mockResolvedValue(source), getRecordingSource: vi.fn().mockResolvedValue(source),
    signRecordingSource: vi.fn().mockImplementation(async (_id, _source, numbers: number[]) => numbers.map(number => ({number, method: 'PUT', url: 'https://source.blob.core.windows.net/temp/file?sig=secret', headers: {'content-type': 'application/octet-stream'}, expiresAt: new Date(Date.now()+900000).toISOString()}))),
    completeRecordingSource: vi.fn().mockResolvedValue({...source, state: 'finalizing', completedAt: new Date().toISOString(), retryUntil: new Date(Date.now()+7*86400000).toISOString()}),
  }
  return {api, source, fetcher: vi.fn<typeof fetch>().mockResolvedValue(new Response(null, {status: 201}))}
}

describe('recording source upload', () => {
  it('hashes incrementally and directly PUTs Blob blocks without cookies or redirects', async () => {
    expect(await hashRecording(new Blob(['abc']))).toBe(checksum)
    const {api, fetcher} = fixture()
    const value = await uploadRecording(api as never, 'r1', new File(['abc'], 'video.mp4'), vi.fn(), new AbortController().signal, fetcher, 'key')
    expect(value.state).toBe('finalizing')
    expect(api.createRecordingSource).toHaveBeenCalledWith('r1', {fileName:'video.mp4',sizeBytes:3,checksumSHA256:checksum}, 'key', expect.any(AbortSignal))
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('.blob.core.windows.net/'), expect.objectContaining({method: 'PUT', credentials: 'omit', redirect:'error', referrerPolicy:'no-referrer', body: expect.any(Blob)}))
    expect(api.completeRecordingSource).toHaveBeenCalledOnce()
  })

  it('resumes by server source and matching full hash, independent of file name', async () => {
    const {api, source, fetcher} = fixture()
    api.getRecordingSource.mockResolvedValue({...source, confirmedBlocks:[1]})
    await uploadRecording(api as never, 'r1', new File(['abc'], 'copy.mp4'), vi.fn(), new AbortController().signal, fetcher, 'key', undefined, sourceID)
    expect(api.createRecordingSource).not.toHaveBeenCalled()
    expect(fetcher).not.toHaveBeenCalled()
    expect(api.completeRecordingSource).toHaveBeenCalledOnce()
  })

  it('rejects different bytes before signing a resumed upload', async () => {
    const {api, fetcher} = fixture()
    await expect(uploadRecording(api as never, 'r1', new File(['abd'], 'video.mp4'), vi.fn(), new AbortController().signal, fetcher, 'key', undefined, sourceID)).rejects.toThrow('original')
    expect(api.signRecordingSource).not.toHaveBeenCalled()
    expect(api.completeRecordingSource).not.toHaveBeenCalled()
  })

  it('rejects repeated pagination cursors instead of looping or completing', async () => {
    const {api, source, fetcher} = fixture()
    api.getRecordingSource.mockResolvedValue({...source, confirmedBlocks:[], nextCursor:1})
    await expect(uploadRecording(api as never, 'r1', new File(['abc'], 'video.mp4'), vi.fn(), new AbortController().signal, fetcher)).rejects.toThrow('status')
    expect(api.completeRecordingSource).not.toHaveBeenCalled()
  })

  it('aborts and settles sibling blocks on a permanent rejection', { timeout: threeBlockTimeout }, async () => {
    const {api, source} = fixture()
    const file = threeBlockFile
    const full = {...source, sizeBytes:file.size, blockCount:3, checksumSHA256:threeBlockChecksum}
    api.createRecordingSource.mockResolvedValue(full); api.getRecordingSource.mockResolvedValue(full)
    let calls=0, aborted=0
    let rejectFirst!: () => void
    const fetcher=vi.fn<typeof fetch>((_url, init) => {
      if (++calls===1) return new Promise(resolve => {rejectFirst=()=>resolve(new Response(null,{status:400}))})
      if (calls===3) rejectFirst()
      return new Promise((_resolve,reject)=>init?.signal?.addEventListener('abort',()=>{aborted++;reject(new DOMException('Aborted','AbortError'))},{once:true}))
    })
    await expect(uploadRecording(api as never,'r1',file,vi.fn(),new AbortController().signal,fetcher)).rejects.toThrow('Upload rejected (400)')
    expect(aborted).toBe(2)
    expect(api.completeRecordingSource).not.toHaveBeenCalled()
  })

  it('serializes source signing while retaining three concurrent Blob uploads', { timeout: threeBlockTimeout }, async () => {
    const {api, source} = fixture()
    const file = threeBlockFile
    const full = {...source, sizeBytes:file.size, blockCount:3, checksumSHA256:threeBlockChecksum}
    api.createRecordingSource.mockResolvedValue(full); api.getRecordingSource.mockResolvedValue(full)
    const sign = api.signRecordingSource.getMockImplementation()!
    let signing = false
    api.signRecordingSource.mockImplementation(async (...args) => {
      // Asset rejects overlapping signing on the same source session.
      if (signing) throw new Error('409 source session locked')
      signing = true
      await new Promise(resolve => setTimeout(resolve, 5))
      signing = false
      return sign(...args)
    })
    const pending: Array<(response: Response) => void> = []
    const fetcher = vi.fn<typeof fetch>(() => new Promise(resolve => {
      pending.push(resolve)
      if (pending.length===3) pending.forEach(done=>done(new Response(null,{status:201})))
    }))
    const result = await uploadRecording(api as never,'r1',file,vi.fn(),new AbortController().signal,fetcher)
    expect(result.state).toBe('finalizing')
    expect(api.signRecordingSource.mock.calls.map(call=>call[2])).toEqual([[1],[2],[3]])
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(fetcher.mock.calls.map(([, init]) => (init?.body as Blob).size)).toEqual([16 << 20, 16 << 20, 1])
    expect(api.completeRecordingSource).toHaveBeenCalledOnce()
  })

  it('does not retry a rejected signature or start queued signing after cancellation', { timeout: threeBlockTimeout }, async () => {
    const {api, source, fetcher} = fixture()
    const file = threeBlockFile
    const full = {...source, sizeBytes:file.size, blockCount:3, checksumSHA256:threeBlockChecksum}
    api.createRecordingSource.mockResolvedValue(full); api.getRecordingSource.mockResolvedValue(full)
    api.signRecordingSource.mockRejectedValue(new Error('409 source session locked'))
    await expect(uploadRecording(api as never,'r1',file,vi.fn(),new AbortController().signal,fetcher)).rejects.toThrow('409')
    expect(api.signRecordingSource).toHaveBeenCalledOnce()
    expect(fetcher).not.toHaveBeenCalled()
    expect(api.completeRecordingSource).not.toHaveBeenCalled()
  })

  it('does not accept a completion response that lacks durable finalization', async () => {
    const {api, source, fetcher} = fixture()
    api.completeRecordingSource.mockResolvedValue(source)
    await expect(uploadRecording(api as never,'r1',new File(['abc'],'video.mp4'),vi.fn(),new AbortController().signal,fetcher)).rejects.toThrow('receipt')
  })
  it('collects confirmed blocks across pages without re-uploading any', async () => {
    const {api, source, fetcher} = fixture()
    // Pagination-only fixture: do not allocate or claim a real large-file test.
    const file=new File(['abc'],'video.mp4'), sizeBytes=1001*(16<<20)
    Object.defineProperty(file,'size',{value:sizeBytes})
    vi.stubGlobal('Worker',class {
      onmessage?: (event: {data:{checksum:string}}) => void
      postMessage() {queueMicrotask(()=>this.onmessage?.({data:{checksum}}))}
      terminate() {}
    })
    api.createRecordingSource.mockResolvedValue({...source,sizeBytes,blockCount:1001})
    api.getRecordingSource.mockResolvedValueOnce({...source,confirmedBlocks:Array.from({length:1000},(_,n)=>n+1),nextCursor:1000})
      .mockResolvedValueOnce({...source,confirmedBlocks:[1001],nextCursor:0})
    await uploadRecording(api as never,'r1',file,vi.fn(),new AbortController().signal,fetcher)
    expect(api.getRecordingSource).toHaveBeenCalledTimes(2)
    expect(fetcher).not.toHaveBeenCalled()
    expect(api.completeRecordingSource).toHaveBeenCalledOnce()
  })
  it('recovers a lost complete response using the durable receipt without uploading again', async () => {
    const {api, source, fetcher}=fixture(), file=new File(['abc'],'video.mp4')
    api.completeRecordingSource.mockRejectedValueOnce(new Error('Response lost'))
    await expect(uploadRecording(api as never,'r1',file,vi.fn(),new AbortController().signal,fetcher)).rejects.toThrow('Response lost')
    const receipt={...source,state:'finalizing',completedAt:new Date().toISOString(),retryUntil:new Date(Date.now()+86400000).toISOString()}
    api.getRecordingSource.mockResolvedValue(receipt)
    expect((await uploadRecording(api as never,'r1',file,vi.fn(),new AbortController().signal,fetcher,'key',undefined,sourceID)).state).toBe('finalizing')
    expect(fetcher).toHaveBeenCalledOnce()
    expect(api.completeRecordingSource).toHaveBeenCalledOnce()
  })
  it('rejects an over-50GB source before hashing or creating any remote session', async () => {
    const {api, fetcher}=fixture(), file=new File(['abc'],'video.mp4')
    Object.defineProperty(file,'size',{value:50_000_000_001})
    await expect(uploadRecording(api as never,'r1',file,vi.fn(),new AbortController().signal,fetcher)).rejects.toThrow('50 GB')
    expect(api.createRecordingSource).not.toHaveBeenCalled()
  })
})

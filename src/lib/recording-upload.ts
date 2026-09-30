import { sha256 } from '@noble/hashes/sha2.js'
import type { CmsApi, RecordingUploadSession } from './cms-api'

const partSize = 16 << 20
const maxSize = 10_000_000_000
const maxAttempts = 3

export async function hashRecording(file: Blob, onProgress?: (fraction: number) => void, signal?: AbortSignal) {
  const hash = sha256.create()
  for (let offset = 0; offset < file.size; offset += partSize) {
    signal?.throwIfAborted()
    hash.update(new Uint8Array(await file.slice(offset, offset + partSize).arrayBuffer()))
    onProgress?.(Math.min(1, (offset + partSize) / file.size))
  }
  return Array.from(hash.digest(), (value) => value.toString(16).padStart(2, '0')).join('')
}

type RecordingUploadApi = Pick<CmsApi, 'createRecordingUpload' | 'listRecordingUploadedParts' | 'signRecordingPart' | 'completeRecordingUpload'>

function prepareRecording(file: File, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<string> {
  if (typeof Worker === 'undefined') return hashRecording(file, onProgress, signal)
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./recording-hash.worker.ts', import.meta.url), {type: 'module'})
    const cleanup = () => {worker.terminate(); signal.removeEventListener('abort', abort)}
    const abort = () => {cleanup(); reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))}
    signal.addEventListener('abort', abort, {once: true})
    worker.onerror = () => {cleanup(); reject(new Error('Could not prepare the video file.'))}
    worker.onmessage = ({data}: MessageEvent<{fraction?: number; checksum?: string; error?: string}>) => {
      if (data.error) {cleanup(); reject(new Error(data.error))}
      else if (data.checksum) {cleanup(); resolve(data.checksum)}
      else if (data.fraction !== undefined) onProgress(data.fraction)
    }
    worker.postMessage(file)
  })
}

export async function uploadRecording(
  api: RecordingUploadApi,
  recordingId: string,
  file: File,
  onProgress: (stage: 'hashing' | 'uploading' | 'validating', fraction: number) => void,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
  key: string = crypto.randomUUID(),
  onSession?: (id: string) => void,
): Promise<RecordingUploadSession> {
  if (file.size < 1 || file.size > maxSize || !/\.mp4$/i.test(file.name)) throw new Error('Select an MP4 file smaller than 10 GB.')
  const checksum = await prepareRecording(file, (fraction) => onProgress('hashing', fraction), signal)
  signal.throwIfAborted()
  const session = await api.createRecordingUpload(recordingId, file.name, file.size, checksum, key)
  onSession?.(session.id)
  const count = Math.ceil(file.size / partSize)
  const existingParts = new Set(await api.listRecordingUploadedParts(recordingId, session.id))
  let nextPart = 1
  let completed = existingParts.size
  onProgress('uploading', completed / count)
  const partsController = new AbortController()
  const partsSignal = AbortSignal.any([signal, partsController.signal])
  const worker = async () => {
    while (nextPart <= count) {
      partsSignal.throwIfAborted()
      const number = nextPart++
      if (existingParts.has(number)) continue
      const part = file.slice((number - 1) * partSize, Math.min(file.size, number * partSize))
      let uploaded = false
      for (let attempt = 0; attempt < maxAttempts && !uploaded; attempt++) {
        partsSignal.throwIfAborted()
        const target = await api.signRecordingPart(recordingId, session.id, number)
        partsSignal.throwIfAborted()
        const headers = new Headers()
        for (const [name, values] of Object.entries(target.headers)) for (const value of values) headers.append(name, value)
        let response: Response
        try { response = await fetcher(target.url, {method: 'PUT', body: part, headers, credentials: 'omit', signal: partsSignal}) }
        catch (error) {partsSignal.throwIfAborted(); if (attempt === maxAttempts - 1) throw error; continue}
        uploaded = response.ok
        if (!uploaded && response.status >= 400 && response.status < 500 && response.status !== 403) throw new Error(`Upload rejected (${response.status})`)
      }
      if (!uploaded) throw new Error(`Part ${number} failed after ${maxAttempts} attempts`)
      completed++
      onProgress('uploading', completed / count)
    }
  }
  await Promise.allSettled(Array.from({length: Math.min(3, count)}, () => worker().catch(error => {partsController.abort(error); throw error})))
  partsSignal.throwIfAborted()
  onProgress('validating', 0)
  return api.completeRecordingUpload(recordingId, session.id)
}

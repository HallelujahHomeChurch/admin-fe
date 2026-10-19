import { sha256 } from '@noble/hashes/sha2.js'
import type { CmsApi, RecordingSource } from './cms-api'

const partSize = 16 << 20
const maxSize = 50_000_000_000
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

type RecordingUploadApi = Pick<CmsApi, 'createRecordingSource' | 'getRecordingSource' | 'signRecordingSource' | 'completeRecordingSource'>

export function hasDurableSourceReceipt(source: RecordingSource): boolean {
  return ['finalizing', 'queued', 'processing', 'ready', 'failed'].includes(source.state)
    && Number.isFinite(Date.parse(source.completedAt ?? '')) && Number.isFinite(Date.parse(source.retryUntil ?? ''))
}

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
  resumeSourceID?: string,
): Promise<RecordingSource> {
  if (file.size < 1 || file.size > maxSize || !/\.mp4$/i.test(file.name)) throw new Error('Select a non-empty MP4 file no larger than 50 GB.')
  const checksum = await prepareRecording(file, (fraction) => onProgress('hashing', fraction), signal)
  signal.throwIfAborted()
  const source = resumeSourceID
    ? await api.getRecordingSource(recordingId, resumeSourceID, {limit: 1000, signal})
    : await api.createRecordingSource(recordingId, {fileName: file.name, sizeBytes: file.size, checksumSHA256: checksum}, key, signal)
  const count = Math.ceil(file.size / partSize)
  if (source.recordingId !== recordingId || !/^[a-f0-9]{32}$/.test(source.sourceId) || (resumeSourceID && source.sourceId !== resumeSourceID)
    || source.sizeBytes !== file.size || source.checksumSHA256 !== checksum || source.blockCount !== count) throw new Error('Select the original source file.')
  onSession?.(source.sourceId)
  if (hasDurableSourceReceipt(source)) return source
  if (source.state !== 'uploading' || !(Date.parse(source.expiresAt) > Date.now())) throw new Error('Upload session expired.')
  const existingParts = new Set<number>()
  let cursor = 0
  do {
    const status = await api.getRecordingSource(recordingId, source.sourceId, {cursor, limit: 1000, signal})
    if (status.sourceId !== source.sourceId || status.recordingId !== recordingId || status.checksumSHA256 !== checksum
      || !Array.isArray(status.confirmedBlocks) || status.confirmedBlocks.length > 1000
      || !Number.isInteger(status.nextCursor) || status.nextCursor < 0 || status.nextCursor > count
      || (status.nextCursor !== 0 && status.nextCursor <= cursor)) throw new Error('Invalid source upload status.')
    if (hasDurableSourceReceipt(status)) return status
    if (status.state !== 'uploading') throw new Error('Upload session expired.')
    for (const number of status.confirmedBlocks) {
      if (!Number.isInteger(number) || number <= cursor || number > count || existingParts.has(number)) throw new Error('Invalid source upload status.')
      existingParts.add(number)
    }
    cursor = status.nextCursor
  } while (cursor !== 0)
  let nextPart = 1
  let completed = existingParts.size
  onProgress('uploading', completed / count)
  const partsController = new AbortController()
  const partsSignal = AbortSignal.any([signal, partsController.signal])
  let signing = Promise.resolve()
  const worker = async () => {
    while (nextPart <= count) {
      partsSignal.throwIfAborted()
      const number = nextPart++
      if (existingParts.has(number)) continue
      const part = file.slice((number - 1) * partSize, Math.min(file.size, number * partSize))
      let uploaded = false
      for (let attempt = 0; attempt < maxAttempts && !uploaded; attempt++) {
        partsSignal.throwIfAborted()
        // Asset serializes signatures per source; Blob PUTs can still overlap.
        const signed = signing.then(() => {
          partsSignal.throwIfAborted()
          return api.signRecordingSource(recordingId, source.sourceId, [number], partsSignal)
        })
        signing = signed.then(() => undefined, error => {partsController.abort(error)})
        const targets = await signed
        const target = targets[0]
        if (targets.length !== 1 || target.number !== number || target.method !== 'PUT' || !(Date.parse(target.expiresAt) > Date.now())) throw new Error('Invalid upload target.')
        const url = new URL(target.url)
        if (url.protocol !== 'https:' || !url.hostname.endsWith('.blob.core.windows.net') || url.username || url.password || url.hash) throw new Error('Invalid upload target.')
        partsSignal.throwIfAborted()
        const headers = new Headers(target.headers)
        let response: Response
        try { response = await fetcher(target.url, {method: 'PUT', body: part, headers, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: partsSignal}) }
        catch {partsSignal.throwIfAborted(); if (attempt === maxAttempts - 1) throw new Error('Block upload failed.'); continue}
        uploaded = response.ok
        if (!uploaded && response.status >= 400 && response.status < 500 && ![403,408,429].includes(response.status)) throw new Error(`Upload rejected (${response.status})`)
      }
      if (!uploaded) throw new Error(`Part ${number} failed after ${maxAttempts} attempts`)
      completed++
      onProgress('uploading', completed / count)
    }
  }
  await Promise.allSettled(Array.from({length: Math.min(3, count)}, () => worker().catch(error => {partsController.abort(error); throw error})))
  partsSignal.throwIfAborted()
  onProgress('validating', 0)
  const receipt = await api.completeRecordingSource(recordingId, source.sourceId, signal)
  if (receipt.sourceId !== source.sourceId || receipt.recordingId !== recordingId || !hasDurableSourceReceipt(receipt)) throw new Error('Missing durable source receipt.')
  return receipt
}

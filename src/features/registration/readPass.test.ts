import { afterEach, expect, it, vi } from 'vitest'
import { readPass } from './readPass'
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
function camera() {
  const video = document.createElement('video')
  const stop = vi.fn()
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream
  const getUserMedia = vi.fn(async () => stream)
  const detect = vi.fn(async () => [{ rawValue: 'one' }])
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      detect = detect
    },
  )
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.spyOn(video, 'play').mockResolvedValue(undefined)
  return {
    video,
    stream,
    stop,
    detect,
    getUserMedia,
    controller: new AbortController(),
  }
}
it('reads one code locally and releases the camera before returning', async () => {
  const { video, controller, stop, getUserMedia } = camera()
  expect(await readPass(video, controller.signal)).toBe('one')
  expect(getUserMedia).toHaveBeenCalledWith({
    audio: false,
    video: { facingMode: { ideal: 'environment' } },
  })
  expect(stop).toHaveBeenCalledOnce()
  expect(video.srcObject).toBeNull()
})
it('stops a late camera grant without disturbing the next stream', async () => {
  const { video, controller, stop, detect } = camera()
  const pending = readPass(video, controller.signal)
  controller.abort()
  const next = {} as MediaStream
  video.srcObject = next
  await expect(pending).rejects.toThrow()
  expect(stop).toHaveBeenCalledOnce()
  expect(video.srcObject).toBe(next)
  expect(detect).not.toHaveBeenCalled()
})
it('rejects multiple codes and never takes the first of two people', async () => {
  const { video, controller, stop, detect } = camera()
  detect.mockResolvedValueOnce([{ rawValue: 'one' }, { rawValue: 'two' }])
  expect(await readPass(video, controller.signal)).toBe('')
  expect(stop).toHaveBeenCalledOnce()
})
it('stops tracks immediately if canceled while decoding', async () => {
  const { video, controller, stop, detect } = camera()
  let finish!: () => void
  detect.mockImplementationOnce(
    () =>
      new Promise((r) => {
        finish = () => r([{ rawValue: 'late' }])
      }),
  )
  const pending = readPass(video, controller.signal)
  await vi.waitFor(() => expect(finish).toBeDefined())
  controller.abort()
  expect(stop).toHaveBeenCalledOnce()
  finish()
  await expect(pending).rejects.toThrow()
  expect(video.srcObject).toBeNull()
})
it('does not request camera permission without a local decoder', async () => {
  const { video, controller, getUserMedia } = camera()
  vi.stubGlobal('BarcodeDetector', undefined)
  await expect(readPass(video, controller.signal)).rejects.toThrow()
  expect(getUserMedia).not.toHaveBeenCalled()
})

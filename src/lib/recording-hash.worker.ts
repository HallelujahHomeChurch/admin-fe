import { hashRecording } from './recording-upload'

self.onmessage = async ({data}: MessageEvent<File>) => {
  try {
    const checksum = await hashRecording(data, fraction => self.postMessage({fraction}))
    self.postMessage({checksum})
  } catch { self.postMessage({error: 'Could not read the video file.'}) }
}

type Decoder = new (options: { formats: string[] }) => {
  detect(video: HTMLVideoElement): Promise<{ rawValue: string }[]>
}

// Decode frames in place. Never upload a camera frame or put the pass in a URL.
export async function readPass(video: HTMLVideoElement, signal: AbortSignal) {
  const Decoder = (window as Window & { BarcodeDetector?: Decoder })
    .BarcodeDetector
  signal.throwIfAborted()
  if (!Decoder || !navigator.mediaDevices?.getUserMedia)
    throw new Error('camera unavailable')
  const detector = new Decoder({ formats: ['qr_code'] })
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' } },
  })
  let closed = false
  function release() {
    if (closed) return
    closed = true
    for (const track of stream.getTracks()) track.stop()
    if (video.srcObject === stream) video.srcObject = null
  }
  const timeout = window.setTimeout(release, 60000)
  signal.addEventListener('abort', release, { once: true })
  try {
    signal.throwIfAborted()
    video.srcObject = stream
    await video.play()
    while (!closed) {
      const codes = await detector.detect(video)
      if (closed) break
      if (codes.length > 0) return codes.length === 1 ? codes[0].rawValue : ''
      await new Promise((resolve) => window.setTimeout(resolve, 150))
    }
    throw new Error('camera stopped')
  } finally {
    window.clearTimeout(timeout)
    signal.removeEventListener('abort', release)
    release()
  }
}

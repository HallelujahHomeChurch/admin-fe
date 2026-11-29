export interface StudioChatMessage {
  id: string
  text: string
  displayName?: string
  authorKind?: string
  createdAt?: string
  avatarUrl?: string
}

export async function readChatStream(response: Response, room: string, onMessage: (id: string, message: StudioChatMessage) => void) {
  if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) throw Error('Invalid chat stream')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    for (;;) {
      const {value, done} = await reader.read()
      if (done) return
      buffer = (buffer + value).replaceAll('\r\n','\n')
      let end: number
      while ((end = buffer.indexOf('\n\n')) >= 0) {
        const lines = buffer.slice(0, end).split('\n')
        buffer = buffer.slice(end + 2)
        const cursor = lines.find(line => line.startsWith('id:'))?.slice(3).trim()
        if (!cursor?.startsWith(room + ':')) continue
        const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5)).join('\n')
        const message = JSON.parse(data) as StudioChatMessage
        if (typeof message?.id !== 'string' || typeof message.text !== 'string') throw Error('Invalid chat message')
        onMessage(cursor, message)
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

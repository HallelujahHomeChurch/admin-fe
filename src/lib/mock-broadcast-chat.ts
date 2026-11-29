let defaultEnabled = true
const rooms = new Map<string, boolean>()
const history = new Map<string, {id: string; createdAt: string; text: string}[]>()
const updates = new EventTarget()

export function initializeMockChat(room: string) { rooms.set(room, defaultEnabled) }

export const mockBroadcastChat = {
  async broadcastChatSetting(room: string | null, _signal: AbortSignal, enabled?: boolean) {
    if (room === null) {
      if (enabled !== undefined) defaultEnabled = enabled
      return defaultEnabled
    }
    if (enabled !== undefined) rooms.set(room, enabled)
    return rooms.get(room) ?? true
  },
  async broadcastChatEvents(room: string, cursor: string, signal: AbortSignal) {
    let index = Number(cursor.split(':')[1]) || 0
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = () => {
          for (const item of (history.get(room) ?? []).slice(index)) {
            const message = {...item, authorKind: 'official', displayName: '哈利路亞家教會'}
            controller.enqueue(new TextEncoder().encode(`id: ${room}:${++index}\ndata: ${JSON.stringify(message)}\n\n`))
          }
        }
        send()
        updates.addEventListener(room, send, {signal})
        signal.addEventListener('abort', () => controller.close(), {once: true})
      },
    })
    return new Response(stream, {headers: {'Content-Type': 'text/event-stream'}})
  },
  async postBroadcastChat(room: string, text: string, id: string, _signal: AbortSignal) {
    const messages = history.get(room) ?? []
    if (!messages.some(item => item.id === id)) messages.push({id, text, createdAt: new Date().toISOString()})
    history.set(room, messages)
    updates.dispatchEvent(new Event(room))
  },
}

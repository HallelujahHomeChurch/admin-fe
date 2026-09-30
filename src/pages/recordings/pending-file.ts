// Keep file references in this tab, never in browser history or persistent storage.
const pendingFiles = new Map<string, File>()
export const rememberRecordingFile = (id: string, file: File) => pendingFiles.set(id, file)
export function takeRecordingFile(id: string) { const file = pendingFiles.get(id); pendingFiles.delete(id); return file }

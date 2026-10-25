import type { MediaSyncApi, MediaSyncSubjectType } from '../../lib/media-sync-api'

export type SubjectLabel = { displayName: string; email?: string }
type Subject = { type: MediaSyncSubjectType; id: string }

export function subjectKey(type: MediaSyncSubjectType, id: string) {
  return `${type}:${id}`
}

// Keep label resolution all-or-nothing, but avoid launching every ACL lookup
// before a navigation abort or an unavailable upstream can stop the operation.
export async function resolveAclSubjectLabels(
  api: Pick<MediaSyncApi, 'searchAclSubjects'>,
  subjects: readonly Subject[],
  signal: AbortSignal,
): Promise<Record<string, SubjectLabel>> {
  const labels: Record<string, SubjectLabel> = {}
  let next = 0
  let failed = false
  let failure: unknown
  async function worker() {
    while (!failed && next < subjects.length) {
      const expected = subjects[next++]!
      try {
        signal.throwIfAborted()
        const page = await api.searchAclSubjects({ subjectType: expected.type, query: expected.id, page: 1, perPage: 6 }, signal)
        signal.throwIfAborted()
        const subject = page.subjects.find(candidate => candidate.type === expected.type && candidate.id === expected.id)
        if (subject) labels[subjectKey(subject.type, subject.id)] = {
          displayName: subject.displayName,
          ...(subject.type === 'user' && subject.email ? { email: subject.email } : {}),
        }
      } catch (error) {
        if (!failed) failure = error
        failed = true
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(2, subjects.length) }, worker))
  if (failed) throw failure
  signal.throwIfAborted()
  return labels
}

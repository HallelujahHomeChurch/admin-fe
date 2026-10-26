import { expect, it, vi } from 'vitest'
import type { MediaSyncAclSubjectPage } from '../../lib/media-sync-api'
import { resolveAclSubjectLabels } from './acl-subject-labels'

const subjects = Array.from({ length: 6 }, (_, index) => ({ type: 'user' as const, id: String(index) }))
const page = (id: string): MediaSyncAclSubjectPage => ({subjects: [{id, type: 'user', displayName: `User ${id}`, email: `${id}@example.com`}], page: 1, perPage: 6, hasMore: false})
function deferred() {
  let resolve!: (value: MediaSyncAclSubjectPage) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<MediaSyncAclSubjectPage>((yes, no) => { resolve = yes; reject = no })
  return {promise, resolve, reject}
}

it('bounds concurrent exact-label lookups to two while retaining every result', async () => {
  const pending = subjects.map(deferred)
  let active = 0, peak = 0
  const searchAclSubjects = vi.fn(async ({query}: {query: string}) => {
    active++; peak = Math.max(peak, active)
    try { return await pending[Number(query)]!.promise } finally { active-- }
  })
  const result = resolveAclSubjectLabels({searchAclSubjects}, subjects, new AbortController().signal)
  expect(searchAclSubjects).toHaveBeenCalledTimes(2)
  for (let index = 0; index < subjects.length; index++) {
    pending[index]!.resolve(page(String(index)))
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
  }
  expect(Object.keys(await result)).toHaveLength(6)
  expect(peak).toBe(2)
  expect(searchAclSubjects.mock.calls.map(([input]) => input.query)).toEqual(['0', '1', '2', '3', '4', '5'])
})

it('does not start queued network requests after abort and waits for started work', async () => {
  const pending = [deferred(), deferred()]
  const controller = new AbortController()
  const searchAclSubjects = vi.fn(({query}: {query: string}) => pending[Number(query)]!.promise)
  const result = resolveAclSubjectLabels({searchAclSubjects}, subjects, controller.signal)
  const rejection = expect(result).rejects.toMatchObject({name: 'AbortError'})
  controller.abort()
  pending[0]!.resolve(page('0')); pending[1]!.resolve(page('1'))
  await rejection
  expect(searchAclSubjects).toHaveBeenCalledTimes(2)
})

it('stops queued lookups after the first failure and exposes no partial labels', async () => {
  const pending = [deferred(), deferred()]
  const searchAclSubjects = vi.fn(({query}: {query: string}) => pending[Number(query)]!.promise)
  const error = new Error('unavailable')
  let settled = false
  const result = resolveAclSubjectLabels({searchAclSubjects}, subjects, new AbortController().signal)
  void result.then(() => { settled = true }, () => { settled = true })
  const rejection = expect(result).rejects.toBe(error)
  pending[0]!.reject(error)
  await Promise.resolve(); await Promise.resolve()
  expect(settled).toBe(false)
  pending[1]!.resolve(page('1'))
  await rejection
  expect(searchAclSubjects).toHaveBeenCalledTimes(2)
})

it('accepts only matching subject type and ID, and keeps role labels free of email', async () => {
  const searchAclSubjects = vi.fn(async () => ({...page('other'), subjects: [
    {id: 'same', type: 'role' as const, displayName: 'Role'},
    {id: 'other', type: 'user' as const, displayName: 'Wrong user', email: 'wrong@example.com'},
  ]}))
  expect(await resolveAclSubjectLabels({searchAclSubjects}, [{type: 'user', id: 'same'}, {type: 'role', id: 'same'}], new AbortController().signal)).toEqual({'role:same': {displayName: 'Role'}})
})

it('an already aborted operation starts no lookup', async () => {
  const controller = new AbortController(); controller.abort()
  const searchAclSubjects = vi.fn()
  await expect(resolveAclSubjectLabels({searchAclSubjects}, subjects, controller.signal)).rejects.toMatchObject({name: 'AbortError'})
  expect(searchAclSubjects).not.toHaveBeenCalled()
})

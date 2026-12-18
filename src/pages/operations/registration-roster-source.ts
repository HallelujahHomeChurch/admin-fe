import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import type { RosterSource } from '../../features/registration/RegistrationRoster'
import type { OperationsApi } from '../../lib/operations-api'
import { registrationId } from './registration-receipts'

type Client = Pick<OperationsApi['registrations'],
  'queryRegistrationRoster' | 'previewRegistrationNotice' |
  'reviewRegistrationNoticeRecipients' | 'confirmRegistrationNotice'>
type Draft = Parameters<RosterSource['preview']>[0]
type Scope = Pick<Draft, 'event' | 'version'>
type Access = { sessionVersion: string; read: boolean; finance: boolean; notify: boolean; template?: Draft['template'] }
type Receipt = Awaited<ReturnType<Client['previewRegistrationNotice']>>
type Selection = {
  search: string
  id: string
  total: number
  template: Draft['template']
  contextVersion: string
  signal: AbortSignal
  offset: number
  busy: boolean
  previewKey?: string
  receipt?: Receipt
  confirmationKey?: string
}

function sameTemplate(a: Access['template'], b: Draft['template']) {
  return a && a.id === b.id && a.message === b.message && a.channel === b.channel && a.scheduledAt === b.scheduledAt
}

function requestBody(snapshot: Selection, eventVersion: string, operationId: string) {
  const { id, channel, scheduledAt } = snapshot.template
  return {
    ...(snapshot.search ? { search: snapshot.search } : {}),
    contextVersion: snapshot.contextVersion, eventVersion, selectionVersion: snapshot.id,
    operationId, contentVersion: id, purpose: 'outstanding' as const, channel,
    scheduledAt: new Date(scheduledAt).toISOString(),
  }
}

// One instance per mounted activity and identity. The query signal is also
// the lifetime of the displayed selection. Never infer it from visible rows.
export function createRegistrationRosterSource(
  client: Client, { event, version }: Scope, access: () => Access,
  onQueryError?: (reason: unknown) => void,
): RosterSource {
  const session = access().sessionVersion
  let filters: string | undefined
  let contextVersion = ''
  let generation = 0
  let selection: Selection | undefined

  function readable(input: Scope, grant: Access) {
    return session && grant.sessionVersion === session && grant.read && input.event === event && input.version === version
  }
  function check(input: Draft, snapshot: Selection | undefined, signal: AbortSignal) {
    const grant = access()
    if (!readable(input, grant) || !grant.finance || !grant.notify || !grant.template) {
      if (selection === snapshot) selection = undefined
      return 'forbidden'
    }
    if (!snapshot || snapshot !== selection || signal.aborted || snapshot.signal.aborted ||
        snapshot.id !== input.selection || !registrationId(input.operation) ||
        !sameTemplate(input.template, snapshot.template) || !sameTemplate(grant.template, snapshot.template)) return 'stale'
  }
  function failure(reason: unknown, snapshot: Selection, signal: AbortSignal) {
    if (snapshot !== selection || signal.aborted || snapshot.signal.aborted) return 'stale'
    if (reason instanceof OperationsApiError && [400, 401, 403, 404, 409, 410, 422].includes(reason.status)) {
      selection = undefined
      return reason.status === 401 || reason.status === 403 ? 'forbidden' : 'stale'
    }
    throw reason
  }
  return {
    async query(input, signal) {
      const current = ++generation
      selection = undefined
      const grant = { ...access() }
      signal.throwIfAborted()
      if (!readable(input, grant) || (input.status !== 'all' && (!grant.finance || !['settled', 'outstanding'].includes(input.status))))
        throw new OperationsApiError(403, 'registration_forbidden')
      const search = input.search.trim()
      const key = JSON.stringify([input.status, search])
      if (filters !== key) {
        filters = key
        contextVersion = crypto.randomUUID()
      }
      const started = Date.now()
      const result = await client.queryRegistrationRoster(event, {
        eventVersion: version, contextVersion, status: input.status, search, page: input.page, pageSize: input.pageSize,
      }, signal).catch(reason => {
        if (!signal.aborted && current === generation) onQueryError?.(reason)
        throw reason
      })
      signal.throwIfAborted()
      const latest = access()
      if (current !== generation || !readable(input, latest) || latest.finance !== grant.finance)
        throw new OperationsApiError(409, 'registration_conflict')
      const { total, rows, selectionVersion, asOf } = result
      const template = latest.template
      if (input.status === 'outstanding' && latest.finance && grant.notify && latest.notify && template &&
          registrationId(template.id) && ['inbox', 'email', 'push'].includes(template.channel) &&
          template.message.trim() && Number.isFinite(new Date(template.scheduledAt).getTime()) &&
          registrationId(selectionVersion) && Number.isSafeInteger(total) && total > 0 && rows.length > 0 &&
          rows.length <= Math.min(total, input.pageSize) && Number.isFinite(Date.parse(asOf))) {
        selection = { search, id: selectionVersion, total, template: { ...template }, signal, contextVersion,
          // Bound the local deadline conservatively, including network latency.
          offset: started - Date.parse(asOf), busy: false }
      }
      return { total, selection: selection?.id, rows: rows.map(({ id, label, balance }) =>
        ({ id, label, balance: latest.finance ? balance ?? null : null })) }
    },
    async preview(input, signal) {
      const snapshot = selection
      const blocked = check(input, snapshot, signal)
      if (blocked) return blocked
      if (!snapshot || snapshot.busy || snapshot.confirmationKey ||
          (snapshot.previewKey && !snapshot.receipt && snapshot.previewKey !== input.operation)) return 'stale'
      snapshot.busy = true
      snapshot.receipt = undefined
      snapshot.previewKey = input.operation
      const body = requestBody(snapshot, version, input.operation)
      const active = AbortSignal.any([signal, snapshot.signal])
      try {
        const receipt = await client.previewRegistrationNotice(event, body, active)
        const denied = check(input, snapshot, signal)
        if (denied) return denied
        const expiresAt = Date.parse(receipt?.expiresAt) + snapshot.offset
        if (!registrationId(receipt?.previewId) || receipt.queued !== false || !Number.isSafeInteger(receipt.count) ||
            receipt.count < 1 || receipt.count > snapshot.total || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) return 'stale'
        const review = await client.reviewRegistrationNoticeRecipients(event, receipt.previewId, body, active)
        const revoked = check(input, snapshot, signal)
        if (revoked) return revoked
        if (review?.previewId !== receipt.previewId || review.expiresAt !== receipt.expiresAt || expiresAt <= Date.now() ||
            !Array.isArray(review.labels) || review.labels.length !== receipt.count ||
            review.labels.some(label => typeof label !== 'string' || !label.trim() || /\p{Cc}/u.test(label))) return 'stale'
        snapshot.receipt = { ...receipt }
        return { id: receipt.previewId, count: receipt.count, recipients: review.labels, expiresAt }
      } catch (reason) {
        return failure(reason, snapshot, signal)
      } finally {
        snapshot.busy = false
      }
    },
    async confirm(input, signal) {
      const snapshot = selection
      const blocked = check(input, snapshot, signal)
      if (blocked) return blocked
      const receipt = snapshot?.receipt
      if (!snapshot || !receipt || snapshot.busy || input.preview !== receipt.previewId ||
          input.operation === snapshot.previewKey || input.operation === input.preview) return 'stale'
      // Once submitted, only the original operation can recover a lost
      // receipt. The service checks expiry before creating any new job.
      if (snapshot.confirmationKey ? snapshot.confirmationKey !== input.operation
        : Date.now() >= Date.parse(receipt.expiresAt) + snapshot.offset) return 'stale'
      snapshot.confirmationKey = input.operation
      snapshot.busy = true
      try {
        const queued = await client.confirmRegistrationNotice(event, input.preview,
          requestBody(snapshot, version, input.operation), AbortSignal.any([signal, snapshot.signal]))
        const denied = check(input, snapshot, signal)
        if (denied) return denied
        if (queued?.queued !== true || queued.previewId !== receipt.previewId ||
            queued.count !== receipt.count || queued.expiresAt !== receipt.expiresAt)
          throw new Error('Unverified registration notice receipt')
        selection = undefined
        return 'queued'
      } catch (reason) {
        return failure(reason, snapshot, signal)
      } finally {
        snapshot.busy = false
      }
    },
  }
}

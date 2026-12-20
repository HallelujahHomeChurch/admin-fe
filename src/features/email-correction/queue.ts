import type { EmailCorrectionRequest } from '@hallelujahhomechurch/account-client'
import type { CorrectionClient } from './controller'

export const interval = 30_000

// Abort the approval transport as well as bounding the UI wait. Once the
// POST has started, cancellation alone cannot establish its result.
export async function bounded<T>(request: Promise<T>, transport?: AbortController): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([request, new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        transport?.abort()
        reject(new Error('Request timed out'))
      }, interval)
    })])
  } finally {
    clearTimeout(timer)
  }
}

// The API clock is authoritative. Include time spent waiting for the response
// so a pending request cannot gain extra lifetime while in transit.
export function deadline(row: EmailCorrectionRequest, started: number, serverTime = row.serverTime) {
  return started + Date.parse(row.expiresAt) - Math.max(Date.parse(row.serverTime), Date.parse(serverTime))
}

export function summary(row: EmailCorrectionRequest) {
  return {
    id: row.id,
    applicantId: row.applicantId ?? '',
    applicantName: row.applicantName?.trim() || row.applicantId || '',
    verifiedAt: row.verifiedAt ?? '',
    expiresAt: row.expiresAt,
  }
}

export type QueueRow = ReturnType<typeof summary> & { deadline: number }

export function changed(before: QueueRow[], after: QueueRow[]) {
  return before.length !== after.length || after.some((row, index) => {
    const old = before[index]
    return row.id !== old.id || row.applicantId !== old.applicantId || row.applicantName !== old.applicantName
      || row.verifiedAt !== old.verifiedAt || row.expiresAt !== old.expiresAt
  })
}

// Each entry is a start cursor after the implicit first batch. A failed switch
// must not modify the committed history or the next cursor of the visible rows.
export async function readQueue(api: CorrectionClient, target: string[], current: () => boolean) {
  let history = target
  let reset = false
  let retriedFirst = false
  while (current()) {
    const cursor = history.at(-1)
    const started = Date.now()
    let result
    try {
      result = await bounded(api.adminList({ limit: 20, ...(cursor ? { cursor } : {}) }))
    } catch (error) {
      const failure = error as { status?: number; code?: string }
      if (!cursor || failure.status !== 400 || failure.code !== 'ACC_CORRECTION_INVALID') throw error
      reset = true
      history = []
      continue
    }
    if (!current()) return
    const rows: QueueRow[] = []
    for (const item of result.items) {
      const expires = deadline(item, started, result.serverTime)
      if (item.status === 'pending_approval' && expires > Date.now()) rows.push({ ...summary(item), deadline: expires })
    }
    if (rows.length || (!cursor && !result.items.length)) {
      return { history, rows, next: result.nextCursor, reset }
    }
    if (cursor) {
      history = history === target ? history.slice(0, -1) : []
    } else {
      // An all-expired response is not evidence of an empty first batch.
      if (reset || retriedFirst || target.length) throw new Error('No valid queue rows')
      retriedFirst = true
    }
  }
}

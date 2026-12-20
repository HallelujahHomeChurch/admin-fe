import type { EmailCorrectionRequest } from '@hallelujahhomechurch/account-client'
import type { AdminApi } from '../../lib/api'
import type { DataRequestsPageProps } from '../../pages/DataRequestsPage'
import { bounded, changed, deadline, interval, readQueue, summary, type QueueRow } from './queue'

export type CorrectionClient = AdminApi['dataRequests']
type State = Omit<DataRequestsPageProps, 'locale' | 'onAction' | 'requests'> & {
  requests?: QueueRow[]
  signInRequired?: boolean
}
type Failure = { status?: number; code?: string; retryAfter?: string | null; authRecovered?: boolean }

function eligible(row: EmailCorrectionRequest, reviewer: string) {
  return Boolean(reviewer && row.status === 'pending_approval' && row.allowedActions.includes('approve')
    && row.applicantId?.trim() && row.applicantId !== reviewer && row.currentEmail?.trim() && row.newEmail?.trim())
}

function matches(row: EmailCorrectionRequest, previous: EmailCorrectionRequest) {
  return row.id === previous.id && row.requestVersion === previous.requestVersion
    && row.applicantId === previous.applicantId && row.applicantName === previous.applicantName
    && row.currentEmail === previous.currentEmail && row.newEmail === previous.newEmail
    && row.verifiedAt === previous.verifiedAt && row.expiresAt === previous.expiresAt
}

export class AdminCorrectionController {
  private state: State = { view: 'loading' }
  private listeners = new Set<() => void>()
  private api: CorrectionClient
  private reviewer: string
  private checkIdentity: () => Promise<boolean>
  private detail?: EmailCorrectionRequest
  private expires = Infinity
  private pollAt = Infinity
  private history: string[] = []
  private next?: string
  private failedSwitch?: string[]
  private anchor?: { id: string; index: number }
  private sequence = 0
  private active = true
  private writing?: AbortController
  private pendingCheck?: string
  private deferred = false
  private uncertain?: { version: number; applicantId?: string }
  private retryAt = 0
  private verifyIdentity = false

  constructor(api: CorrectionClient, reviewer: string, checkIdentity: () => Promise<boolean> = async () => false) {
    this.api = api
    this.reviewer = reviewer
    this.checkIdentity = checkIdentity
  }

  getSnapshot = () => this.state
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private update(next: State) {
    this.state = this.retryAt > Date.now() ? { ...next, retryAt: this.retryAt } : next
    this.listeners.forEach(listener => listener())
  }
  private patch(value: Partial<State>) { this.update({ ...this.state, ...value }) }

  activate() { this.active = true }
  dispose() {
    this.active = false
    this.clear()
    this.state = { view: 'loading' }
  }
  private clear() {
    ++this.sequence
    this.detail = undefined
    this.writing?.abort()
    this.writing = undefined
    this.pendingCheck = undefined
    this.uncertain = undefined
    this.anchor = undefined
    this.next = undefined
    this.failedSwitch = undefined
    this.history = []
    this.deferred = false
    this.retryAt = 0
    this.verifyIdentity = false
    this.pollAt = this.expires = Infinity
  }

  private changeRoute(routeId?: string) {
    if (routeId && this.state.requests) {
      const index = this.state.requests.findIndex(row => row.id === routeId)
      this.anchor = index >= 0 ? { id: routeId, index } : undefined
      if (!this.anchor) this.history = []
    }
    this.detail = undefined
    this.uncertain = undefined
    this.failedSwitch = undefined
    this.next = undefined
    this.pollAt = this.expires = Infinity
    ++this.sequence
    this.update({ view: 'loading', routeId, retryAt: this.retryAt })
  }

  private cooldown(error: Failure) {
    if (error.status !== 429 && !error.retryAfter) return
    const value = error.retryAfter?.trim()
    const retry = value && /^\d+$/.test(value) ? Date.now() + Number(value) * 1000 : Date.parse(value ?? '')
    this.retryAt = Math.max(this.retryAt, Number.isFinite(retry) ? retry : Date.now() + interval)
    this.patch({ retryAt: this.retryAt })
  }

  private fail(error: Failure, target?: string[]) {
    const { routeId, view } = this.state
    this.cooldown(error)
    if (error.status === 401 || (error.status === 403 && error.code !== 'ACC_CORRECTION_DISABLED')) {
      this.clear()
      this.update({ view: 'forbidden', routeId, signInRequired: error.status === 401 })
      return
    }
    if (error.code === 'ACC_CORRECTION_DISABLED') {
      this.detail = undefined
      this.expires = Infinity
      this.update({ view: 'paused', routeId, enabled: false, retryAt: this.retryAt })
    } else if (this.uncertain) {
      this.update({ view: 'unknown', routeId, retryAt: this.retryAt })
    } else if (error.status === 404 && routeId) {
      this.detail = undefined
      this.expires = Infinity
      this.update({ view: 'not_found', routeId })
    } else {
      if (target) this.failedSwitch = target
      this.patch({
        view: view === 'loading' || view === 'paused' ? 'error' : view,
        error: this.failedSwitch && view === 'list' ? 'switch' : 'unavailable',
      })
    }
  }

  private accept(row: EmailCorrectionRequest, started: number, enabled: boolean) {
    const { routeId } = this.state
    if (row.id !== routeId || row.requestVersion < (this.detail?.requestVersion ?? 0)) {
      this.detail = undefined
      this.expires = Infinity
      this.update(this.uncertain ? { view: 'unknown', routeId } : { view: 'error', routeId, error: 'unavailable' })
      return
    }
    if (this.uncertain) {
      if (row.status === 'pending_approval' || row.status === 'pending_verification'
        || (row.status === 'completed' && (!row.approvedBy?.trim() || !row.completedAt))
        || row.requestVersion <= this.uncertain.version || row.applicantId !== this.uncertain.applicantId) {
        this.update({ view: 'unknown', routeId })
        return
      }
      this.uncertain = undefined
    }
    const previous = this.detail
    this.detail = undefined
    this.expires = Infinity
    if (row.status === 'pending_approval') {
      const expires = deadline(row, started)
      if (!(expires > Date.now())) {
        this.update({ view: 'expired', routeId })
        return
      }
      this.expires = expires
      this.detail = row
      this.update({
        view: 'detail', routeId, enabled,
        request: { ...summary(row), currentEmail: row.currentEmail, newEmail: row.newEmail },
        self: row.applicantId === this.reviewer, canApprove: eligible(row, this.reviewer),
        notice: previous && !matches(row, previous) ? 'changed' : undefined,
      })
    } else if (row.status === 'completed') {
      this.update({ view: 'completed', routeId, request: { ...summary(row), approvedBy: row.approvedBy, completedAt: row.completedAt } })
    } else {
      this.update({ view: row.status === 'pending_verification' ? 'not_found' : row.status, routeId })
    }
  }

  private async queue(seq: number, enabled: boolean, target?: string[]) {
    const result = await readQueue(this.api, target ?? this.history, () => seq === this.sequence)
    if (!result || seq !== this.sequence) return
    const { history, rows, next, reset } = result
    const previous = this.state.requests
    const hasMore = Boolean(next)
    const updated = previous && (changed(previous, rows) || hasMore !== this.state.hasMore)
    if (target || reset || !rows.length || history !== this.history) this.failedSwitch = undefined
    this.history = history
    this.next = next
    this.update({
      view: rows.length ? 'list' : 'empty', enabled, requests: rows, hasMore, hasPrevious: Boolean(history.length),
      focus: target ? {} : this.anchor,
      error: this.failedSwitch ? 'switch' : undefined,
      announcement: (this.state.announcement ?? 0) + (updated ? 1 : 0),
      notice: reset ? 'reset' : undefined,
    })
    this.anchor = undefined
  }

  switchBatch(direction: 'next' | 'previous' | 'retry') {
    const target = direction === 'retry' ? this.failedSwitch
      : direction === 'previous' ? (this.history.length ? this.history.slice(0, -1) : undefined)
      : this.next ? [...this.history, this.next] : undefined
    if (!this.state.routeId && target && Date.now() >= this.retryAt) return this.load(undefined, target)
  }

  // A previous write may need a readback after the reviewer has navigated.
  // Only its rate limit applies to the current route. Never publish the old
  // detail, its error state, or its completion into the new view.
  private async checkPrevious(id: string) {
    try {
      await bounded(this.api.adminRequest(id))
    } catch (error) {
      if (this.active && this.state.view !== 'forbidden') this.cooldown(error as Failure)
    }
  }

  async load(id?: string, target?: string[]) {
    if (!this.active || this.state.view === 'forbidden') return
    if (this.state.routeId !== id) this.changeRoute(id)
    if (this.writing || Date.now() < this.retryAt) {
      this.deferred = true
      this.patch({ busy: Boolean(this.writing) })
      return
    }
    this.deferred = false
    const seq = ++this.sequence
    this.pollAt = Date.now() + interval
    this.patch({ busy: true })
    try {
      if (this.verifyIdentity) {
        const verified = await bounded(this.checkIdentity())
        if (seq !== this.sequence) return
        if (!verified) { this.fail({ status: 403 }); return }
        this.verifyIdentity = false
        this.uncertain = undefined
      }
      if (this.pendingCheck && this.pendingCheck !== id) {
        const previous = this.pendingCheck
        this.pendingCheck = undefined
        void this.checkPrevious(previous)
      }
      const capability = await bounded(this.api.capability())
      if (seq !== this.sequence) return
      if (Date.now() < this.retryAt) { this.deferred = true; return }
      const { enabled } = capability.dataRequests.emailCorrection
      this.pollAt = Date.now() + interval
      if (id) {
        this.pendingCheck = undefined
        const started = Date.now()
        const row = await bounded(this.api.adminRequest(id))
        if (seq === this.sequence) this.accept(row, started, enabled)
      } else {
        await this.queue(seq, enabled, target)
      }
    } catch (error) {
      if (seq === this.sequence) this.fail(error as Failure, target)
      else if (this.active && (error as Failure).status === 429) this.cooldown(error as Failure)
    } finally {
      if (seq === this.sequence) this.patch({ busy: false })
    }
  }

  private expire() {
    const { routeId, requests, announcement, busy } = this.state
    if (this.detail && this.expires <= Date.now()) {
      this.detail = undefined
      this.expires = Infinity
      this.update({ view: this.writing ? 'checking' : 'expired', routeId, busy })
    }
    if (requests?.length) {
      const rows = requests.filter(row => row.deadline > Date.now())
      if (rows.length === requests.length) return
      if (!rows.length && !busy) this.deferred = true
      this.patch({ requests: rows, announcement: (announcement ?? 0) + 1, view: rows.length ? 'list' : 'loading' })
    }
  }

  wakeAt() {
    const { requests, busy, view } = this.state
    const poll = ['list', 'empty', 'detail', 'error', 'paused'].includes(view) ? this.pollAt : Infinity
    return Math.min(this.expires, ...(requests ?? []).map(row => row.deadline),
      busy || document.visibilityState !== 'visible' ? Infinity : Math.max(this.deferred ? 0 : poll, this.retryAt))
  }

  tick() {
    if (!this.active) return
    this.expire()
    if (document.visibilityState === 'visible' && this.wakeAt() <= Date.now()) void this.load(this.state.routeId)
  }

  async approve(displayed = this.state.request) {
    const previous = this.detail
    const { routeId, request, busy, enabled, error, canApprove } = this.state
    if (!this.active || busy || this.writing || error || !enabled || !canApprove || !previous
      || request !== displayed || previous.id !== routeId || Date.now() < this.retryAt) return
    this.expire()
    if (!this.detail) return
    const seq = ++this.sequence
    this.patch({ busy: true, approving: true })
    try {
      const capability = await bounded(this.api.capability())
      if (seq !== this.sequence) return
      if (Date.now() < this.retryAt) return
      const started = Date.now()
      this.pollAt = started + interval
      const row = await bounded(this.api.adminRequest(previous.id))
      if (seq !== this.sequence) return
      const available = capability.dataRequests.emailCorrection.enabled
      this.expire()
      if (!this.detail && row.status === 'pending_approval') return
      if (!available || !matches(row, previous) || !eligible(row, this.reviewer) || !(deadline(row, started) > Date.now())) {
        this.accept(row, started, available)
        return
      }
      if (Date.now() >= this.retryAt) await this.submit(row, seq)
    } catch (error) {
      if (seq === this.sequence) this.fail(error as Failure)
      else if (this.active && (error as Failure).status === 429) this.cooldown(error as Failure)
    } finally {
      if (seq === this.sequence) this.patch({ busy: false, approving: false })
    }
  }

  private async submit(row: EmailCorrectionRequest, seq: number) {
    const operation = new AbortController()
    this.writing = operation
    try {
      const receipt = await bounded(this.api.approve(row.id, { requestVersion: row.requestVersion }, operation.signal), operation)
      if (receipt.id !== row.id || receipt.applicantId !== row.applicantId || receipt.status !== 'completed'
        || receipt.requestVersion <= row.requestVersion || !receipt.approvedBy?.trim() || !receipt.completedAt) {
        throw new Error('Mismatched receipt')
      }
      if (seq === this.sequence) this.accept(receipt, Date.now(), true)
    } catch (reason) {
      if (this.writing !== operation) return
      const error = reason as Failure
      if ((error.status === 401 && !error.authRecovered) || error.status === 403 || error.status === 429) {
        if (seq === this.sequence || error.status === 401 || (error.status === 403 && error.code !== 'ACC_CORRECTION_DISABLED')) this.fail(error)
        else this.cooldown(error)
        return
      }
      if (seq === this.sequence) {
        this.detail = undefined
        this.expires = Infinity
        this.uncertain = { version: row.requestVersion, applicantId: row.applicantId }
        this.update({ view: 'checking', routeId: row.id, busy: true })
      }
      if (error.authRecovered) this.verifyIdentity = true
      this.pendingCheck = row.id
      this.cooldown(error)
      this.writing = undefined
      await this.load(this.state.routeId)
    } finally {
      if (this.writing === operation) {
        this.writing = undefined
        if (this.deferred) void this.load(this.state.routeId)
      }
    }
  }
}

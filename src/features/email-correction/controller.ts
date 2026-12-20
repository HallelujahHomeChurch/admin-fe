import type { createAccountDataRequestsClient, EmailCorrectionRequest } from '@hallelujahhomechurch/account-client'
import type { DataRequestsPageProps } from '../../pages/DataRequestsPage'
export type CorrectionClient = ReturnType<typeof createAccountDataRequestsClient>
type State = Omit<DataRequestsPageProps, 'locale' | 'onAction'> & { signInRequired?: boolean }
type Failure = { status?: number; code?: string; retryAfter?: string | null; authRecovered?: boolean }
export class AdminCorrectionController {
  private state: State = { view: 'loading' }
  private listeners = new Set<() => void>()
  private api: CorrectionClient
  private reviewer: string
  private request: EmailCorrectionRequest | null = null
  private cursor?: string
  private sequence = 0
  private active = true
  private writing = false
  private loading = false
  private retryAt = 0
  constructor(api: CorrectionClient, reviewer: string) { this.api = api; this.reviewer = reviewer }
  getSnapshot = () => this.state
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private patch(value: Partial<State>) { if (this.active) { this.state = { ...this.state, ...value }; this.listeners.forEach(listener => listener()) } }
  dispose() { this.active = false; ++this.sequence; this.request = null }
  private fail(error: unknown) {
    const e = error as Failure
    if (e.status === 429) { const delay = Number(e.retryAfter); this.retryAt = e.retryAfter && Number.isFinite(delay) ? Date.now() + Math.max(0, delay) * 1000 : Math.max(Date.now() + 30000, Date.parse(e.retryAfter ?? '') || 0); this.patch({ retryAt: this.retryAt }) }
    if (e.status === 401 || e.status === 403 && e.code !== 'ACC_CORRECTION_DISABLED') { this.request = null; this.patch({ view: 'forbidden', request: undefined, requests: [], error: undefined, signInRequired: e.status === 401 }); return }
    if (e.status === 404) { this.request = null; this.patch({ view: 'not_found', request: undefined }); return }
    if (e.code === 'ACC_CORRECTION_DISABLED') {
      this.request = null
      this.patch({ view: 'paused', enabled: false, request: undefined, requests: [], error: undefined })
      return
    }
    this.patch({ view: this.state.view === 'loading' ? 'error' : this.state.view, error: e.status === 409 ? 'conflict' : 'unavailable' })
  }
  private summary(row: EmailCorrectionRequest) { return { id: row.id, applicantId: row.applicantId ?? '', applicantName: row.applicantName ?? row.applicantId ?? '', currentEmail: row.currentEmail ?? '', newEmail: row.newEmail ?? '', verifiedAt: row.verifiedAt ?? '', expiresAt: row.expiresAt, approvedBy: row.approvedBy, completedAt: row.completedAt } }
  private accept(row: EmailCorrectionRequest) {
    if (this.request?.id === row.id && this.request.requestVersion > row.requestVersion) return
    this.request = row
    const view = row.status === 'pending_approval' ? 'detail' : row.status === 'pending_verification' ? 'not_found' : row.status
    this.patch({ view, request: this.summary(row), self: row.applicantId === this.reviewer, canApprove: row.allowedActions.includes('approve'), error: undefined })
  }
  async load(id?: string, more = false) {
    if (!this.active) { this.active = true; this.loading = false }
    if (this.loading || this.writing || Date.now() < this.retryAt) return
    this.loading = true
    const seq = ++this.sequence
    if (id !== this.request?.id && id) this.patch({ view: 'loading', request: undefined })
    if (this.state.view === 'error' || this.state.view === 'paused') this.patch({ view: 'loading', error: undefined })
    this.patch({ busy: true })
    try {
      const capability = await this.api.capability()
      if (seq !== this.sequence) return
      this.patch({ enabled: capability.dataRequests.emailCorrection.enabled })
      if (id) { const row = await this.api.adminRequest(id); if (seq === this.sequence) this.accept(row) }
      else {
        const result = await this.api.adminList({ limit: 20, ...(more && this.cursor ? { cursor: this.cursor } : {}) })
        if (seq !== this.sequence) return
        const rows = more ? [...(this.state.requests ?? []), ...result.items.map(row => this.summary(row))] : result.items.map(row => this.summary(row))
        const unique = [...new Map(rows.map(row => [row.id, row])).values()]
        this.request = null; this.cursor = result.nextCursor
        this.patch({ view: unique.length ? 'list' : 'empty', requests: unique, request: undefined, hasMore: Boolean(this.cursor), error: undefined })
      }
    } catch (error) { if (seq === this.sequence) this.fail(error) }
    finally { this.loading = false; if (seq === this.sequence) this.patch({ busy: false }) }
  }
  async approve() {
    const row = this.request
    if (this.writing || this.loading || !row || !this.state.enabled || this.state.error || row.applicantId === this.reviewer || !row.allowedActions.includes('approve') || row.status !== 'pending_approval' || Date.now() < this.retryAt) return
    this.writing = true; const seq = ++this.sequence; this.patch({ busy: true })
    try { const next = await this.api.approve(row.id, { requestVersion: row.requestVersion }); if (seq === this.sequence) this.accept(next) }
    catch (error) {
      if (seq !== this.sequence) return
      const e = error as Failure
      if (e.status === 401 && e.authRecovered || !e.status || e.status >= 500 || e.status === 409) {
        this.patch({ view: 'checking' })
        try { const next = await this.api.adminRequest(row.id); if (seq === this.sequence) { this.accept(next); if (next.status === 'pending_approval' && !e.authRecovered) this.fail(error) } }
        catch (readError) { if (seq === this.sequence) { this.patch({ view: 'detail' }); this.fail(readError) } }
      } else this.fail(error)
    } finally { this.writing = false; if (seq === this.sequence) this.patch({ busy: false }) }
  }
}

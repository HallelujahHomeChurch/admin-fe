import {
  OperationsApiError,
  type components,
  type operations,
  type createOperationsClient,
} from '@hallelujahhomechurch/operations-client'

type Schemas = components['schemas']
type OperationsClient = ReturnType<typeof createOperationsClient>

export type ChurchUnit = Schemas['OrgUnit'] & { updatedAt?: string }
export type ChurchUnitInput = Schemas['OrgUnitInput']
export type OrgUnitBatchInput = Schemas['OrgUnitBatchInput']
export type OrgUnitDependencies = Schemas['OrgUnitDependencies']
// Extend the published client until its generated resource schema includes vehicles.
type ResourceKind = Schemas['ResourceInput']['kind'] | 'vehicle'
export type OperationsResource = Omit<Schemas['Resource'], 'kind' | 'churchUnitId'> & { kind: ResourceKind; canManage?: boolean }
export type OperationsResourceInput = Omit<Schemas['ResourceInput'], 'kind' | 'churchUnitId'> & { kind: ResourceKind; initialBookingPolicy?: 'designated_vehicle' }
export type OperationOptions = Omit<Schemas['OperationOptions'], 'resources'> & { resources: OperationsResource[] }
export type AccountReference = Schemas['AccountReference']
export type Member = Schemas['Member']
export type MemberView = Schemas['MemberView'] & { isResponsible?: boolean }
export type MemberBatchInput = Schemas['MemberBatchInput']
export type MemberBatchResult = Schemas['MemberBatchResult']
export type EntitlementCode = Schemas['ManagedEntitlementBatchInput']['entitlementCode']
// Additive admission projection, compatible with the currently published SDK.
export type JoinCandidatePage = Schemas['JoinCandidatePage'] & { grantableEntitlementCodes?: EntitlementCode[] }
export type UnitMemberPage = Omit<Schemas['UnitMemberPage'], 'items'> & { items: MemberView[] }
export type ChurchMembership = Schemas['ChurchMembership']
export type OrgMembership = Schemas['OrgMembership']
export type OrgMembershipInput = Schemas['OrgMembershipInput']
export type UnitResponsibility = Schemas['UnitResponsibility']
export type UnitResponsibilityInput = Schemas['UnitResponsibilityInput']
export type EntitlementAssignment = Schemas['Entitlement']
export type EntitlementAssignmentInput = Schemas['EntitlementInput']
export type OrgRoleAssignment = Schemas['OrgRole']
export type OrgRoleAssignmentInput = Schemas['OrgRoleInput']
export type MembershipTransfer = Schemas['MembershipTransfer']
export type MembershipTransferInput = Schemas['MembershipTransferInput']
export type ResourceReservation = Schemas['ResourceReservation'] & { canReview?: boolean; hasConflict?: boolean; reviewExpired?: boolean; pendingReschedule?: { startsAt: string; endsAt: string } }
export type ApprovalMode = 'manual' | 'automatic'
export type BookingMember = { id: string; displayName: string }
export type BookingRosterResource = { id: string; name: string }
export type BookingRosterSummary = { id: string; name: string; version: number; memberCount: number }
export type BookingRosterPage = { items: BookingRosterSummary[]; resources: BookingRosterResource[] }
export type BookingRosterInput = { name: string; memberIds: string[]; resourceIds?: string[] }
export type BookingRoster = BookingRosterSummary & { memberIds: string[]; members: BookingMember[]; resourceIds: string[]; resources: BookingRosterResource[] }

// Extend the published SDK's authenticated transport for these additive producer routes.
const rosterPath = '/api/admin/operations/booking-rosters'
type RosterResult<T> = Promise<{ data?: T; error?: unknown; response: Response }>
type RosterTransport = {
  GET: {
    (route: typeof rosterPath, options: { signal?: AbortSignal }): RosterResult<BookingRosterPage>
    (route: `${typeof rosterPath}/{id}`, options: { params: { path: { id: string } }; signal?: AbortSignal }): RosterResult<BookingRoster>
    (route: `${typeof rosterPath}/candidates`, options: { params: { query: { q: string } }; signal?: AbortSignal }): RosterResult<{ items: BookingMember[] }>
  }
  POST(route: typeof rosterPath, options: { params: { header: { 'Idempotency-Key': string } }; body: BookingRosterInput }): RosterResult<BookingRoster>
  PUT(route: `${typeof rosterPath}/{id}`, options: { params: { path: { id: string }; header: { 'If-Match': string } }; body: BookingRosterInput }): RosterResult<BookingRoster>
}
export type BookingPolicy = { audience?: 'members' | 'designated' | 'everyone'; designatedMemberIds?: string[]; nonmemberLimit?: number }
export type ReservationSettings = Schemas['ReservationSettings'] & BookingPolicy & { approvalMode?: ApprovalMode; candidates?: BookingMember[]; designatedMembers?: BookingMember[]; bookingRosterIds?: string[]; bookingRosters?: BookingRosterResource[] }
type MaintenanceRecurrence = { recurrence?: '' | 'weekly' }
export type ResourceMaintenanceBlock = Schemas['ResourceMaintenanceBlock'] & MaintenanceRecurrence & { excludedDates?: string[] }
export type ResourceMaintenanceInput = Schemas['ResourceMaintenanceInput'] & MaintenanceRecurrence
export type Meeting = Schemas['Meeting']
export type MeetingDetail = Schemas['MeetingDetail']
export type MeetingBindingSummary = Meeting & { collectionIds?: string[] }
export type MeetingInput = Schemas['MeetingInput']
export type PublicMeeting = Schemas['PublicMeeting']
export type MeetingOccurrenceOverrideInput = Schemas['OccurrenceOverrideInput']
export type EntitlementBatchCandidateQuery = operations['listEntitlementBatchCandidates']['parameters']['query']
export type EntitlementBatchCandidatePage = Schemas['EntitlementBatchCandidatePage']
export type EntitlementBatchOptions = Schemas['EntitlementBatchOptions']
export type EntitlementBatchPreviewInput = Schemas['EntitlementBatchPreviewInput']
export type EntitlementBatch = Schemas['EntitlementBatch']
export type EntitlementBatchItemPage = Schemas['EntitlementBatchItemPage']
export type EntitlementBatchCode = Schemas['EntitlementBatchCode']
export type OperationsStatusAction = components['parameters']['StatusAction']

export function operationFailure(error: unknown): 'stale' | 'conflict' | 'failed' | 'reviewContact' {
  if (error instanceof OperationsApiError) {
    if (error.status === 428 && error.code === 'verified_review_contact_required') return 'reviewContact'
    if (error.status === 412) return 'stale'
    if (error.status === 409) return 'conflict'
  }
  return 'failed'
}

export class OperationsApi {
  private readonly client: OperationsClient

  constructor(client: OperationsClient) { this.client = client }

  getOperationOptions(domain: 'meetings' | 'resources' | 'reservations', signal?: AbortSignal) {
    return unwrap<OperationOptions>(this.client.raw.GET('/api/admin/operations/options/{domain}', {
      params: { path: { domain } }, signal,
    }))
  }

  listChurchUnits(params: { includeArchived?: boolean; signal?: AbortSignal } = {}) {
    return unwrap<ChurchUnit[]>(this.client.raw.GET('/api/admin/operations/org-units', {
      params: { query: { includeArchived: params.includeArchived } },
      signal: params.signal,
    }))
  }

  createChurchUnit(input: ChurchUnitInput, key: string) {
    return unwrap<ChurchUnit>(this.client.raw.POST('/api/admin/operations/org-units', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  createChurchUnitBatch(input: OrgUnitBatchInput, key: string) {
    return unwrap<ChurchUnit[]>(this.client.raw.POST('/api/admin/operations/org-units/batch', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  getChurchUnit(id: string, signal?: AbortSignal) {
    return unwrap<ChurchUnit>(this.client.raw.GET('/api/admin/operations/org-units/{id}', {
      params: { path: { id } }, signal,
    }))
  }

  updateChurchUnit(id: string, version: number, input: ChurchUnitInput) {
    return unwrap<ChurchUnit>(this.client.raw.PUT('/api/admin/operations/org-units/{id}', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } }, body: input,
    }))
  }

  setChurchUnitStatus(id: string, version: number, action: OperationsStatusAction) {
    return unwrap<ChurchUnit>(this.client.raw.POST('/api/admin/operations/org-units/{id}/{action}', {
      params: { path: { id, action }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  getChurchUnitDependencies(id: string, signal?: AbortSignal) {
    return unwrap<OrgUnitDependencies>(this.client.raw.GET('/api/admin/operations/org-units/{id}/dependencies', {
      params: { path: { id } }, signal,
    }))
  }

  deleteChurchUnit(id: string, version: number) {
    return unwrapEmpty(this.client.raw.DELETE('/api/admin/operations/org-units/{id}', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } }, body: { confirmId: id },
    }))
  }

  listChurchUnitMemberCandidates(id: string, q?: string, signal?: AbortSignal) {
    return unwrap<MemberView[]>(this.client.raw.GET('/api/admin/operations/org-units/{id}/member-candidates', {
      params: { path: { id }, query: { q, limit: 50 } }, signal,
    }))
  }

  listEffectiveVerifiedMemberAccountIDs(accountUserIds: string[], signal?: AbortSignal) {
    return unwrap<{ accountUserIds: string[] }>(this.client.raw.POST('/api/admin/operations/members/effective-verification', {
      body: { accountUserIds }, signal,
    }))
  }

  listChurchUnitAccountCandidates(id: string, q: string, page = 1, signal?: AbortSignal) {
    return unwrap<JoinCandidatePage>(this.client.raw.GET('/api/admin/operations/org-units/{id}/account-candidates', {
      params: { path: { id }, query: { q, page, limit: 20 } }, signal,
    }))
  }

  listCurrentUnitMembers(id: string, page = 1, q?: string, sort?: 'displayName' | 'email' | 'created', direction?: 'asc' | 'desc', signal?: AbortSignal, responsibilityOnly = false) {
    const query = { page, limit: 50, q, sort, direction, ...(responsibilityOnly ? { responsibilityOnly: true } : {}) }
    return unwrap<UnitMemberPage>(this.client.raw.GET('/api/admin/operations/org-units/{id}/members', {
      params: { path: { id }, query }, signal,
    }))
  }

  admitChurchUnitMembers(id: string, accountUserIds: string[], key: string, entitlementCodes?: EntitlementCode[]) {
    const body = { accountUserIds, ...(entitlementCodes?.length ? { entitlementCodes } : {}) }
    return unwrap<MemberBatchResult[]>(this.client.raw.POST('/api/admin/operations/org-units/{id}/members/batch', {
      params: { path: { id }, header: { 'Idempotency-Key': key } }, body,
    }))
  }

  listOperationsResources(params: { includeArchived?: boolean; signal?: AbortSignal } = {}) {
    return unwrap<OperationsResource[]>(this.client.raw.GET('/api/admin/operations/resources', {
      params: { query: { includeArchived: params.includeArchived } },
      signal: params.signal,
    }))
  }

  createOperationsResource(input: OperationsResourceInput, key: string) {
    return unwrap<OperationsResource>(this.client.raw.POST('/api/admin/operations/resources', {
      params: { header: { 'Idempotency-Key': key } }, body: input as Schemas['ResourceInput'],
    }))
  }

  getOperationsResource(id: string, signal?: AbortSignal) {
    return unwrap<OperationsResource>(this.client.raw.GET('/api/admin/operations/resources/{id}', {
      params: { path: { id } }, signal,
    }))
  }

  updateOperationsResource(id: string, version: number, input: OperationsResourceInput) {
    return unwrap<OperationsResource>(this.client.raw.PUT('/api/admin/operations/resources/{id}', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } }, body: input as Schemas['ResourceInput'],
    }))
  }

  setOperationsResourceStatus(id: string, version: number, action: OperationsStatusAction) {
    return unwrap<OperationsResource>(this.client.raw.POST('/api/admin/operations/resources/{id}/{action}', {
      params: { path: { id, action }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  listMeetings(params: { includeArchived?: boolean; signal?: AbortSignal } = {}) {
    return unwrap<Schemas['AdminMeetingList']>(this.client.raw.GET('/api/admin/operations/meetings', {
      params: { query: { includeArchived: params.includeArchived } },
      signal: params.signal,
    }))
  }

  async listMeetingBindingSummaries(signal?: AbortSignal): Promise<MeetingBindingSummary[]> {
    const items = await this.listMeetings({ includeArchived: true, signal })
    return items.map((item) => {
      // Old producers can omit bindings during the rollback window.
      const bindings: unknown = item.collectionIds
      return { ...item, collectionIds: Array.isArray(bindings) && bindings.every((id): id is string => typeof id === 'string' && id.length > 0) ? bindings : undefined }
    })
  }

  getMeeting(id: string, signal?: AbortSignal) {
    return unwrap<MeetingDetail>(this.client.raw.GET('/api/admin/operations/meetings/{id}', {
      params: { path: { id } }, signal,
    }))
  }

  createMeeting(input: MeetingInput, key: string) {
    return unwrap<Meeting>(this.client.raw.POST('/api/admin/operations/meetings', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  updateMeeting(id: string, version: number, input: MeetingInput) {
    return unwrap<Meeting>(this.client.raw.PUT('/api/admin/operations/meetings/{id}', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } }, body: input,
    }))
  }

  setMeetingStatus(id: string, version: number, action: OperationsStatusAction) {
    return unwrap<Meeting>(this.client.raw.POST('/api/admin/operations/meetings/{id}/{action}', {
      params: { path: { id, action }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  putMeetingOccurrenceOverride(id: string, date: string, version: number, input: MeetingOccurrenceOverrideInput) {
    return unwrap<Schemas['OccurrenceOverride']>(this.client.raw.PUT('/api/admin/operations/meetings/{id}/overrides/{date}', {
      params: { path: { id, date }, header: { 'If-Match': versionHeader(version) } }, body: input,
    }))
  }

  deleteMeetingOccurrenceOverride(id: string, date: string, version: number) {
    return unwrap<Meeting>(this.client.raw.DELETE('/api/admin/operations/meetings/{id}/overrides/{date}', {
      params: { path: { id, date }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  replaceMeetingCollectionBindings(id: string, version: number, collectionIds: string[]) {
    return unwrap<Meeting>(this.client.raw.PUT('/api/admin/operations/meetings/{id}/collections', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } }, body: { collectionIds },
    }))
  }

  resolveMembershipAccount(email: string, churchOrgUnitId: string, signal?: AbortSignal) {
    return unwrap<AccountReference>(this.client.raw.POST('/api/admin/operations/account-resolutions', {
      body: { email, churchOrgUnitId }, signal,
    }))
  }

  listMembers(params: { accountUserId?: string; memberId?: string; churchId?: string; orgUnitId?: string; status?: string; q?: string; page?: number; limit?: number; sort?: 'displayName' | 'email' | 'church' | 'status' | 'created'; direction?: 'asc' | 'desc'; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<MemberView[]>(this.client.raw.GET('/api/admin/operations/members', { params: { query }, signal }))
  }

  getMember(id: string, signal?: AbortSignal) {
    return unwrap<MemberView>(this.client.raw.GET('/api/admin/operations/members/{id}', {
      params: { path: { id } }, signal,
    }))
  }

  createMemberBatch(input: MemberBatchInput, key: string) {
    return unwrap<MemberBatchResult[]>(this.client.raw.POST('/api/admin/operations/members/batch', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  listMembershipRequests(params: { orgUnitId?: string; limit?: number; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<ChurchMembership[]>(this.client.raw.GET('/api/admin/operations/membership-requests', { params: { query }, signal }))
  }

  createMembershipRequest(email: string, churchOrgUnitId: string, requestedOrgUnitId: string, key: string) {
    return unwrap<MemberBatchResult[]>(this.client.raw.POST('/api/admin/operations/membership-requests', {
      params: { header: { 'Idempotency-Key': key } }, body: { email, churchOrgUnitId, requestedOrgUnitId },
    }))
  }

  listChurchMemberships(params: { memberId?: string; churchId?: string; status?: string; limit?: number; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<ChurchMembership[]>(this.client.raw.GET('/api/admin/operations/church-memberships', { params: { query }, signal }))
  }

  transitionChurchMembership(id: string, version: number, action: 'approve' | 'reject' | 'cancel') {
    return unwrap<ChurchMembership>(this.client.raw.POST('/api/admin/operations/church-memberships/{id}/{action}', {
      params: { path: { id, action }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  listMembershipTransfers(params: { memberId?: string; churchId?: string; limit?: number; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<MembershipTransfer[]>(this.client.raw.GET('/api/admin/operations/membership-transfers', { params: { query }, signal }))
  }

  createMembershipTransfer(input: MembershipTransferInput, key: string) {
    return unwrap<MembershipTransfer>(this.client.raw.POST('/api/admin/operations/membership-transfers', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  transitionMembershipTransfer(id: string, version: number, action: 'approve-source' | 'approve-target' | 'reject' | 'cancel' | 'complete') {
    return unwrap<MembershipTransfer>(this.client.raw.POST('/api/admin/operations/membership-transfers/{id}/{action}', {
      params: { path: { id, action }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  listOrgMemberships(params: { memberId?: string; orgUnitId?: string; limit?: number; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<OrgMembership[]>(this.client.raw.GET('/api/admin/operations/org-memberships', { params: { query }, signal }))
  }

  createOrgMembership(input: OrgMembershipInput, key: string) {
    return unwrap<OrgMembership>(this.client.raw.POST('/api/admin/operations/org-memberships', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  removeOrgMembership(id: string, version: number, endChurchMembership = false) {
    return unwrap<OrgMembership>(this.client.raw.DELETE('/api/admin/operations/org-memberships/{id}', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) }, query: { endChurchMembership } },
    }))
  }

  listUnitResponsibilities(params: { memberId?: string; orgUnitId?: string; status?: string; limit?: number; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<UnitResponsibility[]>(this.client.raw.GET('/api/admin/operations/unit-responsibilities', { params: { query }, signal }))
  }

  createUnitResponsibility(input: UnitResponsibilityInput, key: string) {
    return unwrap<UnitResponsibility>(this.client.raw.POST('/api/admin/operations/unit-responsibilities', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  revokeUnitResponsibility(id: string, version: number) {
    return unwrap<UnitResponsibility>(this.client.raw.DELETE('/api/admin/operations/unit-responsibilities/{id}', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  listEntitlementBatchCandidates(params: EntitlementBatchCandidateQuery & { signal?: AbortSignal }) {
    const { signal, ...query } = params
    return unwrap<EntitlementBatchCandidatePage>(this.client.raw.GET('/api/admin/operations/entitlement-batches/candidates', { params: { query }, signal }))
  }

  getEntitlementBatchOptions(signal?: AbortSignal) {
    return unwrap<EntitlementBatchOptions>(this.client.raw.GET('/api/admin/operations/entitlement-batches/options', { signal }))
  }

  previewEntitlementBatch(input: EntitlementBatchPreviewInput, key: string) {
    return unwrap<EntitlementBatch>(this.client.raw.POST('/api/admin/operations/entitlement-batches/previews', {
      body: input, params: { header: { 'Idempotency-Key': key } },
    }))
  }

  getEntitlementBatch(batchId: string, signal?: AbortSignal) {
    return unwrap<EntitlementBatch>(this.client.raw.GET('/api/admin/operations/entitlement-batches/{batchId}', {
      params: { path: { batchId } }, signal,
    }))
  }

  listEntitlementBatchItems(batchId: string, cursor?: string, signal?: AbortSignal) {
    return unwrap<EntitlementBatchItemPage>(this.client.raw.GET('/api/admin/operations/entitlement-batches/{batchId}/items', {
      params: { path: { batchId }, query: { cursor, limit: 50 } }, signal,
    }))
  }

  confirmEntitlementBatch(batchId: string, version: number, key: string) {
    return unwrap<EntitlementBatch>(this.client.raw.POST('/api/admin/operations/entitlement-batches/{batchId}/confirm', {
      body: { version }, params: { path: { batchId }, header: { 'Idempotency-Key': key } },
    }))
  }

  executeEntitlementBatch(batchId: string) {
    return unwrap<EntitlementBatch>(this.client.raw.POST('/api/admin/operations/entitlement-batches/{batchId}/execute', {
      params: { path: { batchId } },
    }))
  }

  listEntitlementAssignments(params: { memberId?: string; entitlementCode?: string; status?: string; limit?: number; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<EntitlementAssignment[]>(this.client.raw.GET('/api/admin/operations/entitlement-assignments', { params: { query }, signal }))
  }

  createEntitlementAssignment(input: EntitlementAssignmentInput, key: string) {
    return unwrap<EntitlementAssignment>(this.client.raw.POST('/api/admin/operations/entitlement-assignments', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  revokeEntitlementAssignment(id: string, version: number) {
    return unwrap<EntitlementAssignment>(this.client.raw.DELETE('/api/admin/operations/entitlement-assignments/{id}', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  listOrgRoleAssignments(params: { memberId?: string; orgUnitId?: string; role?: Schemas['OrgRoleName']; status?: string; limit?: number; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<OrgRoleAssignment[]>(this.client.raw.GET('/api/admin/operations/org-role-assignments', { params: { query }, signal }))
  }

  createOrgRoleAssignment(input: OrgRoleAssignmentInput, key: string) {
    return unwrap<OrgRoleAssignment>(this.client.raw.POST('/api/admin/operations/org-role-assignments', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  revokeOrgRoleAssignment(id: string, version: number) {
    return unwrap<OrgRoleAssignment>(this.client.raw.DELETE('/api/admin/operations/org-role-assignments/{id}', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  private get rosterTransport() { return this.client.raw as unknown as RosterTransport }

  listBookingRosters(signal?: AbortSignal) {
    return unwrap(this.rosterTransport.GET(rosterPath, { signal }))
  }

  getBookingRoster(id: string, signal?: AbortSignal) {
    return unwrap(this.rosterTransport.GET(`${rosterPath}/{id}`, { params: { path: { id } }, signal }))
  }

  async findBookingRosterMembers(q: string, signal?: AbortSignal) {
    const page = await unwrap(this.rosterTransport.GET(`${rosterPath}/candidates`, { params: { query: { q } }, signal }))
    return page.items
  }

  createBookingRoster(input: BookingRosterInput, key: string) {
    return unwrap(this.rosterTransport.POST(rosterPath, { params: { header: { 'Idempotency-Key': key } }, body: input }))
  }

  updateBookingRoster(id: string, version: number, input: BookingRosterInput) {
    return unwrap(this.rosterTransport.PUT(`${rosterPath}/{id}`, {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } }, body: input,
    }))
  }

  getResourceReservationSettings(resourceId: string, signal?: AbortSignal, candidateSearch?: string) {
    const params = { path: {resourceId}, ...(candidateSearch ? {query: {candidateSearch}} : {}) }
    return unwrap<ReservationSettings>(this.client.raw.GET('/api/admin/operations/resources/{resourceId}/reservation-settings', {
      params: params as {path: {resourceId: string}}, signal,
    }))
  }

  updateResourceReservationSettings(resourceId: string, version: number, enabled: boolean, approvalMode?: ApprovalMode, policy?: BookingPolicy) {
    const body = { enabled, ...(approvalMode ? {approvalMode} : {}), ...policy }
    return unwrap<ReservationSettings>(this.client.raw.PUT('/api/admin/operations/resources/{resourceId}/reservation-settings', {
      params: { path: { resourceId }, header: { 'If-Match': versionHeader(version) } }, body,
    }))
  }

  listResourceReservations(params: { resourceId?: string; status?: Schemas['ReservationStatus']; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<ResourceReservation[]>(this.client.raw.GET('/api/admin/operations/resource-reservations', { params: { query }, signal }))
  }

  getResourceReservation(reservationId: string, signal?: AbortSignal) {
    return unwrap<ResourceReservation>(this.client.raw.GET('/api/admin/operations/resource-reservations/{reservationId}', {
      params: { path: { reservationId } }, signal,
    }))
  }

  approveResourceReservation(reservationId: string, version: number) {
    return this.transitionResourceReservation(reservationId, version, 'approve')
  }

  rejectResourceReservation(reservationId: string, version: number) {
    return this.transitionResourceReservation(reservationId, version, 'reject')
  }

  cancelResourceReservation(reservationId: string, version: number) {
    return this.transitionResourceReservation(reservationId, version, 'cancel')
  }

  listResourceMaintenanceBlocks(resourceId?: string, signal?: AbortSignal) {
    return unwrap<ResourceMaintenanceBlock[]>(this.client.raw.GET('/api/admin/operations/resource-maintenance-blocks', {
      params: { query: { resourceId } }, signal,
    }))
  }

  createResourceMaintenanceBlock(input: ResourceMaintenanceInput, key: string) {
    return unwrap<ResourceMaintenanceBlock>(this.client.raw.POST('/api/admin/operations/resource-maintenance-blocks', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  getResourceMaintenanceBlock(blockId: string, signal?: AbortSignal) {
    return unwrap<ResourceMaintenanceBlock>(this.client.raw.GET('/api/admin/operations/resource-maintenance-blocks/{blockId}', {
      params: { path: { blockId } }, signal,
    }))
  }

  releaseMaintenanceOccurrence(blockId: string, version: number, date: string) {
    // This additive route uses the published client's authenticated transport.
    const path = '/api/admin/operations/resource-maintenance-blocks/{blockId}/exceptions'
    const options = { params: { path: { blockId }, header: { 'If-Match': versionHeader(version) } }, body: { date } }
    const post = this.client.raw.POST as unknown as (route: typeof path, input: typeof options) =>
      Promise<{ data?: ResourceMaintenanceBlock; error?: unknown; response: Response }>
    return unwrap(post(path, options))
  }

  cancelResourceMaintenanceBlock(blockId: string, version: number) {
    return unwrap<ResourceMaintenanceBlock>(this.client.raw.POST('/api/admin/operations/resource-maintenance-blocks/{blockId}/cancel', {
      params: { path: { blockId }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  private transitionResourceReservation(reservationId: string, version: number, action: 'approve' | 'reject' | 'cancel') {
    const path = `/api/admin/operations/resource-reservations/{reservationId}/${action}` as const
    return unwrap<ResourceReservation>(this.client.raw.POST(path, {
      params: { path: { reservationId }, header: { 'If-Match': versionHeader(version) } },
    }))
  }
}

function versionHeader(version: number) {
  return `"${version}"`
}

async function unwrap<T>(request: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const result = await request
  if (result.error !== undefined || !result.response.ok) throw await operationError(result.response, result.error)
  if (result.data === undefined) throw new OperationsApiError(result.response.status, 'invalid_response')
  return result.data
}

async function unwrapEmpty(request: Promise<{ data?: unknown; error?: unknown; response: Response }>): Promise<void> {
  const result = await request
  if (result.error !== undefined || !result.response.ok) throw await operationError(result.response, result.error)
}

async function operationError(response: Response, body: unknown) {
  let value = body
  if (value === undefined) {
    try { value = await response.clone().json() } catch { value = undefined }
  }
  const record = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
  const code = typeof record.error_code === 'string' && record.error_code ? record.error_code : typeof record.error === 'string' ? record.error : undefined
  return new OperationsApiError(response.status, code, typeof record.message === 'string' ? record.message : undefined)
}

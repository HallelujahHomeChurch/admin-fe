import {
  OperationsApiError,
  type components,
  type createOperationsClient,
} from '@hallelujahhomechurch/operations-client'

type Schemas = components['schemas']
type OperationsClient = ReturnType<typeof createOperationsClient>

export type ChurchUnit = Schemas['OrgUnit']
export type ChurchUnitInput = Schemas['OrgUnitInput']
export type OperationsResource = Schemas['Resource']
export type OperationsResourceInput = Schemas['ResourceInput']
export type OperationOptions = Schemas['OperationOptions']
export type Membership = Schemas['Membership']
export type MembershipInput = Schemas['MembershipInput']
export type MembershipQualification = Schemas['Qualification']
export type MembershipQualificationInput = Schemas['QualificationInput']
export type EntitlementAssignment = Schemas['Entitlement']
export type EntitlementAssignmentInput = Schemas['EntitlementInput']
export type OrgRoleAssignment = Schemas['OrgRole']
export type OrgRoleAssignmentInput = Schemas['OrgRoleInput']
export type ResourceReservation = Schemas['ResourceReservation']
export type ReservationSettings = Schemas['ReservationSettings']
export type ResourceMaintenanceBlock = Schemas['ResourceMaintenanceBlock']
export type ResourceMaintenanceInput = Schemas['ResourceMaintenanceInput']
export type Meeting = Schemas['Meeting']
export type MeetingDetail = Schemas['MeetingDetail']
export type MeetingInput = Schemas['MeetingInput']
export type PublicMeeting = Schemas['PublicMeeting']
export type MeetingOccurrenceOverrideInput = Schemas['OccurrenceOverrideInput']
export type OperationsStatusAction = components['parameters']['StatusAction']

export class OperationsApi {
  private readonly client: OperationsClient

  constructor(client: OperationsClient) { this.client = client }

  getOperationOptions(domain: 'meetings' | 'resources' | 'reservations', signal?: AbortSignal) {
    return unwrap<OperationOptions>(this.client.raw.GET('/api/admin/operations/options/{domain}', {
      params: { path: { domain } }, signal,
    }))
  }

  listChurchUnits(params: { includeArchived?: boolean; signal?: AbortSignal } = {}) {
    return unwrap<ChurchUnit[]>(this.client.raw.GET('/api/admin/operations/church-units', {
      params: { query: { includeArchived: params.includeArchived } },
      signal: params.signal,
    }))
  }

  createChurchUnit(input: ChurchUnitInput, key: string) {
    return unwrap<ChurchUnit>(this.client.raw.POST('/api/admin/operations/church-units', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  getChurchUnit(id: string, signal?: AbortSignal) {
    return unwrap<ChurchUnit>(this.client.raw.GET('/api/admin/operations/church-units/{id}', {
      params: { path: { id } }, signal,
    }))
  }

  updateChurchUnit(id: string, version: number, input: ChurchUnitInput) {
    return unwrap<ChurchUnit>(this.client.raw.PUT('/api/admin/operations/church-units/{id}', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } }, body: input,
    }))
  }

  setChurchUnitStatus(id: string, version: number, action: OperationsStatusAction) {
    return unwrap<ChurchUnit>(this.client.raw.POST('/api/admin/operations/church-units/{id}/{action}', {
      params: { path: { id, action }, header: { 'If-Match': versionHeader(version) } },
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
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  getOperationsResource(id: string, signal?: AbortSignal) {
    return unwrap<OperationsResource>(this.client.raw.GET('/api/admin/operations/resources/{id}', {
      params: { path: { id } }, signal,
    }))
  }

  updateOperationsResource(id: string, version: number, input: OperationsResourceInput) {
    return unwrap<OperationsResource>(this.client.raw.PUT('/api/admin/operations/resources/{id}', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } }, body: input,
    }))
  }

  setOperationsResourceStatus(id: string, version: number, action: OperationsStatusAction) {
    return unwrap<OperationsResource>(this.client.raw.POST('/api/admin/operations/resources/{id}/{action}', {
      params: { path: { id, action }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  listMeetings(params: { includeArchived?: boolean; signal?: AbortSignal } = {}) {
    return unwrap<Meeting[]>(this.client.raw.GET('/api/admin/operations/meetings', {
      params: { query: { includeArchived: params.includeArchived } },
      signal: params.signal,
    }))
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

  listMemberships(params: { userId?: string; orgUnitId?: string; status?: string; effectiveAt?: string; limit?: number; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<Membership[]>(this.client.raw.GET('/api/admin/operations/memberships', { params: { query }, signal }))
  }

  createMembership(input: MembershipInput, key: string) {
    return unwrap<Membership>(this.client.raw.POST('/api/admin/operations/memberships', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  transitionMembership(id: string, version: number, action: 'approve' | 'suspend' | 'depart' | 'reactivate') {
    return unwrap<Membership>(this.client.raw.POST('/api/admin/operations/memberships/{id}/{action}', {
      params: { path: { id, action }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  listMembershipQualifications(params: { userId?: string; status?: string; effectiveAt?: string; limit?: number; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<MembershipQualification[]>(this.client.raw.GET('/api/admin/operations/membership-qualifications', { params: { query }, signal }))
  }

  createMembershipQualification(input: MembershipQualificationInput, key: string) {
    return unwrap<MembershipQualification>(this.client.raw.POST('/api/admin/operations/membership-qualifications', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  transitionMembershipQualification(id: string, version: number, action: 'approve' | 'suspend' | 'revoke' | 'expire') {
    return unwrap<MembershipQualification>(this.client.raw.POST('/api/admin/operations/membership-qualifications/{id}/{action}', {
      params: { path: { id, action }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  listEntitlementAssignments(params: { subjectId?: string; entitlementCode?: string; status?: string; effectiveAt?: string; limit?: number; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<EntitlementAssignment[]>(this.client.raw.GET('/api/admin/operations/entitlement-assignments', { params: { query }, signal }))
  }

  createEntitlementAssignment(input: EntitlementAssignmentInput, key: string) {
    return unwrap<EntitlementAssignment>(this.client.raw.POST('/api/admin/operations/entitlement-assignments', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  revokeEntitlementAssignment(id: string, version: number) {
    return unwrap<EntitlementAssignment>(this.client.raw.POST('/api/admin/operations/entitlement-assignments/{id}/revoke', {
      params: { path: { id }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  listOrgRoleAssignments(params: { userId?: string; orgUnitId?: string; role?: string; status?: string; effectiveAt?: string; limit?: number; signal?: AbortSignal } = {}) {
    const { signal, ...query } = params
    return unwrap<OrgRoleAssignment[]>(this.client.raw.GET('/api/admin/operations/org-role-assignments', { params: { query }, signal }))
  }

  createOrgRoleAssignment(input: OrgRoleAssignmentInput, key: string) {
    return unwrap<OrgRoleAssignment>(this.client.raw.POST('/api/admin/operations/org-role-assignments', {
      params: { header: { 'Idempotency-Key': key } }, body: input,
    }))
  }

  revokeOrgRoleAssignment(assignmentId: string, version: number) {
    return unwrap<OrgRoleAssignment>(this.client.raw.POST('/api/admin/operations/org-role-assignments/{assignmentId}/revoke', {
      params: { path: { assignmentId }, header: { 'If-Match': versionHeader(version) } },
    }))
  }

  getResourceReservationSettings(resourceId: string, signal?: AbortSignal) {
    return unwrap<ReservationSettings>(this.client.raw.GET('/api/admin/operations/resources/{resourceId}/reservation-settings', {
      params: { path: { resourceId } }, signal,
    }))
  }

  updateResourceReservationSettings(resourceId: string, version: number, enabled: boolean) {
    return unwrap<ReservationSettings>(this.client.raw.PUT('/api/admin/operations/resources/{resourceId}/reservation-settings', {
      params: { path: { resourceId }, header: { 'If-Match': versionHeader(version) } }, body: { enabled },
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

async function operationError(response: Response, body: unknown) {
  let value = body
  if (value === undefined) {
    try { value = await response.clone().json() } catch { value = undefined }
  }
  const record = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
  const code = typeof record.error === 'string' ? record.error : typeof record.error_code === 'string' ? record.error_code : undefined
  return new OperationsApiError(response.status, code, typeof record.message === 'string' ? record.message : undefined)
}

import { hasPermission } from '../../../../lib/access-control'
import { canManageStructure, isDescendant } from '../../../../lib/membership-access'
import type { OperationsResource } from '../../../../lib/operations-api'
import { awaitsReview, reviewExpired } from '../../../../pages/operations/reservation-queue'
import type { Context, FieldSpec, Tool } from './types'

type RecordRef = { id: string; version: number }
type Choice = RecordRef & { label: string }
type Action = {
  summary: string[]
  scope: unknown[]
  submit: () => Promise<RecordRef>
}
type Operation<T extends Choice> = Pick<Tool, 'topic' | 'verb' | 'allowed' | 'label' | 'impact'> & {
  select: string
  renameMax?: number
  list: (ctx: Context, signal: AbortSignal) => Promise<T[]>
  review: (ctx: Context, row: T, signal: AbortSignal, name: string) => Promise<Action>
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('operations_review_unavailable')
}

function match(row: RecordRef, detail: RecordRef) {
  check(row.id === detail.id && row.version === detail.version)
}

function grants(ctx: Context) {
  return ctx.operationsAccess.status === 'available' ? ctx.operationsAccess.snapshot.orgRoles : []
}

function permitted(ctx: Context, permission: string, role: string, unit?: string) {
  return (
    hasPermission(ctx.profile, permission) ||
    grants(ctx).some((g) => g.role === role && (unit === undefined || g.orgUnit.id === unit))
  )
}

// Rebuild the authorized choices before resolving an ID. A field value alone never
// authorizes a detail lookup. Only the final reviewed snapshot can be submitted.
function operation<T extends Choice>(spec: Operation<T>): Tool {
  const { topic, verb, allowed, label, impact, renameMax } = spec
  const id = topic + '.' + verb
  async function choices(ctx: Context, signal: AbortSignal) {
    check(allowed(ctx))
    const rows = await spec.list(ctx, signal)
    check(new Set(rows.map((row) => row.id)).size === rows.length)
    check(rows.every((row) => row.id && Number.isSafeInteger(row.version) && row.version > 0))
    signal.throwIfAborted()
    return rows
  }
  return {
    id,
    topic,
    verb,
    label,
    impact,
    allowed,
    async fields(ctx, signal) {
      const options = (await choices(ctx, signal)).map((row) => ({
        value: row.id,
        label: row.label + ' · ' + row.id,
      }))
      const fields: FieldSpec[] = [{ key: 'target', label: spec.select, kind: 'select', options }]
      if (renameMax) fields.push({ key: 'name', label: '新名稱', max: renameMax })
      return fields
    },
    async prepare(ctx, values, signal) {
      const row = (await choices(ctx, signal)).find((item) => item.id === values.target)
      check(row)
      const name = values.name?.trim() ?? ''
      if (renameMax) check(name && name.length <= renameMax)
      const action = await spec.review(ctx, row, signal, name)
      signal.throwIfAborted()
      const summary = [row.label, '編號 ' + row.id, ...action.summary]
      return {
        summary,
        fingerprint: JSON.stringify([id, row.id, row.version, summary, action.scope]),
        async execute() {
          const result = await action.submit()
          check(result.id === row.id && Number.isSafeInteger(result.version) && result.version > row.version)
          return label + '已完成。'
        },
      }
    },
  }
}

const taipei = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  dateStyle: 'short',
  timeStyle: 'short',
})
function interval(slot: { startsAt: string; endsAt: string }) {
  check(Date.parse(slot.startsAt) < Date.parse(slot.endsAt))
  return taipei.formatRange(new Date(slot.startsAt), new Date(slot.endsAt)) + '（台灣時間）'
}

function booking(verb: 'approve' | 'reject') {
  const approve = verb === 'approve'
  const decision = approve ? '核准' : '駁回'
  return operation({
    topic: 'bookings',
    verb,
    label: decision + '預約申請',
    select: '待審預約（待辦前 25 筆）',
    impact: '只處理選取的預約或改期申請。駁回改期會保留原時段。',
    allowed: (ctx) => permitted(ctx, 'operations:reservations:approve', 'reservation_approver'),
    async list({ operationsApi, bookingKind }, signal) {
      const page = await operationsApi.getBookingQueue({ kind: bookingKind, view: 'attention', limit: 25, signal })
      return page.items
        .filter((row) => (!bookingKind || row.kind === bookingKind) && row.availableActions.includes(verb))
        .map((row) => ({
          ...row,
          id: row.reservationId,
          label: (row.kind === 'vehicle' ? '車輛 · ' : '場地 · ') + row.resourceName + ' · ' + interval(row),
        }))
    },
    async review({ operationsApi }, row, signal) {
      const item = await operationsApi.getResourceReservation(row.id, signal)
      match(row, item)
      check(item.resourceId === row.resourceId && item.status === row.status && item.canReview === true)
      check(item.availableActions === undefined || item.availableActions.includes(verb))
      check(awaitsReview(item) && !reviewExpired(item, Date.now()) && !(approve && item.hasConflict))
      const change = item.pendingReschedule
      check(
        Date.parse(item.startsAt) === Date.parse(row.startsAt) &&
          Date.parse(item.endsAt) === Date.parse(row.endsAt),
      )
      const expected = approve && change ? change : item
      return {
        summary: change
          ? [
              item.purpose,
              '申請改為 ' + interval(change),
              approve ? '核准改期，釋出原時段。' : '駁回改期，保留原時段。',
            ]
          : [item.purpose, decision + '此筆預約'],
        scope: [
          item.resourceId,
          item.status,
          item.startsAt,
          item.endsAt,
          change?.startsAt,
          change?.endsAt,
          item.reviewDeadline,
        ],
        async submit() {
          const result = await operationsApi[`${verb}ResourceReservation`](row.id, row.version)
          check(result.resourceId === row.resourceId && !result.pendingReschedule)
          check(result.status === (approve || change ? 'approved' : 'rejected'))
          check(
            Date.parse(result.startsAt) === Date.parse(expected.startsAt) &&
              Date.parse(result.endsAt) === Date.parse(expected.endsAt),
          )
          return result
        },
      }
    },
  })
}

function meeting(verb: 'enable' | 'disable') {
  const pause = verb === 'disable'
  const from = pause ? 'active' : 'paused'
  const canEdit = (ctx: Context, unit?: string) =>
    permitted(ctx, 'operations:meetings:write', 'meeting_manager', unit)
  return operation({
    topic: 'meetings',
    verb,
    label: pause ? '暫停聚會' : '恢復聚會',
    select: '聚會',
    impact: '異動整個聚會，包含後續排定的場次。單次異動請到聚會管理。',
    allowed: (ctx) => canEdit(ctx),
    async list(ctx, signal) {
      const items = await ctx.operationsApi.listMeetings({ includeArchived: false, signal })
      return items
        .filter((item) => item.status === from && item.churchUnitId && canEdit(ctx, item.churchUnitId))
        .map((item) => ({ ...item, label: item.name + ' · ' + item.key }))
    },
    async review({ operationsApi }, row, signal) {
      const detail = await operationsApi.getMeeting(row.id, signal)
      match(row, detail)
      check(detail.churchUnitId === row.churchUnitId && detail.status === from && detail.name === row.name)
      return {
        summary: [pause ? '進行中 → 暫停' : '已暫停 → 恢復'],
        scope: [detail.churchUnitId, detail.venueResourceId, detail.additionalVenueResourceIds, detail.status],
        async submit() {
          const result = await operationsApi.setMeetingStatus(row.id, row.version, pause ? 'pause' : 'resume')
          check(result.status === (pause ? 'paused' : 'active'))
          return result
        },
      }
    },
  })
}

function managesResource(ctx: Context, item: OperationsResource) {
  return (
    (item.status === 'active' || item.status === 'paused') &&
    (hasPermission(ctx.profile, 'operations:resources:write') || item.canManage === true)
  )
}

const resource = operation({
  topic: 'resources',
  verb: 'update',
  label: '更改場地或車輛名稱',
  select: '場地或車輛',
  renameMax: 200,
  impact: '更新資源顯示名稱，保留原有的預約設定。',
  allowed: (ctx) => permitted(ctx, 'operations:resources:write', 'resource_manager'),
  async list(ctx, signal) {
    const items = await ctx.operationsApi.listOperationsResources({ includeArchived: false, signal })
    return items
      .filter((item) => managesResource(ctx, item))
      .map((item) => ({ ...item, label: item.name + ' · ' + item.key }))
  },
  async review(ctx, row, signal, name) {
    const item = await ctx.operationsApi.getOperationsResource(row.id, signal)
    match(row, item)
    check(managesResource(ctx, item) && item.name === row.name && name !== item.name && item.status === row.status)
    const { key, description, kind, locationContentId, timezone, visibility } = item
    return {
      summary: ['改為「' + name + '」'],
      scope: [key, kind, locationContentId, timezone, visibility, item.status],
      async submit() {
        const result = await ctx.operationsApi.updateOperationsResource(row.id, row.version, {
          key,
          name,
          description,
          kind,
          locationContentId,
          timezone,
          visibility,
        })
        check(result.name === name)
        return result
      },
    }
  },
})

const roster = operation({
  topic: 'rosters',
  verb: 'update',
  label: '更改值班表名稱',
  select: '值班表',
  renameMax: 100,
  impact: '保留原本的成員和可預約資源。調整名單請到值班表管理。',
  allowed: (ctx) => hasPermission(ctx.profile, 'operations:resources:write'),
  async list({ operationsApi }, signal) {
    const page = await operationsApi.listBookingRosters(signal)
    return page.items.map((item) => ({ ...item, label: item.name }))
  },
  async review({ operationsApi }, row, signal, name) {
    const item = await operationsApi.getBookingRoster(row.id, signal)
    match(row, item)
    check(row.name === item.name && name !== item.name && item.memberIds.length === item.memberCount)
    const memberIds = [...item.memberIds]
    const resourceIds = [...item.resourceIds]
    return {
      summary: ['改為「' + name + '」', '保留 ' + memberIds.length + ' 位成員、' + resourceIds.length + ' 項資源'],
      scope: [[...memberIds].sort(), [...resourceIds].sort()],
      async submit() {
        const result = await operationsApi.updateBookingRoster(row.id, row.version, {
          name,
          memberIds,
          resourceIds,
        })
        check(
          result.name === name &&
            JSON.stringify([...result.memberIds].sort()) === JSON.stringify([...memberIds].sort()) &&
            JSON.stringify([...result.resourceIds].sort()) === JSON.stringify([...resourceIds].sort()),
        )
        return result
      },
    }
  },
})

const managesMemberships = (ctx: Context, church?: string) =>
  permitted(ctx, 'memberships:manage', 'church_membership_manager', church)

const unit = operation({
  topic: 'units',
  verb: 'update',
  label: '更改組織單位名稱',
  select: '組織單位',
  renameMax: 200,
  impact: '保留上層單位、成員和原有權限設定。',
  allowed: (ctx) => managesMemberships(ctx),
  async list(ctx, signal) {
    const units = await ctx.operationsApi.listChurchUnits({ includeArchived: false, signal })
    const facts = { grants: grants(ctx), responsibilities: [] }
    return units
      .filter(
        (item) =>
          item.status === 'active' &&
          canManageStructure(
            hasPermission(ctx.profile, '*'),
            hasPermission(ctx.profile, 'memberships:manage'),
            facts,
            item,
            units,
          ),
      )
      .map((item) => ({ ...item, label: item.name }))
  },
  async review({ operationsApi }, row, signal, name) {
    const item = await operationsApi.getChurchUnit(row.id, signal)
    match(row, item)
    check(
      item.status === 'active' &&
        item.name === row.name &&
        name !== item.name &&
        item.parentId === row.parentId &&
        item.kind === row.kind,
    )
    const { kind, email, description, parentId } = item
    return {
      summary: ['改為「' + name + '」'],
      scope: [kind, parentId],
      async submit() {
        const result = await operationsApi.updateChurchUnit(row.id, row.version, {
          kind,
          name,
          email,
          description,
          parentId,
        })
        check(result.name === name && result.parentId === parentId)
        return result
      },
    }
  },
})

function membership(verb: 'approve' | 'reject') {
  const approve = verb === 'approve'
  return operation({
    topic: 'members',
    verb,
    label: approve ? '核准入會申請' : '駁回入會申請',
    select: '待審入會申請（每次最多 100 筆）',
    impact: approve ? '核准後取得正式會籍，請先核對申請人與所屬單位。' : '只駁回選取的入會申請。',
    allowed: (ctx) => managesMemberships(ctx),
    async list(ctx, signal) {
      const units = await ctx.operationsApi.listChurchUnits({ includeArchived: false, signal })
      const churches = units.filter(
        (item) => item.status === 'active' && item.kind === 'church' && managesMemberships(ctx, item.id),
      )
      const scopes = hasPermission(ctx.profile, 'memberships:read') ? [undefined] : churches.map((item) => item.id)
      const requests = (
        await Promise.all(
          scopes.map((churchId) =>
            ctx.operationsApi.listChurchMemberships({ churchId, status: 'pending', limit: 100, signal }),
          ),
        )
      ).flat()
      return requests
        .flatMap((item) => {
          const church = churches.find((c) => c.id === item.churchOrgUnitId)
          if (item.status !== 'pending' || !church) return []
          const group = units.find((u) => u.id === item.requestedOrgUnitId && u.status === 'active')
          if (
            item.requestedOrgUnitId &&
            (!group || (group.id !== church.id && !isDescendant(group.id, church.id, units)))
          )
            return []
          const unitName = group && group.id !== church.id ? church.name + ' · ' + group.name : church.name
          const label = unitName + ' · 會員 ' + item.memberId.slice(-8)
          return [{ ...item, label, churchVersion: church.version, groupVersion: group?.version }]
        })
        .slice(0, 100)
    },
    async review({ operationsApi }, row, signal) {
      const member = await operationsApi.getMember(row.memberId, signal)
      const displayName = member.account?.displayName?.trim()
      check(member.id === row.memberId && displayName)
      return {
        summary: [
          '申請人（部分遮蔽） · ' + Array.from(displayName)[0] + '＊＊',
          '請核對申請編號、會員編號末碼與所屬單位。',
        ],
        scope: [
          row.churchOrgUnitId,
          row.churchVersion,
          row.requestedOrgUnitId,
          row.groupVersion,
          row.memberId,
          displayName,
        ],
        async submit() {
          const result = await operationsApi.transitionChurchMembership(row.id, row.version, verb)
          check(
            result.memberId === row.memberId &&
              result.churchOrgUnitId === row.churchOrgUnitId &&
              result.status === (approve ? 'active' : 'rejected'),
          )
          return result
        },
      }
    },
  })
}

export const operationsTools: Tool[] = [
  booking('approve'),
  booking('reject'),
  meeting('disable'),
  meeting('enable'),
  resource,
  roster,
  unit,
  membership('approve'),
  membership('reject'),
]

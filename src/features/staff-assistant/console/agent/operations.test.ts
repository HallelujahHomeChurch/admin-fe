import { describe, expect, it, vi } from 'vitest'
import { propose } from './core'
import { operationsTools } from './operations'
import type { Context } from './types'

const signal = new AbortController().signal
const tool = (id: string) => operationsTools.find((item) => item.id === id)!
const context = (operationsApi: object, permissions = ['*'], role = '') =>
  ({
    profile: { id: 'staff', permissions },
    operationsAccess: {
      status: 'available',
      snapshot: {
        version: 'scope-v1',
        responsibilities: [],
        orgRoles: role ? [{ role, orgUnit: { id: 'church' } }] : [],
      },
    },
    operationsApi,
  }) as unknown as Context
const target = { id: 'one', name: '測試', version: 7, status: 'active' }
const values = { target: 'one', name: '新名稱' }

describe('營運工具', () => {
  it('拒絕只有查閱權的使用者', () => {
    const ctx = context({}, [
      'operations:resources:read',
      'operations:meetings:read',
      'memberships:read',
      'operations:reservations:read',
    ])
    expect(operationsTools.filter((item) => item.allowed(ctx))).toEqual([])
  })

  it.each([
    ['disable', 'active', 'pause', 'paused'],
    ['enable', 'paused', 'resume', 'active'],
  ])('聚會 %s 只開放負責的教會，重查版本後指紋必須改變', async (verb, status, action, next) => {
    const transition = tool('meetings.' + verb)
    const meeting = { ...target, status, churchUnitId: 'church', venueResourceId: 'room', key: 'weekly' }
    const setMeetingStatus = vi.fn().mockResolvedValue({ ...meeting, version: 9, status: next })
    const ctx = context(
      {
        listMeetings: async () => [meeting, { ...meeting, churchUnitId: 'other', id: 'two' }],
        getMeeting: async () => ({ ...meeting }),
        setMeetingStatus,
      },
      [],
      'meeting_manager',
    )
    expect((await transition.fields(ctx, signal))[0].options?.map((item) => item.value)).toEqual(['one'])
    await expect(transition.prepare(ctx, { target: 'two' }, signal)).rejects.toThrow()
    const before = await transition.prepare(ctx, values, signal)
    meeting.version++
    const after = await transition.prepare(ctx, values, signal)
    expect(before.fingerprint).not.toEqual(after.fingerprint)
    expect(setMeetingStatus).not.toHaveBeenCalled()
    await after.execute!()
    expect(setMeetingStatus).toHaveBeenCalledWith('one', 8, action)
  })

  const slot = { startsAt: '2099-01-01T01:00:00Z', endsAt: '2099-01-01T02:00:00Z' }
  const row = {
    ...slot,
    resourceId: 'venue',
    reservationId: 'one',
    resourceName: '會堂',
    version: 7,
    status: 'requested',
    availableActions: ['approve', 'reject'],
  }
  it('不會以其他資源類型代替同工指定的場地', async () => {
    const ctx = context({ getBookingQueue: async () => ({ items: [{ ...row, kind: 'vehicle' }] }) })
    const fields = await tool('bookings.approve').fields({ ...ctx, bookingKind: 'venue' }, signal)
    expect(fields[0].options).toEqual([])
  })
  const reservation = { ...row, id: 'one', canReview: true, purpose: '測試用途' }
  it.each([
    { version: 8 },
    { resourceId: 'another' },
    { canReview: false },
    { availableActions: [] },
    { reviewExpired: true },
    { hasConflict: true },
    { status: 'rejected' },
  ])('預約重查阻擋無效操作 %o', async (patch) => {
    const ctx = context({
      getBookingQueue: async () => ({ items: [row] }),
      getResourceReservation: async () => ({ ...reservation, ...patch }),
    })
    await expect(tool('bookings.approve').prepare(ctx, values, signal)).rejects.toThrow()
  })

  it.each(['approve', 'reject'])('確認後只執行單筆預約 %s', async (decision) => {
    const save = vi
      .fn()
      .mockResolvedValue({ ...reservation, status: decision === 'approve' ? 'approved' : 'rejected', version: 8 })
    const ctx = context({
      getBookingQueue: async () => ({ items: [row] }),
      getResourceReservation: async () => reservation,
      [decision + 'ResourceReservation']: save,
    })
    const proposal = await tool('bookings.' + decision).prepare(ctx, values, signal)
    expect(proposal.summary.join(' ')).toContain('會堂')
    expect(save).not.toHaveBeenCalled()
    await proposal.execute!()
    expect(save).toHaveBeenCalledWith('one', 7)
  })

  it('拒絕改期保留原預約並顯示兩個時段', async () => {
    const existing = { ...reservation, status: 'approved' }
    const change = { startsAt: '2099-02-01T03:00:00Z', endsAt: '2099-02-01T04:00:00Z' }
    const save = vi.fn().mockResolvedValue({ ...existing, version: 8 })
    const ctx = context({
      getBookingQueue: async () => ({ items: [{ ...row, status: 'approved' }] }),
      getResourceReservation: async () => ({ ...existing, pendingReschedule: change }),
      rejectResourceReservation: save,
    })
    const review = await tool('bookings.reject').prepare(ctx, values, signal)
    expect(review.summary.join(' ')).toContain('保留原時段')
    await review.execute!()
    expect(save).toHaveBeenCalledWith('one', 7)
  })

  it.each(['scope', 'revoked', 'record'])('確認時阻擋變動的授權或聚會版本 %s', async (reason) => {
    const meeting = { ...target, churchUnitId: 'church', venueResourceId: 'room', key: 'weekly' }
    const save = vi.fn()
    const ctx = context(
      {
        listMeetings: async () => [meeting],
        getMeeting: async () => meeting,
        setMeetingStatus: save,
      },
      ['cms:staff-assistant:use'],
      'meeting_manager',
    )
    const profile = { ...ctx.profile!, is_active: true, is_email_verified: true }
    const fresh = structuredClone(ctx.operationsAccess)
    Object.assign(ctx, {
      profile,
      api: { me: async () => profile },
      getAccessToken: () => 'synthetic',
      loadOperationsAccess: async () => fresh,
      status: 'authenticated',
      authorizationStatus: 'available',
    })
    const pause = tool('meetings.disable')
    const review = await propose(ctx, pause, await pause.fields(ctx, signal), { target: 'one' }, signal)
    if (fresh.status !== 'available') throw new Error('missing fixture')
    if (reason === 'scope') fresh.snapshot.version = 'scope-v2'
    if (reason === 'revoked') fresh.snapshot.orgRoles = []
    if (reason === 'record') meeting.version++
    await expect(review.confirm!()).rejects.toThrow()
    expect(save).not.toHaveBeenCalled()
  })

  it('資源更名保留原本設定，拒絕沒有套用變更的回覆', async () => {
    const resource = {
      ...target,
      key: 'room',
      visibility: 'public',
      timezone: 'Asia/Taipei',
      kind: 'venue',
      canManage: true,
    }
    const save = vi.fn().mockResolvedValue({ ...resource, version: 8 })
    const ctx = context({
      listOperationsResources: async () => [resource],
      getOperationsResource: async () => resource,
      updateOperationsResource: save,
    })
    const proposal = await tool('resources.update').prepare(ctx, values, signal)
    await expect(proposal.execute!()).rejects.toThrow()
    expect(save).toHaveBeenCalledWith(
      'one',
      7,
      expect.objectContaining({ name: '新名稱', key: 'room', visibility: 'public' }),
    )
  })

  it('組織限定下層單位更名，保留上層及說明', async () => {
    const unit = { ...target, parentId: 'church', kind: 'family', description: '合成說明' }
    const updateChurchUnit = vi.fn().mockResolvedValue({ ...unit, version: 8, name: values.name })
    const ctx = context(
      {
        listChurchUnits: async () => [unit, { ...target, kind: 'church', id: 'church' }],
        getChurchUnit: async () => unit,
        updateChurchUnit,
      },
      [],
      'church_membership_manager',
    )
    const rename = tool('units.update')
    await expect(rename.prepare(ctx, { ...values, target: 'church' }, signal)).rejects.toThrow()
    await (
      await rename.prepare(ctx, values, signal)
    ).execute!()
    expect(updateChurchUnit).toHaveBeenCalledWith(
      'one',
      7,
      expect.objectContaining({ parentId: 'church', description: '合成說明' }),
    )
  })

  it('值班表更名不異動成員與資源', async () => {
    const roster = { ...target, memberIds: ['second', 'first'], resourceIds: ['room'], memberCount: 2 }
    const updateBookingRoster = vi.fn().mockResolvedValue({ ...roster, version: 8, name: values.name })
    const ctx = context({
      listBookingRosters: async () => ({ items: [roster] }),
      getBookingRoster: async () => roster,
      updateBookingRoster,
    })
    await (
      await tool('rosters.update').prepare(ctx, values, signal)
    ).execute!()
    expect(updateBookingRoster).toHaveBeenCalledWith('one', 7, {
      name: values.name,
      memberIds: ['second', 'first'],
      resourceIds: ['room'],
    })
  })

  it.each(['approve', 'reject'])('會籍 %s 限管理教會的待審申請，禁止跨教會', async (decision) => {
    const request = { ...target, churchOrgUnitId: 'church', status: 'pending', memberId: 'synthetic' }
    const transitionChurchMembership = vi
      .fn()
      .mockResolvedValue({ ...request, version: 8, status: decision === 'approve' ? 'active' : 'rejected' })
    const ctx = context(
      {
        listChurchUnits: async () => [
          { ...target, id: 'church', kind: 'church' },
          { ...target, id: 'unrelated', kind: 'family', parentId: 'other' },
        ],
        listChurchMemberships: async () => [
          request,
          { ...request, id: 'two', churchOrgUnitId: 'other' },
          { ...request, id: 'three', requestedOrgUnitId: 'unrelated' },
        ],
        getMember: async () => ({
          id: 'synthetic',
          account: { displayName: '測試會員', email: 'private@example.com' },
        }),
        transitionChurchMembership,
      },
      [],
      'church_membership_manager',
    )
    const review = tool('members.' + decision)
    await expect(review.prepare(ctx, { target: 'two' }, signal)).rejects.toThrow()
    await expect(review.prepare(ctx, { target: 'three' }, signal)).rejects.toThrow()
    const preview = await review.prepare(ctx, values, signal)
    expect(JSON.stringify(preview)).not.toContain('private@example.com')
    expect(preview.summary.join()).not.toContain('測試會員')
    expect(preview.summary.join()).not.toContain('synthetic')
    await preview.execute!()
    expect(transitionChurchMembership).toHaveBeenCalledWith('one', 7, decision)
  })
})

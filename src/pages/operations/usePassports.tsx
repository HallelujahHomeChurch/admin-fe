import type {useAuth} from '../../auth/auth-context'
import type {AnnualEvent} from './annual-deadlines'
import {useLayoutEffect, useEffectEvent, useRef, useState} from 'react'
import {Button} from '@hallelujahhomechurch/ui'
import {PassportDetail} from './PassportDetail'
import type {OfficeTable} from './office-rows'
import type {AdminApi} from '../../lib/api'
import {useStaffCopy} from '../../preferences/staff-copy'
import {registrationId} from './registration-receipts'
import {passportStatus, usePassportRows, type PassportStatus} from './passport-status'
import {useVisibleOffice} from './office-session'
import {passportNameParts, type PassportNameParts} from './passport-name'

export function overseasManagement(api: ReturnType<typeof useAuth>['api'], event: AnnualEvent) {
  if (!api || !('overseas' in api) || typeof api.overseas !== 'function' || !registrationId(event.authorityId) ||
      !(event.globalAdmin || (event.eventAdmin && registrationId(event.assignmentId)))) return
  const deadline = event.passportUntil && (!event.stayChangeUntil || Date.parse(event.passportUntil) > Date.parse(event.stayChangeUntil))
    ? event.passportUntil : event.stayChangeUntil
  return {api, event: event.eventId, version: event.eventVersion, assignment: event.globalAdmin ? undefined : event.assignmentId, deadline}
}

export type Person = {
  Group: string
  Entry: string
  Subject: string
  Revision: string
  Code: string
  Name: string
  EnglishName?: string
  NameParts?: PassportNameParts
  GroupLabel: string
  Status: PassportStatus
  Missing?: string[]
  PassportMode: 'booking' | 'event'
  PassportUntil: string
  Extended: boolean
  CanRead: boolean
  CanReadPhoto?: boolean
  CanExtend: boolean
}
export type PassportAccess = {
  api: Pick<AdminApi, 'overseas'>
  event: string
  version: string
  assignment?: string
  endsAt: string
}
const member = '00000000-0000-0000-0000-000000000000'
export const passportKey = (p: Person) => p.Entry + p.Subject

function summaries(result: unknown): Person[] {
  if (!Array.isArray(result)) throw Error()
  const seen = new Set<string>()
  return result.map((row: Person) => {
    if (
      (row.Group !== member && !registrationId(row.Group)) ||
      seen.has(passportKey(row)) ||
      (row.Group !== member && typeof row.GroupLabel !== 'string') ||
      !registrationId(row.Entry) ||
      !registrationId(row.Subject) ||
      typeof row.Code !== 'string' ||
      typeof row.Name !== 'string'
    )
      throw Error()
    seen.add(passportKey(row))
    const supported = row.PassportMode === 'booking' || row.PassportMode === 'event'
    const status = supported && Date.parse(row.PassportUntil) > 0 ? passportStatus(row.Status) : 'unverified'
    const verified =
      status !== 'unverified' && registrationId(row.Revision) && Number.isFinite(Date.parse(row.PassportUntil))
    const canRead = verified && row.CanRead === true
    return {
      ...row,
      Status: status,
      EnglishName: canRead && typeof row.EnglishName === 'string' ? row.EnglishName : undefined,
      NameParts: canRead ? passportNameParts(row.NameParts) : undefined,
      CanRead: canRead,
      CanReadPhoto: verified && row.CanReadPhoto === true,
      CanExtend: verified && row.CanExtend === true,
    }
  })
}

function guestIdentities(rows: Person[]) {
  return rows.filter(p => p.Group !== member).map(({Entry, Subject, Code, Name, GroupLabel}) =>
    ({Entry, Subject, Code, Name, GroupLabel}))
}

export function useAnnualRoster(access: PassportAccess | undefined, table: OfficeTable) {
  const tr = useStaffCopy()
  const visible = useVisibleOffice()
  const [loaded, show] = useState<Person[]>()
  const [attempt, retry] = useState(0)
  const [notice, tell] = useState('')
  const rows = usePassportRows(access ? (loaded ?? []) : [])
  const active = useRef<AbortController | null>(null)
  async function load(saved = false) {
    if (!access || !visible() || active.current) return
    const request = new AbortController()
    active.current = request
    const {api, event, version, assignment} = access
    tell('')
    try {
      const next = summaries(
        await api.overseas(
          {Action: 'passportList', Event: event, Version: version, Assignment: assignment},
          request.signal,
        ),
      )
      if (request.signal.aborted || !visible()) return
      show(next)
      if (saved) tell('已更新個人護照期限。')
      return guestIdentities(next)
    } catch {
      if (!request.signal.aborted)
        fail(saved ? '已儲存，請重新載入清單。' : '無法讀取護照資料，請重新載入清單。')
    } finally {
      if (active.current === request) active.current = null
    }
  }
  function fail(message: string) {
    show(undefined)
    tell(message)
  }
  const initial = useRef<ReturnType<typeof load> | null>(null)
  const start = useEffectEvent(() => {
    const pending = load()
    initial.current = pending
    void pending.finally(() => { if (initial.current === pending) initial.current = null })
  })
  const enabled = !!access
  // Silent renewals replace the table without remounting the annual desk.
  useLayoutEffect(() => {
    show(undefined)
    tell('')
    start()
    return () => {
      active.current?.abort()
      active.current = null
      initial.current = null
    }
  }, [enabled,table,attempt])
  const members = new Map(rows.filter((p) => p.Group === member).map((p) => [passportKey(p), p]))
  const groups = new Map(rows.filter((p) => p.Group !== member).map((p) => [passportKey(p), p]))
  function lookup(code: string) {
    const ref = table.participantRefs?.[code]
    return ref && members.get(ref.entryId + ref.subjectId)
  }
  const message = access && notice && (
    <p role="status">
      {tr(notice)}{' '}
      {!loaded && (
        <Button variant="ghost" onPress={() => retry(n => n + 1)}>
          {tr('重新載入')}
        </Button>
      )}
    </p>
  )
  function detail(p: Person | undefined, busy: (value: boolean) => void, passportTab = false) {
    return (
      access && (
        <>
          {message}
          {p && (
            <PassportDetail
              key={[access.event,access.version,access.assignment,access.endsAt,passportKey(p),p.Revision,p.CanRead].join('/')}
              passportTab={passportTab}
              {...access}
              p={p}
              busy={busy}
              fail={fail}
              reload={async () => { await load(true) }}
            />
          )}
        </>
      )
    )
  }
  // The same authorized response supplies roster identities. Trip edits do
  // not depend on the presence, validity or deadline of a passport.
  const identities = guestIdentities(rows)
  const readIdentities = () => initial.current ?? Promise.resolve(identities)
  return {groups, identities, readIdentities, attempt, lookup, detail, message, reload:()=>load(), loading: !!access && !loaded && !notice}
}

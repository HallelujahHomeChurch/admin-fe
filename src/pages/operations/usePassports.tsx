import {runAnnualRead} from './annual-read'
import type {useAuth} from '../../auth/auth-context'
import type {AnnualEvent} from './annual-deadlines'
import {useLayoutEffect, useEffectEvent, useRef, useState} from 'react'
import {Button} from '@hallelujahhomechurch/ui'
import {PassportDetail} from './PassportDetail'
import type {OfficeTable} from './office-rows'
import type {AdminApi} from '../../lib/api'
import {useStaffCopy} from '../../preferences/staff-copy'
import {registrationId} from './registration-receipts'
import {onlyPhotoMissing, passportStatus, usePassportRows, type PassportStatus} from './passport-status'
import {officeViewLimit,useVisibleOffice} from './office-session'
import {passportNameParts, type PassportNameParts} from './passport-name'

export function annualPassportAccess(api: ReturnType<typeof useAuth>['api'], event: AnnualEvent) {
  if (!api || !('overseas' in api) || typeof api.overseas !== 'function' || !registrationId(event.authorityId) ||
      !(event.globalAdmin || (event.eventAdmin && registrationId(event.assignmentId)))) return
  const deadline = event.passportUntil && (!event.stayChangeUntil || Date.parse(event.passportUntil) > Date.parse(event.stayChangeUntil))
    ? event.passportUntil : event.stayChangeUntil
  return {api, canViewOverseas:event.canViewOverseas===true, event: event.eventId, version: event.eventVersion, assignment: event.globalAdmin ? undefined : event.assignmentId, deadline}
}

export function overseasManagement(api: ReturnType<typeof useAuth>['api'], event: AnnualEvent, permissions: readonly string[] = []) {
  if (event.canViewOverseas!==true || !event.globalAdmin && !permissions.includes('operations:registrations:overseas-links')) return
  return annualPassportAccess(api, event)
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
  CanCreatePassport?: boolean
  CanAddPassportPhoto?: boolean
  CanCorrectPassport?: boolean
  CanKeepPhoto?: boolean
  PassportVersion?: string
  TicketProgress?: 'pending' | 'booking' | 'purchased'
  PhotoOnly?: boolean
  CareReview?: boolean
}
export type PassportAccess = {
  canViewOverseas?: boolean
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
    const purchased = verified && row.TicketProgress === 'purchased'
    const canCorrect = canRead && row.CanCorrectPassport === true && registrationId(row.PassportVersion)
    return {
      ...row,
      Status: status,
      EnglishName: canRead && typeof row.EnglishName === 'string' ? row.EnglishName : undefined,
      NameParts: canRead ? passportNameParts(row.NameParts) : undefined,
      CanRead: canRead,
      CanReadPhoto: verified && row.CanReadPhoto === true,
      CanExtend: verified && row.CanExtend === true,
      CanCorrectPassport: canCorrect,
      CanCreatePassport: purchased && row.CanCreatePassport === true && row.CanRead === false && (!row.PassportVersion || row.PassportVersion === member) &&
        (status === 'missing' || status === 'overdue') && !onlyPhotoMissing(row),
      CanAddPassportPhoto: purchased && canCorrect && row.CanAddPassportPhoto === true && !row.CanKeepPhoto && onlyPhotoMissing(row),
      CanKeepPhoto: canRead && row.CanKeepPhoto === true,
      PassportVersion: canRead && registrationId(row.PassportVersion) ? row.PassportVersion : undefined,
      PhotoOnly: verified && row.PhotoOnly === true && Array.isArray(row.Missing) && row.Missing.includes('passportPhoto'),
      CareReview: row.CareReview === true,
    }
  })
}

export function useAnnualRoster(access: PassportAccess | undefined, table: OfficeTable, keepVisible=false, revoked?:()=>void) {
  const tr = useStaffCopy()
  const visible = useVisibleOffice()
  const [loaded, show] = useState<{people:Person[];table:OfficeTable}>()
  const [pending,setPending] = useState(false)
  const [generation,advance] = useState(0)
  useLayoutEffect(()=>{
    if(!loaded||!keepVisible)return
    const timer=setTimeout(()=>show(undefined),Math.min(officeViewLimit,Date.parse(loaded.table.until)-Date.now()))
    return ()=>clearTimeout(timer)
  },[loaded,keepVisible])
  const [notice, tell] = useState('')
  const rows = usePassportRows(access ? (loaded?.people ?? []).filter(p=>p.Group===member||access.canViewOverseas===true) : [])
  const active = useRef<AbortController | null>(null)
  async function load(saved = false, corrected = false) {
    if (!access || !visible()) return
    active.current?.abort()
    setPending(true)
    const request = new AbortController()
    active.current = request
    const {api, event, version, assignment} = access
    tell('')
    try {
      const next = summaries(
        await runAnnualRead(request.signal,signal=>api.overseas(
          {Action: 'passportList', Event: event, Version: version, Assignment: assignment},signal,
        ),{valid:()=>visible()&&Date.parse(table.until)>Date.now()}),
      )
      if (request.signal.aborted || !visible()) return
      if(!(Date.parse(table.until)>Date.now()))return
      show({people:next,table})
      advance(n=>n+1)
      if (saved) tell(corrected ? '已更新護照資料。' : '已更新個人護照期限。')
    } catch (error) {
      if(request.signal.aborted)return
      if(error&&typeof error==='object'&&'status' in error&&(error.status===401||error.status===403))revoked?.()
      if (!request.signal.aborted)
        fail(saved ? '已儲存，請重新載入清單。' : '無法讀取護照資料，請重新載入清單。')
    } finally {
      if (active.current === request) {active.current = null;setPending(false)}
    }
  }
  function fail(message: string) {
    show(undefined)
    tell(message)
  }
  const start = useEffectEvent(() => {
    void load()
  })
  const enabled = !!access
  // Silent renewals replace the table without remounting the annual desk.
  useLayoutEffect(() => {
    if(!enabled||!keepVisible)show(undefined)
    setPending(false)
    tell('')
    start()
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [enabled,keepVisible,table,access?.api,access?.event,access?.version,access?.assignment,access?.canViewOverseas])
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
        <Button variant="ghost" onPress={() => void load()}>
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
              key={[access.event,access.version,access.assignment,access.endsAt,passportKey(p),p.Revision,p.PassportVersion,p.CanRead,p.CanCreatePassport,p.CanAddPassportPhoto,p.CanCorrectPassport].join('/')}
              generation={generation}
              passportTab={passportTab}
              {...access}
              p={p}
              busy={busy}
              fail={fail}
              reload={(corrected) => load(true, corrected)}
            />
          )}
        </>
      )
    )
  }
  // The same authorized response supplies roster identities. Trip edits do
  // not depend on the presence, validity or deadline of a passport.
  const identities = Array.from(groups.values(), ({Entry, Subject, Code, Name, GroupLabel}) =>
    ({Entry, Subject, Code, Name, GroupLabel}))
  return {groups, identities, lookup, detail, message, reload:()=>load(), complete:!access||loaded?.table===table&&!pending, loading: !!access && (pending||loaded?.table!==table&&!notice)}
}

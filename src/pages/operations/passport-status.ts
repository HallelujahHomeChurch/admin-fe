import {useEffect, useState} from 'react'

export const passportLabels = {
  provided: '已提供',
  missing: '待補件',
  photoPending: '待補照片',
  overdue: '已逾期',
  unverified: '無法核對',
} as const
export type PassportStatus = Exclude<keyof typeof passportLabels, 'photoPending'>

export function passportStatus(value?: string, provided?: boolean): PassportStatus {
  if (value && value !== 'photoPending' && Object.hasOwn(passportLabels, value)) return value as PassportStatus
  // Older group summaries prove receipt only, not the absence of an extension.
  return !value && provided ? 'provided' : 'unverified'
}

type PassportSummary = {Status?: string; Provided?: boolean; Missing?: string[]}

export function onlyPhotoMissing(person: PassportSummary) {
  return (person.Status === 'missing' || person.Status === 'overdue') &&
    Array.isArray(person.Missing) && person.Missing.length === 1 && person.Missing[0] === 'passportPhoto'
}

export function passportDisplay(person?: PassportSummary) {
  if (person?.Status === 'missing' && onlyPhotoMissing(person)) return 'photoPending'
  return passportStatus(person?.Status, person?.Provided)
}

// Only advance a known outstanding item. A fresh server read is required
// to clear an overdue state or to reflect a concurrent edit by another user.
export function usePassportRows<T extends {Status?: string; PassportUntil?: string}>(people: T[]) {
  const [now, tick] = useState(Date.now)
  let next = Infinity
  const rows = people.map(person => {
    if (person.Status !== 'missing' || !person.PassportUntil) return person
    const at = Date.parse(person.PassportUntil)
    if (at <= now) return {...person, Status: 'overdue' as const}
    if (at < next) next = at
    return person
  })
  useEffect(() => {
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => tick(Date.now()), Math.max(1, Math.min(next - Date.now(), 86400000)))
    return () => clearTimeout(timer)
  }, [next, now])
  return rows
}

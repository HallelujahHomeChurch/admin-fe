export const passportLabels = {
  provided: '已提供',
  missing: '待補件',
  overdue: '已逾期',
  unverified: '無法核對',
} as const
export type PassportStatus = keyof typeof passportLabels

export function passportStatus(value?: string, provided?: boolean): PassportStatus {
  if (value && Object.hasOwn(passportLabels, value)) return value as PassportStatus
  // Older group summaries prove receipt only, not the absence of an extension.
  return !value && provided ? 'provided' : 'unverified'
}

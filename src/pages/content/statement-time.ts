export function taipeiInput(value?: string | null) {
  if (!value || Number.isNaN(Date.parse(value))) return ''
  return new Date(Date.parse(value) + 8 * 60 * 60 * 1000).toISOString().slice(0, 19)
}
export function fromTaipeiInput(value: string): string | null {
  if (!value) return null
  const parsed = new Date(`${value}+08:00`)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}
export function validStatementWindow(start?: string | null, end?: string | null) {
  return (!start && !end) || Boolean(start && end && Date.parse(start) < Date.parse(end))
}

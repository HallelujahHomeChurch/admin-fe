// API intervals are half-open; the editor presents an inclusive Taipei end date.
export function taipeiInput(value?: string | null, end = false) {
  if (!value || Number.isNaN(Date.parse(value))) return ''
  return new Date(Date.parse(value) + 8 * 60 * 60 * 1000 - (end ? 1 : 0)).toISOString().slice(0, 10)
}
export function fromTaipeiInput(value: string | null, end = false): string | null {
  if (!value) return null
  const parsed = Date.parse(`${value}T00:00:00+08:00`)
  return Number.isNaN(parsed) ? null : new Date(parsed + (end ? 24 * 60 * 60 * 1000 : 0)).toISOString()
}
export function validStatementWindow(start?: string | null, end?: string | null) {
  return (!start && !end) || Boolean(start && end && Date.parse(start) < Date.parse(end))
}

export function newStatementDates(now = new Date()) {
  const displayDate = taipeiInput(now.toISOString())
  const endDate = taipeiInput(new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString())
  return { displayDate, popupStartsAt: fromTaipeiInput(displayDate), popupEndsAt: fromTaipeiInput(endDate, true) }
}

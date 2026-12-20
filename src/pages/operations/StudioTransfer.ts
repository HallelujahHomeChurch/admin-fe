import { copyForm, type Form } from './StudioForms'
import { eligible, type StudioApi } from './StudioApi'

const format = 'hhc-registration-questions-v1'
export function encodeTemplate(form: Form) {
  const data = JSON.stringify({ format, form: copyForm(form) })
  if (new TextEncoder().encode(data).length > 131072) throw Error()
  return data
}
export function decodeTemplate(data: string): Form {
  const decoded = JSON.parse(data)
  if (decoded?.format !== format) throw Error()
  return copyForm(decoded.form)
}
export function downloadTemplate(data: string) {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = '報名題目範本.json'
  try {
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export async function generalForm(api: StudioApi, source: Parameters<typeof eligible>[0]) {
  const { window, rows, globalAdmin } = await api.query({ eventId: source.eventId })
  const matched = rows.filter(row => row.eventId === source.eventId)
  const row = matched[0]
  if (!window || window.eventId !== source.eventId || window.eventVersion !== source.eventVersion ||
    window.paused || window.draft.annual !== false || !window.draft.form || globalAdmin === false ||
    matched.length !== 1 || !eligible(row) || !('annual' in row) || row.annual !== false ||
    row.authorityId !== source.authorityId || row.eventVersion !== source.eventVersion) throw Error()
  const original = window.draft.form
  return copyForm({ ID: original.ID, Pages: original.Pages.map(p => ({
    ...p, Questions: p.Questions.filter(q => q.Kind !== 'member'),
  })).filter(p => p.Questions.length > 0) })
}

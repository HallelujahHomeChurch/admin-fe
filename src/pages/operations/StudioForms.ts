import type { components } from '@hallelujahhomechurch/operations-client'
import { choice, formProblem, kinds, page, question } from './registration-program'
import { registrationId } from './registration-receipts'

export type Form = components['schemas']['RegistrationProgramForm']

export function builtin(name: '餐食' | '交通'): Form {
  const meals = name === '餐食'
  const options = (meals ? ['葷食', '素食', '不需要'] : ['需要接送', '自行前往'])
    .map(Label => ({ ID: crypto.randomUUID(), Label }))
  const first = { ...question(), Kind: 'single' as const, Options: options, Individual: true,
    Label: meals ? '請選擇餐點' : '請選擇交通方式', Required: true }
  const extra = { ...question(), Individual: true, Label: meals ? '其他餐食需求' : '上車地點',
    When: meals ? [] : [{ Parent: first.ID, Option: options[0].ID }] }
  return { ID: crypto.randomUUID(), Pages: [{ ...page(), Title: name + '安排', Questions: [first, extra] }] }
}

export function checkForm(form: Form) {
  const ids = new Set<string>()
  function add(id: string) {
    if (!registrationId(id) || ids.has(id)) throw Error()
    ids.add(id)
  }
  add(form.ID)
  if (!form.Pages.length || formProblem(form.Pages)) throw Error()
  for (const p of form.Pages) {
    add(p.ID)
    if (p.Title.length > 160) throw Error()
    for (const q of p.Questions) {
      add(q.ID)
      if (typeof q.Kind !== 'string' || q.Label.length > 500 || (q.Options?.length ?? 0) > 100 ||
        q.Options?.some(o => o.Label.length > 200) || choice(q.Kind) !== !!q.Options?.length ||
        (q.When?.length ?? 0) > 20 || (q.Individual !== undefined && typeof q.Individual !== 'boolean') ||
        (q.Required !== undefined && typeof q.Required !== 'boolean') || q.Kind === 'member' || !Object.hasOwn(kinds, q.Kind) || q.Field) throw Error()
      q.Options?.forEach(o => add(o.ID))
    }
  }
}

// Copy only the definition. Rebuild all references so a source edit cannot change this form.
export function copyForm(source: Form): Form {
  checkForm(source)
  const ids = new Map<string, string>()
  function fresh(id: string) {
    if (!ids.has(id)) ids.set(id, crypto.randomUUID())
    return ids.get(id)!
  }
  return { ID: fresh(source.ID), Pages: source.Pages.map(p => ({
    Title: p.Title, ID: fresh(p.ID), Questions: p.Questions.map(q => ({
      Label: q.Label, Kind: q.Kind, Required: q.Required, Individual: q.Individual, ID: fresh(q.ID),
      Options: q.Options?.map(o => ({ Label: o.Label, ID: fresh(o.ID) })),
      When: q.When?.map(c => ({ Parent: fresh(c.Parent), Option: fresh(c.Option) })),
    })),
  })) }
}

// Compare logical fields, ignoring Go's omitted empty slices and explicit false defaults.
function fields(form: Form) {
  return form.Pages.flatMap((p, i) => p.Questions.map((q, j) => ({
    id: q.ID,
    summary: JSON.stringify([i, p.ID, p.Title, j, q.Label, q.Kind, !!q.Individual, !!q.Required,
      q.Options?.map(o => [o.ID, o.Label]) ?? [], q.When?.map(c => [c.Parent, c.Option]) ?? []]),
  })))
}

export function differences(before: Form | undefined, after: Form) {
  const previous = new Map((before ? fields(before) : []).map(f => [f.id, f.summary]))
  let added = 0, changed = 0
  for (const { id, summary } of fields(after)) {
    if (!previous.has(id)) added++
    else if (previous.get(id) !== summary) changed++
    previous.delete(id)
  }
  return { added, changed, removed: previous.size }
}

export function matches(before: Form | undefined, after: Form | undefined) {
  if (!before || !after || before.ID !== after.ID) return false
  const { added, changed, removed } = differences(before, after)
  return !added && !changed && !removed
}

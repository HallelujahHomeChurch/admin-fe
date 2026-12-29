export const annualNameKey = (value: string) => value.normalize('NFKC').replace(/\s+/g, '').toLowerCase()

// Build before filtering or paging. Never use this display key as an identity.
export function uniqueAnnualNames(names: Iterable<string>) {
  const counts = new Map<string, number>()
  for (const value of names) {
    const name = annualNameKey(value)
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return (value: string) => counts.get(annualNameKey(value)) === 1
}

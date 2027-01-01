// Presentation only: retain the entered flight and never use this for record identity.
export function flightDesignator(value: string): string | undefined {
  const normalized = value.normalize('NFKC').toUpperCase();
  const matches = [...normalized.matchAll(/(?<![A-Z0-9])([A-Z][A-Z0-9]|[0-9][A-Z])\s*(\d{1,4}[A-Z]?)(?![A-Z0-9])/g)];
  if (matches.length !== 1) return;
  const match = matches[0];
  // A second bare number after an alternative separator also represents an ambiguous flight.
  if (/^\s*(?:[/／,，、+＋&＆]|或(?:是)?|\bOR\b)\s*\d/.test(normalized.slice((match.index ?? 0) + match[0].length))) return;
  return match[1] + match[2];
}

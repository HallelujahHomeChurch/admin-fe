// Presentation only: retain the entered flight and never use this for record identity.
export function flightDesignator(value: string): string | undefined {
  const normalized = value.normalize('NFKC').toUpperCase().trim();
  // Match Operations' AirlineName boundary and exclude every other decimal number.
  const match = normalized.match(/^(?:[^\p{Nd}]*[^A-Z0-9\p{Nd}])?([A-Z][A-Z0-9]|[0-9][A-Z])[ \t\r\n\f]*([0-9]{1,4}[A-Z]?)(?:[^A-Z0-9\p{Nd}][^\p{Nd}]*)?$/u);
  return match ? match[1] + match[2] : undefined;
}

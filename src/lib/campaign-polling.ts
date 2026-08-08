export function campaignPollDelay(attempt: number) {
  if (attempt < 3) return 4_000
  if (attempt < 6) return 8_000
  return 15_000
}

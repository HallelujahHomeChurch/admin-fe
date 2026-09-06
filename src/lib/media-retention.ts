export function remainingRetention(item: { createdAt: string; retentionExempt: boolean }, days: number, now: number): number | 'permanent' | 'expired' | 'lessThanDay' | 'unknown' {
  if (item.retentionExempt) return 'permanent'
  const remaining = Date.parse(item.createdAt) + days * 86_400_000 - now
  if (!Number.isFinite(remaining)) return 'unknown'
  if (remaining <= 0) return 'expired'
  if (remaining < 86_400_000) return 'lessThanDay'
  return Math.ceil(remaining / 86_400_000)
}

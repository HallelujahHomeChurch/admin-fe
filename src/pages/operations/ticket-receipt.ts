import type { Registration } from './annual-registration'
import type { Leg } from './itinerary'

export type Direction = Leg['direction'] | 'both'
export type Receipt = {
  kind: 'purchase' | 'fill' | 'replace'
  payer: string
  date: string
  platform?: string
  order?: string
  original?: string
  amount: number
  lines: { subjectId: string; leg: Direction; amount: number }[]
}

export function missingFares(p?: Registration): Direction[] {
  if (
    !p ||
    p.mode !== 'office' ||
    p.paymentRestricted ||
    p.restriction ||
    (p.hasDraft && !p.emptyDraft) ||
    !(p.canEdit || p.canCorrectLeg)
  )
    return []
  const open = p.legs.filter((l) => l.office && !l.selfArranged && !l.payer)
  return p.sharedPurchase && open.length === 2 ? ['both'] : open.map((l) => l.direction)
}
export function receiptLeg(p: Registration, ref: string): Direction | undefined {
  const legs = p.legs.filter((l) => p.sharedRefs?.[l.direction] === ref)
  return legs.length === 2 ? 'both' : legs[0]?.direction
}

export function allocateFare(n: number, input: number, total: boolean, overrides: Record<number, number>) {
  const fixed = Object.values(overrides)
  const rest = n - fixed.length
  const remaining = input - fixed.reduce((a, b) => a + b, 0)
  let extra = rest ? remaining % rest : 0
  const amounts = Array.from(
    { length: n },
    (_, i) => overrides[i] ?? (total ? Math.floor(remaining / rest) + (extra-- > 0 ? 1 : 0) : input),
  )
  const amount = amounts.reduce((a, b) => a + b, 0)
  const valid =
    amounts.every((v) => Number.isSafeInteger(v) && v > 0) &&
    amount <= 99999999 &&
    (!total || amount === input)
  return { amounts, amount, valid }
}

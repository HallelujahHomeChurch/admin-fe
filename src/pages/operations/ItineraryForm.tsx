import { useState } from 'react'
import { Button, Checkbox, Field, Input } from '@hallelujahhomechurch/ui'
import { PlaneLanding, PlaneTakeoff } from 'lucide-react'
import { useStaffCopy } from '../../preferences/staff-copy'
import type { GroupFlight } from './ticket-flight'
import type { Change, Leg, Traveler } from './itinerary'
import { identifier, platformName } from './ticket-draft'
import { today } from './fees/statement'
import { TicketLegFields, TicketPlatform } from './TicketSelectors'

type Props = {
  people: Traveler[]
  groups: GroupFlight[]
  save: (people: Change[]) => void
  cancel: () => void
  busy: boolean
}

const directions = ['out', 'back'] as const

function initialLeg(direction: Leg['direction'], old?: Leg): Leg {
  return {
    direction,
    date: old?.date ?? '',
    time: old?.time ?? '',
    zone: old?.zone ?? 'Asia/Taipei',
    route: old?.route ?? '',
    flight: old?.flight ?? '',
    platform: old?.platform ?? '',
    purchaseDate: old?.purchaseDate ?? '',
  }
}

export function ItineraryForm({ people, groups, save, cancel, busy }: Props) {
  const tr = useStaffCopy()
  const [error, fail] = useState('')
  const batch = people.length > 1
  const allowed = directions.filter((d) => !batch || people.every((p) => !p[d]))
  const [selected, setSelected] = useState<Leg['direction'][]>(() => allowed.slice(0, 1))
  const [legs, setLegs] = useState<Record<Leg['direction'], Leg>>(() => ({
    out: initialLeg('out', batch ? undefined : people[0].legs?.find((l) => l.direction === 'out')),
    back: initialLeg('back', batch ? undefined : people[0].legs?.find((l) => l.direction === 'back')),
  }))
  const [appliedGroups, setAppliedGroups] = useState<Partial<Record<Leg['direction'], string>>>({})
  const [refs, setRefs] = useState<Record<string, { bookingCode: string; ticketNumber: string }>>(
    () => {
      const map: Record<string, { bookingCode: string; ticketNumber: string }> = {}
      for (const d of directions) {
        people.forEach((p, i) => {
          const old = batch ? undefined : p.legs?.find((l) => l.direction === d)
          map[`${d}-${i}`] = {
            bookingCode: old?.bookingCode ?? '',
            ticketNumber: old?.ticketNumber ?? '',
          }
        })
      }
      return map
    },
  )

  const active = allowed.filter((d) => selected.includes(d))

  function updateLeg(d: Leg['direction'], patch: Partial<Leg>) {
    fail('')
    setLegs((prev) => ({ ...prev, [d]: { ...prev[d], ...patch } }))
  }

  function updateRef(
    d: Leg['direction'],
    index: number,
    patch: Partial<{ bookingCode: string; ticketNumber: string }>,
  ) {
    fail('')
    const key = `${d}-${index}`
    setRefs((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }))
  }

  return (
    <div className="annual-flight-manager">
      <form
        className="ticket-dialog-form flight-editor"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          if (!active.length || busy) return
          for (const d of active) {
            const current = legs[d]
            if (current.platform && !platformName.test(current.platform)) {
              return fail('購票平台名稱須以文字或數字開頭，最多 48 字，請檢查特殊符號。')
            }
            if (
              people.some((_, i) => {
                const entry = refs[`${d}-${i}`]
                return (
                  (entry.bookingCode && !identifier.test(entry.bookingCode.trim())) ||
                  (entry.ticketNumber && !identifier.test(entry.ticketNumber.trim()))
                )
              })
            ) {
              return fail('請核對訂位代號及電子票號格式。')
            }
            try {
              if (!current.zone.includes('/')) throw Error()
              new Intl.DateTimeFormat('en', { timeZone: current.zone })
            } catch {
              return fail('請填寫正確時區，例如 Asia/Taipei。')
            }
          }
          save(
            people.map(({ entryId, subjectId, revision }, i) => ({
              entryId,
              subjectId,
              revision,
              legs: active.map((direction) => {
                const current = legs[direction]
                const entry = refs[`${direction}-${i}`]
                return {
                  direction,
                  date: current.date.trim(),
                  time: current.time.trim(),
                  zone: current.zone.trim(),
                  route: current.route.trim(),
                  flight: current.flight.trim(),
                  bookingCode: entry.bookingCode.trim() || undefined,
                  ticketNumber: entry.ticketNumber.trim() || undefined,
                  platform: current.platform?.trim() || undefined,
                  purchaseDate: current.purchaseDate?.trim() || undefined,
                }
              }),
            })),
          )
        }}
      >
        <p className="ticket-batch-people">{people.map((p) => `${p.name} · ${p.code}`).join('、')}</p>
        <div className="ticket-leg-cards">
          {allowed.map((d) => {
            const checked = active.includes(d)
            const Icon = d === 'out' ? PlaneTakeoff : PlaneLanding
            return (
              <section key={d} className="ticket-leg-card">
                <header className="ticket-leg-card-header">
                  <label className="ticket-leg-toggle">
                    <Checkbox
                      checked={checked}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked ? [...selected, d] : selected.filter((v) => v !== d),
                        )
                      }
                    />
                    <Icon size={16} aria-hidden />
                    <strong>{tr(d === 'out' ? '去程' : '回程')}</strong>
                  </label>
                </header>
                {checked && (
                  <fieldset disabled={busy} className="ticket-leg-card-body">
                    <TicketLegFields
                      direction={d}
                      leg={legs[d]}
                      groups={groups}
                      disabled={busy}
                      showBookingRefs={false}
                      appliedGroupId={appliedGroups[d]}
                      onApplyGroup={(g) => setAppliedGroups((prev) => ({ ...prev, [d]: g.id }))}
                      onChange={(patch) => updateLeg(d, patch)}
                    />
                    <div className="ticket-purchase-grid">
                      <label className="ticket-native-field">
                        <span>{tr('購票日期')}</span>
                        <Input
                          type="date"
                          max={today()}
                          value={legs[d].purchaseDate ?? ''}
                          onChange={(e) => updateLeg(d, { purchaseDate: e.target.value })}
                        />
                      </label>
                      <TicketPlatform
                        disabled={busy}
                        value={legs[d].platform}
                        change={(platform) => updateLeg(d, { platform })}
                      />
                    </div>
                    <div className="ticket-batch-refs">
                      {people.map((p, i) => (
                        <fieldset className="ticket-batch-ref-row" key={p.subjectId}>
                          <legend>
                            {p.name} · {p.code}
                          </legend>
                          <Field
                            name={`${d}booking${i}`}
                            label={tr('航空公司訂位代號（PNR）')}
                            maxLength={64}
                            value={refs[`${d}-${i}`]?.bookingCode ?? ''}
                            onChange={(bookingCode) => updateRef(d, i, { bookingCode })}
                          />
                          <Field
                            name={`${d}ticket${i}`}
                            label={tr('電子機票編號')}
                            maxLength={64}
                            value={refs[`${d}-${i}`]?.ticketNumber ?? ''}
                            onChange={(ticketNumber) => updateRef(d, i, { ticketNumber })}
                          />
                        </fieldset>
                      ))}
                    </div>
                  </fieldset>
                )}
              </section>
            )
          })}
        </div>
        {error && (
          <p className="ticket-validation-error" role="alert">
            {tr(error)}
          </p>
        )}
        <footer className="ticket-batch-footer">
          <Button type="button" variant="ghost" isDisabled={busy} onPress={cancel}>
            {tr('取消')}
          </Button>
          <Button type="submit" isDisabled={busy || !active.length}>
            {tr('儲存')}
          </Button>
        </footer>
      </form>
    </div>
  )
}

import { useState } from 'react'
import { Button, Checkbox, Field, Input } from '@hallelujahhomechurch/ui'
import { PlaneLanding, PlaneTakeoff } from 'lucide-react'
import { useStaffCopy } from '../../preferences/staff-copy'
import {presetLeg,type GroupFlight} from './ticket-flight'
import { cleanLeg, commonDirections, journeyIssue, legIssue, type Change, type Leg, type Traveler } from './itinerary'
import { today } from './fees/statement'
import { TicketLegFields, TicketPlatform } from './TicketSelectors'

type Props = {
  stale?: boolean
  people: Traveler[]
  groups: GroupFlight[]
  samePurchase?: boolean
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

export function ItineraryForm({ stale, people, groups, samePurchase, save, cancel, busy }: Props) {
  const tr = useStaffCopy()
  const [error, fail] = useState('')
  const batch = people.length > 1
  const presets = people.some(p => p.mode === 'overseas') ? [] : groups
  const allowed = batch ? commonDirections(people) : directions
  const [selected, setSelected] = useState<Leg['direction'][]>(() => allowed.slice(0, 1))
  const [legs, setLegs] = useState<Record<Leg['direction'], Leg>>(() => ({
    out: initialLeg('out', (batch ? undefined : people[0].legs?.find((l) => l.direction === 'out')) ?? presetLeg('out',presets,people)),
    back: initialLeg('back', (batch ? undefined : people[0].legs?.find((l) => l.direction === 'back')) ?? presetLeg('back',presets,people)),
  }))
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
          if (stale || !active.length || busy) return
          const changes = people.map(({ entryId, subjectId, revision }, i) => ({
            entryId, subjectId, revision,
            legs: active.map(d => cleanLeg({ ...legs[d], ...refs[`${d}-${i}`] })),
          }))
          for (const [i, change] of changes.entries()) {
            for (const leg of change.legs) {
              const issue = legIssue(leg, i)
              if (!issue) continue
              e.currentTarget.querySelector<HTMLElement>(`[name="${issue.field}"]`)?.focus()
              return fail(tr(leg.direction === 'out' ? '去程' : '回程') + ' · ' + tr(issue.message))
            }
            const issue = journeyIssue(change.legs, people[i].legs)
            if (issue) {
              e.currentTarget.querySelector<HTMLElement>('[name="'+issue.direction+'Time"]')?.focus()
              return fail(people[i].code+' · '+tr(issue.direction==='out'?'去程':'回程')+' · '+tr(issue.message))
            }
          }
          const [out, back] = changes[0].legs
          if (samePurchase && back) {
            if (out.purchaseDate !== back.purchaseDate)
              return fail(tr('批次登記的去回程購票日期須相同。若分開購買，請分航段登記。'))
            if (out.platform !== back.platform)
              return fail(tr('批次登記的去回程購票平台須相同。若分開購買，請分航段登記。'))
          }
          save(changes)
        }}
      >
        <p className="ticket-batch-people">{people.map((p) => `${p.name} · ${p.code}`).join('、')}</p>
        {!allowed.length && <p role="alert">{tr('沒有共同缺少的航段，請將缺去程與缺回程的人分批登記。')}</p>}
        {samePurchase && <p>{tr('批次只登記行程，不入帳。分開購買請分兩次登記。')}</p>}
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
                      onChange={(e) => {
                        fail('')
                        setSelected(
                          e.target.checked ? [...selected, d] : selected.filter((v) => v !== d),
                        )
                      }}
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
                      groups={presets}
                      disabled={busy}
                      showBookingRefs={false}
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
                        name={d + 'Platform'}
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
            {error}
          </p>
        )}
        <footer className="ticket-batch-footer">
          <Button type="button" variant="ghost" isDisabled={busy} onPress={cancel}>
            {tr('取消')}
          </Button>
          <Button type="submit" isDisabled={stale || busy || !active.length}>
            {tr('儲存')}
          </Button>
        </footer>
      </form>
    </div>
  )
}

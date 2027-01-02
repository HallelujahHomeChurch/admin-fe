import {useBatchReceipt,type Billing,type FareDraft} from './useBatchReceipt'
import type {Receipt} from './ticket-receipt'
import { useState,useImperativeHandle,type Ref } from 'react'
import { Button, Checkbox, Field, Input } from '@hallelujahhomechurch/ui'
import { PlaneLanding, PlaneTakeoff } from 'lucide-react'
import { useStaffCopy } from '../../preferences/staff-copy'
import {presetLeg,type GroupFlight} from './ticket-flight'
import { cleanLeg, commonDirections, journeyIssue, legIssue, type Change, type Leg, type Traveler } from './itinerary'
import { today } from './fees/statement'
import { RoundTripRefs, TicketLegFields, TicketPlatform } from './TicketSelectors'

export type BatchDraft={
  selected:Leg['direction'][];legs:Record<Leg['direction'],Leg>
  refs:Record<string,{bookingCode?:string;ticketNumber:string}>;commonCode:string;fare:FareDraft
}
type Props = {
  capture?:Ref<BatchDraft>
  resume?:BatchDraft
  stale?: boolean
  people: Traveler[]
  groups: GroupFlight[]
  samePurchase?: boolean
  billing?:Billing
  save: (people: Change[],receipt?:Receipt) => void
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

export function ItineraryForm({ capture,resume,stale, people, groups, samePurchase, billing, save, cancel, busy }: Props) {
  const tr = useStaffCopy()
  const [error, fail] = useState('')
  const bill=useBatchReceipt(billing,resume?.fare)
  const batch = people.length > 1
  const presets = people.some(p => p.mode === 'overseas') ? [] : groups
  const allowed = batch ? commonDirections(people) : directions
  const [selected, setSelected] = useState<Leg['direction'][]>(() => resume?.selected ?? (billing?[...allowed]:allowed.slice(0, 1)))
  const [legs, setLegs] = useState<Record<Leg['direction'], Leg>>(() => resume?.legs ?? ({
    out: initialLeg('out', (batch ? undefined : people[0].legs?.find((l) => l.direction === 'out')) ?? presetLeg('out',presets,people)),
    back: initialLeg('back', (batch ? undefined : people[0].legs?.find((l) => l.direction === 'back')) ?? presetLeg('back',presets,people)),
  }))
  const [refs, setRefs] = useState<Record<string, { bookingCode?: string; ticketNumber: string }>>(
    () => {
      if(resume)return resume.refs
      const map: Record<string, { bookingCode?: string; ticketNumber: string }> = {}
      for (const d of directions) {
        people.forEach((p, i) => {
          const old = batch ? undefined : p.legs?.find((l) => l.direction === d)
          map[`${d}-${i}`] = {
            bookingCode: old?.bookingCode,
            ticketNumber: old?.ticketNumber ?? '',
          }
        })
      }
      return map
    },
  )

  const [commonCode,setCommonCode]=useState(resume?.commonCode??'')
  useImperativeHandle(capture,()=>({selected,legs,refs,commonCode,fare:bill.draft}))
  const active = allowed.filter((d) => selected.includes(d))

  function updateLeg(d: Leg['direction'], patch: Partial<Leg>) {
    fail('')
    setLegs(prev=>samePurchase&&('purchaseDate' in patch||'platform' in patch)
      ?{out:{...prev.out,...patch},back:{...prev.back,...patch}}
      :{ ...prev, [d]: { ...prev[d], ...patch } })
  }

  function updateRef(
    d: Leg['direction'],
    index: number,
    patch: Partial<{ bookingCode?: string; ticketNumber: string }>,
  ) {
    fail('')
    const key = `${d}-${index}`
    setRefs((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }))
  }

  return (
    <div className="annual-flight-manager">
      <form
        className="ticket-dialog-form ticket-batch-form"
        autoComplete="off"
        onChange={()=>fail('')}
        onSubmit={(e) => {
          e.preventDefault()
          if (stale || (!bill.existing&&!active.length) || busy || bill.incompatible || bill.unchanged) return
          if(bill.error)return fail(bill.error)
          const receipt=bill.receipt(active.length===2?'both':active[0])
          if(bill.existing){
            save(people.map(({entryId,subjectId,revision})=>({entryId,subjectId,revision,legs:[]})),receipt)
            return
          }
          const changes = people.map(({ entryId, subjectId, revision }, i) => ({
            entryId, subjectId, revision,
            legs: active.map(d => cleanLeg({ ...legs[d], ...(billing?{platform:bill.platform,purchaseDate:bill.date}:{}), ...refs[`${d}-${i}`],bookingCode:refs[d+'-'+i].bookingCode??commonCode })),
          }))
          const tickets=new Map<string,number>()
          for (const [i, change] of changes.entries()) {
            for (const leg of change.legs) {
              const number=leg.ticketNumber?.toUpperCase()
              if(number&&billing){
                if(tickets.has(number)&&tickets.get(number)!==i){
                  e.currentTarget.querySelector<HTMLInputElement>('[name="'+leg.direction+'ticket'+i+'"]')?.focus()
                  return fail(tr('不同乘客的電子票號重複，請核對。'))
                }
                tickets.set(number,i)
              }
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
          if(receipt)save(changes,receipt)
          else save(changes)
        }}
      >
        <details className="ticket-batch-people"><summary>{tr('查看已選')} · {tr('{0} 人',people.length)}</summary>
          {people.map(p=><div key={p.subjectId}>{p.name} · {p.code}</div>)}</details>
        {!bill.existing&&<>
        {!allowed.length && <p role="alert">{tr('沒有共同缺少的航段，請將缺去程與缺回程的人分批登記。')}</p>}
        <div className="ticket-leg-cards" data-pair={active.length===2}>
          {allowed.map((d) => {
            const checked = active.includes(d)
            const Icon = d === 'out' ? PlaneTakeoff : PlaneLanding
            return (
              <section key={d} className="ticket-leg-card">
                <header className="ticket-leg-card-header">
                  <label className="ticket-leg-toggle">
                    <Checkbox
                      disabled={busy} checked={checked}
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
                    {batch&&!legs[d].flight&&people.some(p=>p.plannedFlight?.[d+'Flight'])&&<p className="ticket-split-summary">{tr('已有不同安排，請選擇共同航班。')}</p>}
                    <TicketLegFields
                      direction={d}
                      leg={legs[d]}
                      groups={presets}
                      disabled={busy}
                      showBookingRefs={false}
                      onChange={(patch) => updateLeg(d, patch)}
                    />
                    {!samePurchase&&<div className="ticket-purchase-grid">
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
                    </div>}
                  </fieldset>
                )}
              </section>
            )
          })}
        </div>
        {samePurchase&&!billing&&active.length>0&&<div className="ticket-purchase-grid">
          <label className="ticket-native-field">
            <span>{tr('購票日期')}</span>
            <Input type="date" max={today()} disabled={busy} value={legs[active[0]].purchaseDate??''}
              onChange={e=>updateLeg(active[0],{purchaseDate:e.target.value})}/>
          </label>
          <TicketPlatform disabled={busy} value={legs[active[0]].platform} change={platform=>updateLeg(active[0],{platform})}/>
          {batch&&<Field label={tr('共用訂位代號（PNR）')} value={commonCode} maxLength={64} isDisabled={busy} onChange={setCommonCode}/>}
        </div>}
        {billing&&<Field label={tr('共用訂位代號（PNR）')} value={commonCode} maxLength={64} isDisabled={busy} onChange={setCommonCode}/>}
        </>}
        {billing&&<fieldset className="receipt-details" disabled={busy}>{bill.details}</fieldset>}
        {(bill.existing||active.length>0)&&<div className="ticket-batch-refs">
          {people.map((p,i)=><fieldset disabled={busy} className="ticket-batch-ref-row" key={p.entryId+p.subjectId}>
            <legend>{p.name} · {p.code}</legend>
            {billing&&bill.line(i)}
            {!bill.existing&&billing&&active.length===2?<RoundTripRefs index={String(i)}
              legs={active.map(d=>({...legs[d],...refs[d+'-'+i],bookingCode:refs[d+'-'+i].bookingCode??commonCode}))}
              change={changed=>setRefs(prev=>{
                const next={...prev}
                for(const l of changed){
                  const k=l.direction+'-'+i
                  next[k]={bookingCode:l.bookingCode===commonCode?undefined:l.bookingCode,ticketNumber:l.ticketNumber??''}
                }
                return next
              })}/>:!bill.existing&&active.map(d=><div key={d} className="batch-direction">
              <Field name={d+'booking'+i} label={tr(d==='out'?'去程':'回程')+' · '+tr('訂位代號（PNR）')}
                maxLength={64} value={refs[d+'-'+i].bookingCode??commonCode}
                onChange={bookingCode=>updateRef(d,i,{bookingCode})}/>
              <Field name={d+'ticket'+i} label={tr(d==='out'?'去程':'回程')+' · '+tr('電子機票編號')}
                maxLength={64} value={refs[d+'-'+i].ticketNumber}
                onChange={ticketNumber=>updateRef(d,i,{ticketNumber})}/>
            </div>)}
          </fieldset>)}
        </div>}
        <footer className="ticket-batch-footer">
        {error && (
          <p className="ticket-validation-error" role="alert">
            {error}
          </p>
        )}
          {bill.summary}
          <Button type="button" variant="ghost" isDisabled={busy} onPress={cancel}>
            {tr('取消')}
          </Button>
          <Button type="submit" isDisabled={stale || busy || bill.incompatible || bill.unchanged || (!bill.existing&&!active.length)}>
            {tr(billing?.kind==='replace'?'儲存整筆更正':bill.existing?'補登並入帳':bill.paid?'登記並入帳':billing?'儲存行程':'儲存')}
          </Button>
        </footer>
      </form>
    </div>
  )
}

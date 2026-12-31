import { AlertDialog, Button, Checkbox, Field, Input, Modal } from '@hallelujahhomechurch/ui'
import { PlaneLanding, PlaneTakeoff, X } from 'lucide-react'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { StatusBadge } from '../../components/StatusBadge'
import { useStaffCopy } from '../../preferences/staff-copy'
import {
  methods,
  type RecordedLeg,
  type Registration,
  type Save,
  type TicketForm,
} from './annual-registration'
import { today } from './fees/statement'
import { cleanLeg, journeyIssue, legIssue, type Leg } from './itinerary'
import { identifier } from './ticket-draft'
import { CopyField } from './PassportNameRows'
import { registrationFailureStatus } from './registration-receipts'
import { useSettingsRequest } from './settings-busy'
import { Airline } from './TicketFlights'
import {presetLeg,sameFlight,type GroupFlight} from './ticket-flight'
import {
  formatPayerLabel,
  resolvePayerMode,
  RoundTripRefs,
  TicketLegFields,
  TicketPayerField,
  TicketPlatform,
  type PayerMode,
} from './TicketSelectors'

const directions = ['out', 'back'] as const
const labels = { out: '去程', back: '回程' } as const

function validAmount(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= 999999999
}

function blank(direction: Leg['direction']): Leg {
  return { direction, flight: '', date: '', time: '', route: '', zone: 'Asia/Taipei' }
}

function inputLeg(l: RecordedLeg): Leg {
  const { direction, flight, date, time, route, zone, platform, purchaseDate, bookingCode, ticketNumber } = l
  return { direction, flight, date, time, route, zone, platform, purchaseDate, bookingCode, ticketNumber, selfArranged: l.selfArranged }
}

function initialForm(person: Registration, groups:GroupFlight[], direction?: Leg['direction']): TicketForm {
  if (!direction && person.draft?.legs?.length) return person.draft
  if (person.canEdit && !person.canAddLeg || ((person.canEdit || person.canCorrectLeg) && direction && person[direction])) {
    const first = person.legs.find((l) => l.direction === direction) ?? person.legs[0]
    return {
      legs: (person.sharedPurchase ? person.legs : [first]).map(inputLeg),
      amount: first.amount,
      order: first.order,
      payer: first.payer,
      oneWay: !person.canCorrectLeg && !person.canAddLeg && person.legs.length === 1,
    }
  }
  return { legs: directions.filter((d) => !person[d]).map(d=>presetLeg(d,groups,[person])??blank(d)) }
}

export type TicketWork = {
  revision: string
  form: TicketForm
  payerMode: PayerMode
  saved?: TicketForm
  pending?: TicketForm
  retry?: { id: string; form: TicketForm }
  field: number
}

type Props = {
  startDirection?: Leg['direction']
  nextLeg?: (saved:Registration,direction:Leg['direction'])=>Promise<void>
  latestRevision?:string|null
  resume?: TicketWork
  capture?: Ref<() => TicketWork | undefined>
  person: Registration
  groups: GroupFlight[]
  title: string
  english: string
  save: Save
  close: () => void
  reload: () => Promise<void>
  payers?: Map<string, string>
  payerPanel?: (use: (code: string) => void) => ReactNode
}

export function TicketRegistrationDialog({
  resume, capture, latestRevision, nextLeg, startDirection,
  person,
  groups,
  title,
  english,
  save,
  close,
  reload,
  payers,
  payerPanel,
}: Props) {
  const tr = useStaffCopy()
  const [compare, comparing] = useState(resume && resume.revision !== person.revision ? resume : undefined)
  if (resume?.revision !== person.revision) resume = undefined
  const [form, display] = useState(() => resume?.form ?? initialForm(person,groups,person.draft?.legs?.length?undefined:startDirection))
  const explicit=useRef(new Set((resume?.form??person.draft)?.legs?.map(l=>l.direction)))
  const continueTo=useRef<Leg['direction']|undefined>(undefined)
  const [payerMode, setPayerMode] = useState<PayerMode>(() =>
    resume?.payerMode ?? resolvePayerMode(form.payer, person.code),
  )
  function needsPayer(mode: PayerMode, value: TicketForm) {
    return person.mode === 'office' && !person.paymentRestricted && mode === 'other' &&
      resolvePayerMode(value.payer, person.code) !== 'other'
  }
  const missingPayer = needsPayer(payerMode, form)
  const [showPurchase,expandPurchase]=useState(false)
  const [validationError, setValidationError] = useState('')
  const [busy, lock] = useState(false)
  const [confirm, ask] = useState<{ message: string; detail?: string; run: () => void }>()
  const initialDraft = resume?.saved ?? person.draft
  const [status, setStatus] = useState<'idle' | 'saved' | 'dirty' | 'error' | 'failed' | 'conflict'>(
    resume?.pending || resume?.retry ? 'error' : initialDraft === form ? 'saved' : 'idle',
  )
  const invalidAmount = form.amount != null && !validAmount(form.amount)
  const mustReload = status === 'conflict' || status === 'failed'
  const disabled = !!compare || busy || mustReload
  const current = useRef(person)
  // Operations keeps one draft per passenger, shared by both directions.
  const saved = useRef(initialDraft)
  const formRef = useRef<HTMLFormElement>(null)
  const pending = useRef<TicketForm | undefined>(resume?.pending)
  const flight = useRef<Promise<void> | undefined>(undefined)
  const retry = useRef<TicketWork['retry']>(resume?.retry)
  const finishId = useRef<string | undefined>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const original = person.canCompleteMissingLeg && person.canEdit && person.legs.length===1 ? person.legs[0] : undefined
  const missingDirection = original?.direction === 'out' ? 'back' : 'out'
  const adding = !!original && form.legs.length===1 && form.legs[0].direction===missingDirection
  const correcting = !!person.canCorrectLeg && !!person[form.legs[0].direction]
  const editing = correcting || person.canEdit || !!person.canAddLeg
  const fixedDirections = (person.canCorrectLeg || editing) && person.legs.length > 0
  const single = form.legs.length === 1
  const partial = single && !form.oneWay && !person.legs.length
  const canSwitchTripType = !fixedDirections && !person.legs.length

  useSettingsRequest(adding || busy || missingPayer || status === 'dirty' || status === 'error' || status === 'conflict')

  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (adding || compare || invalidAmount || missingPayer || pending.current || flight.current || retry.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [adding, compare, invalidAmount, missingPayer])
  useEffect(() => () => clearTimeout(timer.current), [])
  useLayoutEffect(()=>{
    if(latestRevision===undefined||latestRevision===current.current.revision||flight.current||finishId.current)return
    clearTimeout(timer.current)
    ask(undefined)
    setStatus('conflict')
  },[latestRevision])

  async function flush() {
    clearTimeout(timer.current)
    if (flight.current) return flight.current
    if (!retry.current && !pending.current) return
    const write = async () => {
      while (retry.current || pending.current) {
        const op = retry.current ?? { form: pending.current!, id: crypto.randomUUID() }
        retry.current = op
        if (pending.current === op.form) pending.current = undefined
        current.current = await save('draft', current.current, op.form, op.id)
        saved.current = op.form
        retry.current = undefined
      }
      setStatus(lastUnsavable.current ? 'dirty' : 'saved')
    }
    flight.current = write()
      .catch((e) => {
        const code = registrationFailureStatus(e)
        if (code === 400 || code === 422) {
          pending.current ??= retry.current?.form
          retry.current = undefined
        }
        setStatus(code === 409 ? 'conflict' : 'error')
        throw e
      })
      .finally(() => {
        flight.current = undefined
      })
    return flight.current
  }

  const lastUnsavable = useRef(false)
  function change(next: TicketForm, mode = payerMode) {
    finishId.current = undefined
    setValidationError('')
    display(next)
    clearTimeout(timer.current)
    // An empty payer on the wire means intentionally unpaid.
    pending.current = adding || needsPayer(mode, next) || (next.amount != null && !validAmount(next.amount)) ? undefined : next
    lastUnsavable.current = !pending.current
    setStatus('dirty')
    if (!pending.current) return
    timer.current = setTimeout(() => void flush().catch(() => {}), 1200)
  }

  // Never replay a purchase or a discard on return, even if the response was lost.
  useImperativeHandle(capture, () => () => {
    if (compare) return compare
    if (finishId.current || status === 'conflict') return
    const fields = document.querySelectorAll('#annual-registration input')
    return {revision: current.current.revision, form, payerMode, saved: saved.current, pending: pending.current, retry: retry.current,
      field: Array.from(fields).indexOf(document.activeElement as Element)}
  })
  useEffect(() => {
    if (!resume || resume.field < 0) return
    const frame = requestAnimationFrame(() => {
      document.querySelectorAll<HTMLInputElement>('#annual-registration input')[resume.field]?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [resume])

  function leg(direction: Leg['direction'], patch: Partial<Leg>) {
    change({
      ...form,
      legs: form.legs.map((l) => (l.direction === direction ? { ...l, ...patch } : l)),
    })
  }

  function setDirections(next: TicketForm) {
    const removed = form.legs.filter(l => {
      if (next.legs.some(n=>n.direction===l.direction)) return false
      if (l.bookingCode||l.ticketNumber||l.selfArranged) return true
      if (!explicit.current.has(l.direction)&&sameFlight(l,presetLeg(l.direction,groups,[person]))) return false
      return !!(l.flight||l.route||l.date||l.time||l.zone!=='Asia/Taipei')
    })
    const scope = (t: TicketForm) => t.legs.filter(l => !l.selfArranged).map(l => l.direction).sort().join()
    const reset = scope(form) !== scope(next)
    const purchaseData = reset && (form.payer || form.order || form.amount != null || missingPayer || form.legs.some(l => l.purchaseDate || l.platform))
    const apply = () => {
      for(const l of removed)explicit.current.delete(l.direction)
      if (!reset) return change(next)
      setPayerMode('none')
      change({ legs: next.legs.map(l => ({ ...l, purchaseDate: undefined, platform: undefined })), oneWay: next.oneWay }, 'none')
    }
    if (removed.length || purchaseData) {
      ask({ message: purchaseData ? '變更航段會清除付款人、金額、訂單編號、購票日期與平台。確定繼續？' : '確定移除已填寫的航段？',
        detail: removed.map(l => tr('將移除') + ' ' + [tr(labels[l.direction]),l.flight,l.bookingCode,l.ticketNumber].filter(Boolean).join(' · ')).join(' '), run: apply })
    } else apply()
  }

  function shared(patch: Partial<Leg>) {
    change({ ...form, legs: form.legs.map((l) => l.selfArranged ? l : { ...l, ...patch }) })
  }

  function switchTripType(mode: 'round' | 'out' | 'back') {
    if (mode === tripType) return
    const existing = (d: Leg['direction']) => form.legs.find(v => v.direction === d) ?? presetLeg(d,groups,[person]) ?? blank(d)
    setDirections({ ...form, oneWay: mode !== 'round' && !!form.oneWay,
      legs: mode === 'round' ? directions.map(existing) : [existing(mode)] })
  }

  function handlePayerModeChange(nextMode: PayerMode) {
    setPayerMode(nextMode)
    if (nextMode === 'office') {
      change({ ...form, payer: 'office' }, nextMode)
    } else if (nextMode === 'self_paid') {
      change({ ...form, payer: person.code }, nextMode)
    } else if (nextMode === 'none') {
      change({ ...form, payer: undefined, amount: editing ? form.amount : undefined }, nextMode)
    } else {
      const keepOther = form.payer && form.payer !== 'office' && form.payer !== person.code
      change({ ...form, payer: keepOther ? form.payer : undefined }, nextMode)
    }
  }

  const first = form.legs[0]
  const purchase = form.legs.find(l => !l.selfArranged)
  const hasSelfArranged = form.legs.some(l => l.selfArranged)
  const prior = person.legs.find((l) => l.direction === first.direction)
  const other = person.legs.find((l) => l.direction !== first.direction)
  const newAdvance = (adding || !!person.canAddLeg) && !prior && !!form.payer
  const costChanged =
    newAdvance || (!!prior && (prior.amount !== form.amount || prior.payer !== form.payer))
  const unchanged=!!prior&&form.amount===prior.amount&&form.payer===prior.payer&&(form.order??'')===(prior.order??'')&&
    form.legs.every(l=>{
      const old=person.legs.find(v=>v.direction===l.direction)
      return old&&sameFlight(l,old)&&(['bookingCode','ticketNumber','purchaseDate','platform'] as const).every(k=>(l[k]??'')===(old[k]??''))
    })
  const compactPurchase=!!prior&&!showPurchase&&!costChanged&&!missingPayer&&!invalidAmount&&!resume&&!person.draft?.legs?.length&&(!form.order||identifier.test(form.order))&&form.legs.every(l=>!legIssue(cleanLeg(l)))
  const isSplitEdit = fixedDirections && !person.sharedPurchase && (person.legs.length === 2 || !!person.canCorrectLeg || !!person.canAddLeg)
  const tripType: 'round' | 'out' | 'back' =
    form.legs.length === 2 ? 'round' : first.direction === 'out' ? 'out' : 'back'
  const showAmountField =
    person.mode === 'overseas' ? !!form.amount : person.mode !== 'office' || person.paymentRestricted || payerMode !== 'none' || !!form.amount || editing

  function requirePayer() {
    if (!missingPayer) return true
    formRef.current?.querySelector<HTMLButtonElement>('.ticket-payer-other .ticket-picker button')?.focus()
    return false
  }

  const legs = form.legs.map(cleanLeg)
  const order = form.order?.trim() || undefined
  const purchaseMismatch = !hasSelfArranged && legs.length === 2 &&
    (legs[0].purchaseDate !== legs[1].purchaseDate || legs[0].platform !== legs[1].platform)

  function validateBeforeFinish() {
    if (compare || invalidAmount || purchaseMismatch || !requirePayer()) return false
    for (const leg of legs) {
      const issue = legIssue(leg)
      if (!issue) continue
      setValidationError(tr(labels[leg.direction]) + ' · ' + tr(issue.message))
      formRef.current?.querySelector<HTMLElement>(`[name="${issue.field}"]`)?.focus()
      return false
    }
    if (adding && form.payer && ((order && order.toUpperCase()===original.order?.toUpperCase()) ||
        (legs[0].ticketNumber && legs[0].ticketNumber.toUpperCase()===original.ticketNumber?.toUpperCase()))) {
      setValidationError(tr('訂單或票號與原票相同，請先核對原扣款，勿重複入帳。'))
      return false
    }
    const issue = journeyIssue(legs,person.legs)
    if (issue) {
      setValidationError(tr(labels[issue.direction])+' · '+tr(issue.message))
      formRef.current?.querySelector<HTMLElement>('[name="'+issue.direction+'Time"]')?.focus()
      return false
    }
    if (order && !identifier.test(order)) {
      setValidationError(tr('請核對訂單編號，不可含空格或不支援的符號。'))
      formRef.current?.querySelector<HTMLElement>('[name="order"]')?.focus()
      return false
    }
    if (form.payer) {
      if ((!editing || costChanged) && !purchase?.purchaseDate) {
        setValidationError(tr('請填寫購票日期。'))
        return false
      }
      if (!form.amount || form.amount < 1) {
        setValidationError(tr('請填寫有效票款金額。'))
        return false
      }
    }
    return true
  }

  async function leave(action: 'close' | 'discard' | 'finish' | 'abandon', confirmedCost = false) {
    if (busy) return
    if (mustReload) {
      ask({
        message: '捨棄本機尚未儲存的內容並重新載入名單？',
        run: () => {
          close()
          void reload()
        },
      })
      return
    }
    if (action === 'close' && adding && !explicit.current.has(missingDirection) &&
      form.amount==null && !form.order && !form.payer && !missingPayer &&
      !first.purchaseDate && !first.platform && !first.selfArranged && !first.bookingCode && !first.ticketNumber) return close()
    if (action === 'close' && adding) {
      ask({message:'捨棄尚未送出的補登資料？原票會保留。', run: () => void leave('discard')})
      return
    }
    if (action === 'close' && (invalidAmount || compare || (status === 'error' && !retry.current))) {
      ask({message:'捨棄本機變更，保留已儲存的草稿？', run: () => void leave('discard')})
      return
    }
    if (action === 'close' && !requirePayer()) return
    if (action === 'finish' && !validateBeforeFinish()) return
    lock(true)
    try {
      if (action === 'abandon' || action === 'discard') {
        clearTimeout(timer.current)
        pending.current = undefined
        try { await flight.current } catch (error) {
          if (![400,422].includes(registrationFailureStatus(error))) return
        }
        if (retry.current || (action === 'abandon' && !current.current.canAbandon)) {
          setStatus('conflict')
          return
        }
        pending.current = undefined
        if (action === 'discard') return close()
      } else await flush()
      if (action !== 'close') {
        finishId.current ??= crypto.randomUUID()
        const payload =
          action === 'finish'
            ? { ...form, legs, order, confirmOriginal: adding || undefined, confirmCost: confirmedCost || undefined }
            : undefined
        try {
          const result=await save(adding && action==='finish' ? 'completeMissingLeg' : action, current.current, payload, finishId.current)
          if(action==='finish'&&nextLeg&&continueTo.current){
            await nextLeg(result,continueTo.current)
            return
          }
        } catch {
          setStatus('failed')
          return
        }
      }
      close()
    } catch {
      /* A failed draft stays editable. */
    } finally {
      lock(false)
    }
  }

  function submit(next?:Leg['direction']) {
    continueTo.current=next
    if (disabled || unchanged || !validateBeforeFinish()) return
    if (adding) {
      void leave('finish',!!form.payer)
      return
    }
    if (!costChanged && form.payer && (person.draft?.payer || resume?.form.payer) && !prior) {
      ask({message:'請核對代訂方向、訂單與票款。', detail:[
        legs.filter(l=>!l.selfArranged).map(l=>tr(labels[l.direction])).join(' / '), order,
        formatPayerLabel(form.payer,payers,tr), 'NT$ '+form.amount?.toLocaleString()
      ].filter(Boolean).join(' · '),run:()=>void leave('finish')})
      return
    }
    if (!costChanged) {
      void leave('finish', false)
      return
    }
    const describe = (value: Pick<TicketForm, 'payer' | 'amount'>) => {
      const payerText = value.payer
        ? formatPayerLabel(value.payer, payers, tr)
        : tr('僅登記行程（不計費）')
      return `NT$ ${value.amount?.toLocaleString() ?? '—'} · ${payerText}`
    }
    ask({
      message: newAdvance ? '確認新增此人的代墊款？' : '確認更正此人的票款與付款人？',
      detail: `${title} · ${person.code}：${prior ? describe(prior) + ' → ' : ''}${describe(form)}`,
      run: () => void leave('finish', true),
    })
  }

  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open) void leave('close')
      }}
    >
      <Modal.Backdrop className="modal-backdrop">
        <Modal.Container className="registration-modal sentry-block">
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Heading>{tr(adding ? (missingDirection==='out'?'補登去程':'補登回程') : correcting?'更正航班':editing ? '編輯機票' : '登記機票')}</Modal.Heading>
              <Button
                variant="ghost"
                isDisabled={busy}
                aria-label={tr('關閉')}
                onPress={() => void leave('close')}
              >
                <X size={18} />
              </Button>
            </Modal.Header>
            <Modal.Body>
              {compare && <section className="ticket-lock-notice">
                <p>{tr('機票資料已變更或尚未確認，請核對最新紀錄。')} {tr('請核對本機尚未儲存的內容')}</p>
                {compare.form.legs.map(l => <p key={l.direction}>{[tr(labels[l.direction]),l.flight,l.route,l.date,l.time,l.zone,l.bookingCode,l.ticketNumber,l.platform,l.purchaseDate,l.selfArranged && tr('自行安排')].filter(Boolean).join(' · ')}</p>)}
                <p>{compare.form.payer} {compare.form.amount} {compare.form.order} {compare.form.oneWay && tr('只需要單程')}</p>
                <Button onPress={() => comparing(undefined)}>{tr('保留最新草稿')}</Button>
                <Button onPress={() => {
                  const next = {...compare.form, confirmCost: undefined}
                  setPayerMode(compare.payerMode)
                  display(next)
                  pending.current = original && next.legs[0].direction===missingDirection || needsPayer(compare.payerMode,next) || (next.amount != null && !validAmount(next.amount)) ? undefined : next
                  setStatus('error')
                  comparing(undefined)
                }}>{tr('使用本機內容')}</Button>
              </section>}
              <form
                ref={formRef}
                id="annual-registration"
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault()
                  if(!adding)submit()
                }}
              >
                <fieldset disabled={disabled} className="ticket-dialog-form">
                  <div className="ticket-passenger-banner">
                    <div className="ticket-passenger-identity">
                      <strong>{title}</strong>
                      <code className="ticket-passenger-code">{person.code}</code>
                      {person.mode !== 'office' && <StatusBadge tone="neutral">{tr(methods[person.mode])}</StatusBadge>}
                    </div>
                    <div className="ticket-passenger-passport">
                      <span className="ticket-passenger-passport-label">{tr('護照英文姓名')}</span>
                      <span className="ticket-passenger-passport-value">{english || '—'}</span>
                      {english && <CopyField value={english} label="複製護照英文姓名" />}
                    </div>
                  </div>

                  {person.mode === 'overseas' && <p className="ticket-split-summary">{tr('旅客自行安排，僅登記行程，不入帳。')}</p>}
                  {canSwitchTripType && (
                    <div className="ticket-trip-switch" role="group" aria-label={tr('行程類型')}>
                      {(
                        [
                          ['round', '來回'],
                          ['out', '僅去程'],
                          ['back', '僅回程'],
                        ] as const
                      ).map(([id, text]) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={tripType === id}
                          onClick={() => switchTripType(id)}
                        >
                          {tr(text)}
                        </button>
                      ))}
                    </div>
                  )}

                  {original && !adding && !person.draft?.legs?.length && status==='idle' &&
                    <Button type="button" variant="secondary" isDisabled={disabled} onPress={()=>{
                      if (flight.current || pending.current || retry.current || saved.current?.legs?.length) return
                      setPayerMode('none')
                      setValidationError('')
                      finishId.current=undefined
                      display({legs:[presetLeg(missingDirection,groups,[person])??blank(missingDirection)]})
                      setStatus('dirty')
                    }}>{tr(missingDirection==='out'?'補登去程':'補登回程')}</Button>}
                  {adding && <p className="ticket-lock-notice" role="note"><Airline number={original.flight}/> {tr('原票')} · {[original.flight,original.date,original.time,original.route,original.bookingCode,original.ticketNumber,original.order,original.amount&&'NT$ '+original.amount.toLocaleString(),original.payer&&formatPayerLabel(original.payer,payers,tr)].filter(Boolean).join(' · ')} · {tr('補登只在確認後儲存，不會改動原票。')}</p>}
                  {isSplitEdit && (
                    <div className="ticket-split-switch">
                      <div className="ticket-trip-switch" role="group" aria-label={tr('編輯航段')}>
                        {directions.map((d) => (
                          <button
                            key={d}
                            type="button"
                            aria-pressed={first.direction === d}
                            disabled={missingPayer || status === 'dirty' || status === 'error'}
                            onClick={() => {
                              if (d === first.direction || pending.current || retry.current || flight.current) return
                              const draft = saved.current
                              const switchLeg = () => {
                                const next = draft?.legs?.[0]?.direction === d ? draft : initialForm(person,groups,d)
                                finishId.current = undefined
                                setValidationError('')
                                expandPurchase(false)
                                setPayerMode(resolvePayerMode(next.payer, person.code))
                                display(next)
                                setStatus(next === draft ? 'saved' : 'idle')
                              }
                              if (!unchanged && draft?.legs?.[0]?.direction === first.direction) {
                                ask({ message: '編輯另一航段會取代這份草稿，確定切換？', run: switchLeg })
                              } else {
                                switchLeg()
                              }
                            }}
                          >
                            {tr(labels[d])}
                          </button>
                        ))}
                      </div>
                      {other && (
                        <p className="ticket-split-summary">
                          <Airline number={other.flight}/> {tr(labels[other.direction])} · {other.flight} · {other.date} {other.time} ·{' '}
                          {other.route} {person.mode === 'office' && tr(other.selfArranged ? '自行安排' : '辦公室代訂')}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="ticket-leg-cards" data-pair={!single}>
                    {directions.map((d) => {
                      const l = form.legs.find((v) => v.direction === d)
                      if (!editing && person[d]) {
                        const recorded = person.legs.find((v) => v.direction === d)
                        return (
                          <div key={d} className="ticket-leg-recorded">
                            <span>{tr(labels[d])} {person.mode === 'office' && tr(recorded?.selfArranged ? '自行安排' : '辦公室代訂')}</span>
                            <Airline number={recorded?.flight}/><strong>{recorded?.flight}</strong>
                            <span>
                              {recorded?.date} {recorded?.time} · {recorded?.route}
                            </span>
                          </div>
                        )
                      }
                      if (fixedDirections && !l) return null
                      if (!l) return null
                      const before=person.legs.find(v=>v.direction===d)
                      const preset=presetLeg(d,groups,[person])
                      const Icon = d === 'out' ? PlaneTakeoff : PlaneLanding
                      return (
                        <section key={d} className="ticket-leg-card">
                          <header className="ticket-leg-card-header">
                            <h3>
                              <Icon size={16} aria-hidden />
                              {tr(labels[d])}
                            </h3>
                          </header>
                          {person.mode === 'office' && (person.canChooseArrangement && !person[d] ? (
                            <div className="ticket-trip-switch" role="group" aria-label={tr('{0}訂票方式', tr(labels[d]))}>
                              {(['辦公室代訂', '自行安排'] as const).map((label) => {
                                const self = label === '自行安排'
                                return <button key={label} type="button" aria-pressed={!!l.selfArranged === self}
                                  onClick={() => {
                                    if (!!l.selfArranged === self) return
                                    setDirections({ ...form, legs: form.legs.map(v => v === l
                                      ? { ...v, ...(!explicit.current.has(d)&&!v.bookingCode&&!v.ticketNumber
                                        ? self&&sameFlight(v,preset)?blank(d):!self&&!v.flight&&!v.route&&!v.date&&!v.time?preset:undefined
                                        :undefined), selfArranged: self || undefined, purchaseDate: self ? undefined : purchase?.purchaseDate, platform: self ? undefined : purchase?.platform }
                                      : v) })
                                  }}>{tr(label)}</button>
                              })}
                            </div>
                          ) : <p className="ticket-split-summary">{tr(l.selfArranged ? '自行安排' : '辦公室代訂')}</p>)}
                          <TicketLegFields
                            direction={d}
                            leg={l}
                            showBookingRefs={single}
                            lockBookingRefs={correcting}
                            groups={person.mode==='overseas'?[]:l.selfArranged?groups.filter(g=>g.segment):groups}
                            disabled={disabled}
                            onChange={(patch) => {
                              if('flight' in patch||'route' in patch||'time' in patch||'date' in patch||'zone' in patch)explicit.current.add(d)
                              leg(d, patch)
                            }}
                          />
                          {before&&!sameFlight(l,before)&&<div className="ticket-change">
                            <span>{tr('原航班')} · {before.flight} · {before.date} {before.time}</span>
                            <Button type="button" size="sm" variant="ghost" onPress={()=>leg(d,{flight:before.flight,route:before.route,time:before.time,date:before.date,zone:before.zone})}>{tr('復原')}</Button>
                            {(l.bookingCode||l.ticketNumber)&&l.flight!==before.flight&&<span>{tr('請核對訂位資料')}</span>}
                          </div>}
                        </section>
                      )
                    })}
                  </div>

                  {!single&&<RoundTripRefs legs={form.legs} change={legs=>change({...form,legs})}/>}
                  {canSwitchTripType&&single&&!form.oneWay&&<p className="ticket-split-summary">{tr(first.direction==='out'?'稍後補登回程':'稍後補登去程')}</p>}
                  {canSwitchTripType && form.oneWay && <p role="note">{tr('單程完成後會結束行程。若需補登另一段，須另外核對原票。')}</p>}
                  {single && !person.legs.length && (
                    <label className="ticket-oneway-check">
                      <Checkbox
                        checked={!!form.oneWay}
                        onChange={(e) => change({ ...form, oneWay: e.target.checked })}
                      />
                      {tr('只需要單程')}
                    </label>
                  )}

                  {(hasSelfArranged || other?.selfArranged) && <p className="ticket-split-summary">{tr('只分攤辦公室代訂的航段。')}</p>}
                  {correcting && <p>{tr('只更正航班，保留原購票資料與票款。')}</p>}
                  {!correcting && purchase && <section className="ticket-purchase-card">
                    <h3>{(hasSelfArranged || other?.selfArranged) && tr(labels[purchase.direction])} {tr('購票資訊')}</h3>
                    {single && other && !other.selfArranged && (
                      <p className="ticket-split-summary">
                        {tr('來回合計（NT$）')}{' '}
                        {((form.amount ?? 0) + (other.amount ?? 0)).toLocaleString()} ·{' '}
                        {tr(labels[other.direction])} {other.amount?.toLocaleString() ?? '—'} ·{' '}
                        {formatPayerLabel(other.payer, payers, tr)}
                      </p>
                    )}
                    {costChanged && !adding && (
                      <p className="ticket-lock-notice" role="note">
                        {tr('您已變更票款或付款人，儲存前將再次確認，原始交易與稽核歷程會完整保留。')}
                      </p>
                    )}
                    {person.sharedRefs?.[purchase.direction]?<p className="ticket-split-summary">{[purchase.purchaseDate,purchase.platform,form.order,formatPayerLabel(form.payer,payers,tr),form.amount&&'NT$ '+form.amount.toLocaleString(),tr('請從名單的票款欄編輯共同交易。')].filter(Boolean).join(' · ')}</p>:compactPurchase&&!purchaseMismatch?<Button type="button" variant="secondary" onPress={()=>expandPurchase(true)}>
                      {[purchase.purchaseDate,purchase.platform,form.order,formatPayerLabel(form.payer,payers,tr),form.amount&&'NT$ '+form.amount.toLocaleString(),tr('編輯購票資訊')].filter(Boolean).join(' · ')}
                    </Button>:<>
                    {person.mode === 'office' &&
                      (person.paymentRestricted ? (
                        <p className="ticket-lock-notice" role="note">
                          {tr('可登記行程，入帳請由其他同工處理。')}
                        </p>
                      ) : (
                        <TicketPayerField
                          personCode={person.code}
                          personName={title}
                          payer={form.payer}
                          mode={payerMode}
                          payers={payers}
                          disabled={disabled}
                          payerPanel={payerPanel}
                          onModeChange={handlePayerModeChange}
                          onPayerChange={(code) => change({ ...form, payer: code })}
                        />
                      ))}

                    {purchaseMismatch && (
                      <div className="ticket-lock-notice">
                        <p role="alert">{tr('去回程的購票日期或平台不同。若分開購買，請保留原資料並關閉。僅在確認為同筆購買後才統一。')}</p>
                        {legs.map(({ direction, purchaseDate, platform }) => (
                          <Button key={direction} type="button" variant="secondary" isDisabled={disabled}
                            onPress={() => shared({ purchaseDate, platform })}>
                            {tr('兩段沿用{0}', tr(labels[direction]))} · {purchaseDate || tr('未填寫')} · {platform || tr('未填寫')}
                          </Button>
                        ))}
                      </div>
                    )}
                    <div className="ticket-purchase-grid">
                      <label className="ticket-native-field">
                        <span>{tr('購票日期')}</span>
                        <Input
                          type="date"
                          max={today()}
                          disabled={purchaseMismatch || disabled}
                          required={!!form.payer && (!editing || costChanged)}
                          value={purchase.purchaseDate ?? ''}
                          onChange={(e) => shared({ purchaseDate: e.target.value || undefined })}
                        />
                      </label>
                      {showAmountField && (
                        <div className="ticket-native-field">
                          <label className="ticket-native-field">
                            <span>{tr('票款（NT$）')}</span>
                            <Input
                              type="number"
                              min={1}
                              max={999999999}
                              required={!!form.payer}
                              value={form.amount ?? ''}
                              onChange={(e) =>
                                change({ ...form, amount: e.target.value === '' ? undefined : Number(e.target.value) })
                              }
                            />
                          </label>
                          {payerMode === 'none' && (
                            <small className="ticket-split-summary">{tr('僅備忘、未入帳')}</small>
                          )}
                        </div>
                      )}
                      <TicketPlatform
                        name={purchase.direction + 'Platform'}
                        key={purchase.direction}
                        disabled={purchaseMismatch || disabled}
                        value={purchase.platform}
                        change={(platform) => shared({ platform })}
                      />
                      <Field
                        name="order"
                        label={tr('訂單編號')}
                        isDisabled={disabled}
                        maxLength={64}
                        value={form.order ?? ''}
                        onChange={(order) => change({ ...form, order })}
                      />
                    </div>
                    </>}
                  </section>}
                </fieldset>
              </form>
            </Modal.Body>
            <Modal.Footer>
              <div role="status">
                {status === 'conflict' ? (
                  tr('資料已更新，本機修改尚未儲存。')
                ) : invalidAmount ? (
                  <span role="alert">{tr('票款須為 1 至 999999999 的整數。')}</span>
                ) : missingPayer ? (
                  <span role="alert">{tr('請選擇實際付款人或改選付款方式。')}</span>
                ) : adding && !mustReload && !validationError ? (
                  tr('補登尚未儲存')
                ) : status === 'error' && !adding ? (
                  <Button variant="ghost" onPress={() => void flush().catch(() => {})}>
                    {tr('草稿未儲存，重試')}
                  </Button>
                ) : validationError ? (
                  <span className="ticket-validation-error" role="alert">{validationError}</span>
                ) : (
                  tr(
                    status === 'failed'
                      ? '無法確認儲存結果，請重查名單及最新紀錄，勿重複送出。'
                      : status === 'dirty'
                        ? '儲存中…'
                        : status === 'saved' ? '草稿已儲存' : '',
                  )
                )}
              </div>
              {mustReload ? (
                <Button onPress={() => void leave('close')}>{tr('重新載入名單')}</Button>
              ) : (
                <>
                  {!adding && !compare && (invalidAmount || missingPayer || status === 'error') && !retry.current && <Button isDisabled={busy} onPress={() => ask({message:'捨棄本機變更，保留已儲存的草稿？',run:() => void leave('discard')})}>{tr('捨棄本機變更並關閉')}</Button>}
                  {!compare && person.canAbandon && (
                    <Button
                      variant="ghost"
                      isDisabled={busy}
                      onPress={() =>
                        ask({ message: '放棄此份草稿？', run: () => void leave('abandon') })
                      }
                    >
                      {tr('放棄草稿')}
                    </Button>
                  )}
                  {nextLeg&&isSplitEdit&&other&&prior&&person.legs.length===2&&!unchanged&&<Button type="button" onPress={()=>{if(formRef.current?.reportValidity())submit(other.direction)}} variant="secondary" isDisabled={busy||!!compare||purchaseMismatch}>
                    {tr(other.direction==='out'?'儲存並編輯去程':'儲存並編輯回程')}
                  </Button>}
                  <Button type={adding?'button':'submit'} form="annual-registration" isDisabled={unchanged || busy || !!compare || purchaseMismatch}
                    onPress={adding?()=>{if(formRef.current?.reportValidity())submit()}:undefined}>
                    {tr(adding ? (missingDirection==='out'?'確認補登去程':'確認補登回程') : editing ? '儲存變更' : partial ? '登記此航段' : '完成登記')}
                  </Button>
                </>
              )}
            </Modal.Footer>
            {confirm && (
              <AlertDialog
                isOpen
                title={tr('確認操作')}
                description={[tr(confirm.message), confirm.detail].filter(Boolean).join(' ')}
                confirmLabel={tr('確定')}
                cancelLabel={tr('取消')}
                onOpenChange={(open) => {
                  if (!open) ask(undefined)
                }}
                onConfirm={() => {
                  ask(undefined)
                  confirm.run()
                }}
              />
            )}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}

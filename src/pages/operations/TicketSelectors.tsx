import { Field, Input, Radio, SearchableSelect, Select } from '@hallelujahhomechurch/ui'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { useStaffCopy } from '../../preferences/staff-copy'
import { platforms } from './ticket-draft'
import { Airline } from './TicketFlights'
import { FlightChoice } from './FlightChoice'
import { carriers } from './flight-options'
import type { GroupFlight } from './ticket-flight'
import type { Leg } from './itinerary'

type Option = { id: string; label: string }

export const ticketTimeZones = Intl.supportedValuesOf('timeZone')

export function formatPayerLabel(
  payer: string | undefined,
  payers?: Map<string, string>,
  tr: (s: string) => string = (s) => s,
) {
  if (!payer) return '—'
  if (payer === 'office') return tr('辦公室')
  const name = payers?.get(payer)
  return name ? `${name} · ${payer}` : payer
}

export function TicketPicker({
  label,
  placeholder,
  items,
  value,
  disabled,
  choose,
}: {
  label: string
  placeholder?: string
  items: Option[]
  value?: string
  disabled?: boolean
  choose: (id: string) => void
}) {
  const tr = useStaffCopy()
  const [query, search] = useState('')
  const term = query.trim().toLowerCase()
  return (
    <div className="ticket-picker">
      <SearchableSelect
        label={label}
        placeholder={placeholder ?? label}
        isDisabled={disabled}
        selectedKey={value ?? null}
        selectedLabel={items.find((item) => item.id === value)?.label ?? value}
        inputValue={query}
        onInputChange={search}
        onSelectionChange={choose}
        items={items.filter(
          (item) =>
            item.label.toLowerCase().includes(term) || item.id.toLowerCase().includes(term),
        )}
        loadingText="…"
        emptyText={tr('沒有符合的選項')}
      />
    </div>
  )
}

export function TicketPlatform({
  name,
  value = '',
  disabled,
  change,
}: {
  name?: string
  value?: string
  disabled?: boolean
  change: (value: string) => void
}) {
  const tr = useStaffCopy()
  const [custom, setCustom] = useState(!!value && !platforms.includes(value))

  useEffect(() => {
    if (value && !platforms.includes(value)) setCustom(true)
    else if (!value && !custom) setCustom(false)
  }, [value, custom])

  return (
    <div className="ticket-picker">
      <Select
        label={tr('購票平台')}
        selectedKey={custom ? 'custom' : value || 'none'}
        isDisabled={disabled}
        items={[
          { id: 'none', label: tr('未填寫') },
          ...platforms.map((id) => ({ id, label: tr(id) })),
          { id: 'custom', label: tr('其他（自行輸入）') },
        ]}
        onSelectionChange={(id) => {
          setCustom(id === 'custom')
          change(id === 'none' || id === 'custom' ? '' : id)
        }}
      />
      {custom && (
        <Field
          name={name}
          label={tr('購票平台名稱')}
          isDisabled={disabled}
          maxLength={48}
          value={value}
          onChange={change}
        />
      )}
    </div>
  )
}

export type PayerMode = 'office' | 'self_paid' | 'other' | 'none'

export function resolvePayerMode(payer: string | undefined, personCode: string): PayerMode {
  if (!payer) return 'none'
  if (payer === 'office') return 'office'
  if (payer === personCode) return 'self_paid'
  return 'other'
}

export function TicketPayerField({
  batch,
  personCode,
  personName,
  payer,
  mode,
  payers,
  disabled,
  payerPanel,
  onModeChange,
  onPayerChange,
}: {
  batch?: "purchase"|"fill"|"replace"
  personCode: string
  personName: string
  payer?: string
  mode: PayerMode | undefined
  payers?: Map<string, string>
  disabled?: boolean
  payerPanel?: (use: (code: string) => void) => ReactNode
  onModeChange: (mode: PayerMode) => void
  onPayerChange: (code: string | undefined) => void
}) {
  const tr = useStaffCopy()
  const group = useId()
  const otherOptions = Array.from(payers ?? [])
    .filter(([code]) => code !== 'office' && code !== personCode)
    .map(([id, name]) => ({ id, label: `${name} · ${id}` }))
  if (
    payer &&
    payer !== 'office' &&
    payer !== personCode &&
    !otherOptions.some((item) => item.id === payer)
  ) {
    otherOptions.unshift({ id: payer, label: payer })
  }

  const options: { id: PayerMode; label: string; hint: string }[] = [
    { id: 'office', label: tr('辦公室付款'), hint: tr('票款自動計入均攤') },
    { id: 'self_paid', label: tr(batch?'各自付款':'本人刷卡'), hint: batch?tr('每人一筆付款'):tr('自動抵扣 {0} 的代墊款', personName) },
    { id: 'other', label: tr(batch?'一人代付':'由其他人付款'), hint: tr('自動抵扣實際付款人的代墊款') },
    { id: 'none', label: tr(batch?'稍後補款':'僅登記行程（不計費）'), hint: tr('待補付款人與票款') },
  ]

  return (
    <fieldset className="ticket-payer-field" disabled={disabled}>
      <legend>{tr('付款方式')}</legend>
      <div className="ticket-payer-modes">
        {options.filter(item=>!batch||batch==='purchase'||item.id!=='none').map((item) => (
          <label
            key={item.id}
            className="ticket-payer-option"
            data-selected={mode === item.id || undefined}
          >
            <Radio
              name={group}
              value={item.id}
              checked={mode === item.id}
              disabled={disabled}
              onChange={() => onModeChange(item.id)}
            />
            <span>
              <strong>{item.label}</strong>
              <small>{item.hint}</small>
            </span>
          </label>
        ))}
      </div>
      {mode === 'other' && (
        <div className="ticket-payer-other">
          <TicketPicker
            label={tr('實際付款人')}
            placeholder={tr('搜尋姓名或編號（含外部代墊人）')}
            disabled={disabled}
            value={payer && payer !== 'office' && payer !== personCode ? payer : undefined}
            items={otherOptions}
            choose={(id) => onPayerChange(id)}
          />
          {!disabled && payerPanel && (
            <div className="ticket-payer-create">{payerPanel((code) => onPayerChange(code))}</div>
          )}
        </div>
      )}
    </fieldset>
  )
}

export function TicketLegFields({
  direction,
  leg,
  groups,
  disabled,
  lockBookingRefs,
  showBookingRefs = true,
  onChange,
}: {
  direction: Leg['direction']
  leg: Leg
  groups: GroupFlight[]
  disabled?: boolean
  lockBookingRefs?: boolean
  showBookingRefs?: boolean
  onChange: (patch: Partial<Leg>) => void
}) {
  const tr = useStaffCopy()
  const options=groups.filter(g=>!g.segment||g.segment.direction===direction)
  const appliedGroupId=options.find(({flight:f})=>
    f[direction+'Flight']===leg.flight&&f[direction+'Date']===leg.date&&f[direction+'Time']===leg.time&&
    (f[direction+'Zone']??'Asia/Taipei')===leg.zone&&f[direction+'Route']===leg.route)?.id
  const segments=options.flatMap(g=>g.segment?[g.segment]:[])
  const [manual,setManual]=useState(()=>!!leg.flight&&!appliedGroupId)
  const showFields=!segments.length||manual||!!leg.flight&&!appliedGroupId
  const directionLabel = direction === 'out' ? '去程' : '回程'
  const zoneOptions = [
    ...new Set([leg.zone, 'Asia/Taipei', 'Asia/Kuala_Lumpur', ...ticketTimeZones]),
  ]
    .filter(Boolean)
    .map((id) => ({ id, label: id }))

  return (
    <div className="ticket-leg-fields">
      {segments.length>0?<FlightChoice leg={leg} selected={appliedGroupId} options={segments}
        disabled={disabled} manual={showFields} edit={()=>{
          setManual(true)
          requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('[name="'+direction+'Flight"]')?.select())
        }} choose={patch=>{setManual(false);onChange(patch)}}/>:options.length > 0 && (
        <div className="ticket-leg-span">
          <TicketPicker
            label={tr(directionLabel) + ' · ' + tr('套用既有航班（選填）')}
            placeholder={tr('可直接填寫下方欄位')}
            disabled={disabled}
            value={appliedGroupId}
            items={options.map(({ id, name, flight }) => ({
              id, label: [flight[direction + 'Flight'], flight[direction + 'Date'], name].filter(Boolean).join(' · '),
            }))}
            choose={(id) => {
              const found = options.find((g) => g.id === id)
              if (!found) return
              onChange({
                date: found.flight[direction + 'Date'] ?? '',
                time: found.flight[direction + 'Time'] ?? '',
                zone: found.flight[direction + 'Zone'] ?? 'Asia/Taipei',
                route: found.flight[direction + 'Route'] ?? '',
                flight: found.flight[direction + 'Flight'] ?? '',
              })
            }}
          />
        </div>
      )}
      {showFields&&<>
      {leg.flight && <div className="ticket-leg-span"><Airline number={leg.flight} name={options.find(g=>g.id===appliedGroupId)?.segment?.airline}/></div>}
      <Field
        name={`${direction}Flight`}
        label={tr('航班號碼')}
        isDisabled={disabled}
        maxLength={80}
        isRequired
        value={leg.flight}
        onChange={(value) => {
          const flight=value.toUpperCase()
          // A new number must not inherit the old scheduled departure time.
          if(segments.length&&leg.flight&&flight.trim()!==leg.flight.trim().toUpperCase()&&appliedGroupId){
            onChange({flight,time:''})
            return
          }
          const known=carriers.some(c=>c[direction].includes(flight.trim()))
          onChange(known&&!leg.route?{flight,route:direction==='out'?'TPE-KUL':'KUL-TPE',zone:direction==='out'?'Asia/Taipei':'Asia/Kuala_Lumpur'}:{flight})
        }}
      />
      <Field
        name={`${direction}Route`}
        label={tr('航線')}
        isDisabled={disabled}
        maxLength={80}
        isRequired
        value={leg.route}
        onChange={(route) => onChange({ route })}
      />
      <label className="ticket-native-field">
        <span>{tr('當地日期')}</span>
        <Input
          name={`${direction}Date`}
          type="date"
          required
          disabled={disabled}
          value={leg.date}
          onChange={(e) => onChange({ date: e.target.value })}
        />
      </label>
      <label className="ticket-native-field">
        <span>{tr('起飛時間')}</span>
        <Input
          name={`${direction}Time`}
          type="time"
          required
          disabled={disabled}
          value={leg.time}
          onChange={(e) => onChange({ time: e.target.value })}
        />
      </label>
      <div className="ticket-leg-span">
        <TicketPicker
          label={tr('時區')}
          disabled={disabled}
          value={leg.zone}
          items={zoneOptions}
          choose={(zone) => onChange({ zone })}
        />
      </div>
      </>}
      {showBookingRefs && (
        <>
          <Field
            name={direction + 'booking'}
            label={tr('訂位代號（PNR）')}
            isDisabled={disabled}
            isReadOnly={lockBookingRefs}
            maxLength={64}
            value={leg.bookingCode ?? ''}
            onChange={(bookingCode) => onChange({ bookingCode })}
          />
          <Field
            name={direction + 'ticket'}
            label={tr('電子機票號碼')}
            isDisabled={disabled}
            isReadOnly={lockBookingRefs}
            maxLength={64}
            value={leg.ticketNumber ?? ''}
            onChange={(ticketNumber) => onChange({ ticketNumber })}
          />
        </>
      )}
    </div>
  )
}

export function RoundTripRefs({legs,change,index=''}:{index?:string;legs:Leg[];change:(legs:Leg[])=>void}){
  const tr=useStaffCopy()
  const out=legs.find(l=>l.direction==='out')!
  const back=legs.find(l=>l.direction==='back')!
  const [linked,setLinked]=useState(()=>({
    bookingCode:!!out.bookingCode&&out.bookingCode===back.bookingCode,
    ticketNumber:!!out.ticketNumber&&out.ticketNumber===back.ticketNumber
  }))
  return <div className="ticket-purchase-grid">
    {(['bookingCode','ticketNumber'] as const).map(key=>{
      const label=tr(key==='bookingCode'?'訂位代號（PNR）':'電子機票號碼')
      const same=linked[key]&&out[key]===back[key]
      const different=!!out[key]&&!!back[key]&&out[key]!==back[key]
      return <div key={key} className="ticket-ref">
        <div><strong>{label}</strong>
          {!different&&<label><input type="checkbox" aria-label={label+' · '+tr('去回程相同')} checked={same} onChange={e=>{
            setLinked({...linked,[key]:e.target.checked})
            if(e.target.checked&&out[key]!==back[key])change(legs.map(l=>({...l,[key]:out[key]||back[key]})))
          }}/>{tr('去回程相同')}</label>}
        </div>
        <div>{(same?[out]:[out,back]).map(l=>{
          const d=tr(same?'來回':l.direction==='out'?'去程':'回程')
          return <label key={l.direction} className="ref-input"><span>{d}</span><input aria-label={d+' · '+label} name={l.direction+(key==='bookingCode'?'booking':'ticket')+index}
            value={l[key]??''} maxLength={64} onChange={e=>change(legs.map(v=>same||v===l?{...v,[key]:e.target.value}:v))}/></label>
        })}</div>
      </div>
    })}
  </div>
}

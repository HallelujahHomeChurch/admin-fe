import { useState, type ReactNode } from 'react'
import { Button, Field, Input } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'
import { TicketPayerField, TicketPlatform, type PayerMode } from './TicketSelectors'
import { allocateFare, type Direction, type Receipt } from './ticket-receipt'
import type { Registration } from './annual-registration'
import { today } from './fees/statement'
import { identifier, platformName } from './ticket-draft'

export type Billing = {
  rows: Registration[]
  kind: Receipt['kind']
  original?: string
  targets?: Direction[]
  payers: Map<string, string>
  payerPanel?: (use: (code: string) => void) => ReactNode
}
export type FareDraft={
  mode?:PayerMode;other?:string;date:string;platform:string;order:string
  total:boolean;value:string;fixed:Record<number,number>
}
export function useBatchReceipt(config?: Billing, draft?:FareDraft) {
  const tr = useStaffCopy()
  const { rows = [], kind = 'purchase', targets = [], original, payers, payerPanel } = config ?? {}
  const existing = kind !== 'purchase'
  const prior = existing
    ? rows.map((p, i) => p.legs.find((l) => targets[i] === 'both' || l.direction === targets[i]))
    : []
  const common = (k: 'purchaseDate' | 'platform' | 'order') => {
    const values = [...new Set(prior.map((l) => l?.[k]).filter(Boolean))]
    return values.length === 1 ? (values[0] ?? '') : ''
  }
  const old = prior[0]?.payer
  const [mode, setMode] = useState<PayerMode | undefined>(
    draft ? draft.mode : old ? (old === 'office' ? 'office' : 'other') : undefined,
  )
  const [other, choose] = useState(draft ? draft.other : old === 'office' ? undefined : old)
  const [date, setDate] = useState(() => draft?.date ?? common('purchaseDate'))
  const [platform, setPlatform] = useState(() => draft?.platform ?? common('platform'))
  const [order, setOrder] = useState(() => draft?.order ?? common('order'))
  const [total, setTotal] = useState(draft?.total ?? false)
  // A single passenger's memo must never seed another traveler's fare.
  const baseFare = prior.every((l) => l?.amount) ? prior[0]?.amount : undefined
  const [value, setValue] = useState(draft?.value ?? baseFare?.toString() ?? '')
  const [fixed, override] = useState<Record<number, number>>(() =>
    draft?.fixed ?? Object.fromEntries(prior.flatMap((l, i) => (l?.amount && l.amount !== baseFare ? [[i, l.amount]] : []))),
  )
  const { amounts, amount, valid } = allocateFare(rows.length, Number(value), total, fixed)
  const payer =
    mode === 'other' ? other : mode === 'self_paid' ? 'each' : mode === 'office' ? 'office' : undefined
  const paid = !!config && !!mode && mode !== 'none'
  const unchanged =
    kind === 'replace' &&
    prior.every(
      (l, i) =>
        l?.payer === payer &&
        l?.amount === amounts[i] &&
        l?.purchaseDate === date &&
        (l?.platform ?? '') === platform &&
        (l?.order ?? '') === order.trim(),
    )
  const incompatible =
    kind === 'fill' &&
    prior.some(
      (l) =>
        (l?.order && l.order !== order.trim()) ||
        (l?.purchaseDate && l.purchaseDate !== date) ||
        (l?.platform && l.platform !== platform),
    )
  function validate() {
    if (!config) return ''
    if (incompatible) return tr('購票日期、平台或訂單不符，請依原交易分批補款。')
    if (!mode) return tr('請選擇付款方式。')
    if (platform && !platformName.test(platform)) return tr('請核對購票平台。')
    if (!paid) return ''
    if (!payer) return tr('請選擇實際付款人。')
    if (!date) return tr('請填寫購票日期。')
    if (order.trim() && !identifier.test(order.trim())) return tr('請核對訂單編號。')
    if (!valid) return tr('每人票款須為正整數，明細加總須符合交易總額，最高 99,999,999 元。')
    return ''
  }
  const error = validate()
  function receipt(direction: Direction): Receipt | undefined {
    if (!paid || !payer) return
    return {
      kind,
      original,
      payer,
      date,
      platform: platform || undefined,
      order: order.trim() || undefined,
      amount,
      lines: rows.map((p, i) => ({
        subjectId: p.subjectId,
        leg: targets[i] ?? direction,
        amount: amounts[i],
      })),
    }
  }
  function edit(i: number, v: string) {
    const next = { ...fixed }
    if (!v) delete next[i]
    else next[i] = Number(v)
    override(next)
  }
  const details = config && (
    <>
      {incompatible && <p role="alert">{error}</p>}
      <TicketPayerField
        batch={kind}
        personCode=""
        personName=""
        payers={payers}
        payerPanel={payerPanel}
        payer={other}
        mode={mode}
        onModeChange={setMode}
        onPayerChange={choose}
      />
      <div className="ticket-purchase-grid">
        <label className="ticket-native-field">
          <span>{tr('購票日期')}</span>
          <Input
            type="date"
            readOnly={kind === 'fill' && !!common('purchaseDate')}
            required={paid}
            max={today()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <TicketPlatform
          value={platform}
          disabled={kind === 'fill' && !!common('platform')}
          change={setPlatform}
        />
        {paid && (
          <Field
            isDisabled={kind === 'fill' && !!common('order')}
            label={tr('訂單編號')}
            value={order}
            maxLength={64}
            onChange={setOrder}
          />
        )}
        {paid && (
          <label className="ticket-native-field">
            <span>{tr(total ? '交易總額（NT$）' : '每人票價（NT$）')}</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={99999999}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
        )}
      </div>
      {paid && rows.length > 1 && (
        <div className="receipt-tools">
          <Button
            type="button"
            variant="ghost"
            onPress={() => {
              if (valid && total) {
                const free = amounts.filter((_, i) => !(i in fixed))
                const base = free.length ? Math.min(...free) : amounts[0]
                // Preserve rounding differences when returning to per-person prices.
                override({
                  ...fixed,
                  ...Object.fromEntries(amounts.flatMap((v, i) => (v === base ? [] : [[i, v]]))),
                })
                setValue(String(base))
              } else if (valid) setValue(String(amount))
              else setValue('')
              setTotal(!total)
            }}
          >
            {tr(total ? '改填每人票價' : '改填交易總額')}
          </Button>
          {Object.keys(fixed).length > 0 && (
            <Button type="button" variant="ghost" onPress={() => override({})}>
              {tr('清除個別調整')}
            </Button>
          )}
          {total && <small>{tr('扣除個別票價後平均分配，尾差依名單順序補足。')}</small>}
        </div>
      )}
    </>
  )
  function line(i: number) {
    const d = targets[i],
      p = rows[i]
    return (
      <>
        {existing && (
          <span className="ticket-split-summary">
            {p.legs
              .filter((l) => d === 'both' || d === l.direction)
              .map((l) =>
                [tr(l.direction === 'out' ? '去程' : '回程'), l.date, l.flight, l.bookingCode, l.ticketNumber]
                  .filter(Boolean)
                  .join(' · '),
              )
              .join(' ／ ')}
          </span>
        )}
        {incompatible && (
          <small>
            {[prior[i]?.purchaseDate, prior[i]?.platform, prior[i]?.order].filter(Boolean).join(' · ')}
          </small>
        )}
        {paid && rows.length > 1 && (
          <label className="ticket-native-field">
            <span>
              {tr('票款（NT$）')} {i in fixed && tr(' · 個別調整')}
            </span>
            <Input
              aria-label={p.name + ' · ' + tr('票款')}
              type="number"
              min={1}
              max={99999999}
              inputMode="numeric"
              value={i in fixed ? fixed[i] : Math.max(0, amounts[i]) || ''}
              onFocus={(e) => e.target.select()}
              onChange={(e) => edit(i, e.target.value)}
            />
          </label>
        )}
      </>
    )
  }
  const before = prior.reduce((sum, l) => sum + (l?.amount ?? 0), 0)
  const payerLabel =
    payer === 'office'
      ? tr('辦公室付款')
      : payer === 'each'
        ? tr('各自付款')
        : (payer && payers?.get(payer)) || payer
  const summary = config && (
    <strong>
      {tr('{0} 人', rows.length)}
      {paid && payerLabel && ' · ' + payerLabel}
      {paid && valid && (
        <>
          {' '}
          · {kind === 'replace' && <>NT$ {before.toLocaleString()} → </>}NT$ {amount.toLocaleString()}
        </>
      )}
    </strong>
  )
  return { draft:{mode,other,date,platform,order,total,value,fixed}, receipt, details, line, summary, incompatible, unchanged, error, existing, date, platform, paid }
}

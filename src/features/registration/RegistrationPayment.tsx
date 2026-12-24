import { useStaffCopy } from '../../preferences/staff-copy'
import { useReleaseHold } from '../../lib/use-release-hold'
import {
  Button,
  FieldError,
  Dialog,
  TextField,
  Label,
  Input,
} from '@hallelujahhomechurch/ui'
import { ChevronDown } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import './payment.css'

type Scope = { event: string; version: string; person: string }
type Item = {
  person: string
  item: string
  label: string
  title: string
  due: number
}
type Quote = Scope & { currency: 'TWD'; ledger: string; items: readonly Item[] }
type Posting = Scope & {
  ledger: string
  operation: string
  currency: 'TWD'
  method: 'cash' | 'transfer'
  amount: number
  lines: { person: string; item: string; amount: number }[]
}
type Refusal = 'forbidden' | 'stale'
// Supply only with an active collection grant. The adapter maps opaque
// event-local references to the approved statement. Never trust row totals.
export interface PaymentSource {
  lookup(scope: Scope, signal: AbortSignal): Promise<Quote | Refusal>
  post(input: Posting, signal: AbortSignal): Promise<'recorded' | Refusal>
}
type Props = Scope & {
  name: string
  balance: number
  source: PaymentSource
  done: (result: 'recorded' | 'refresh' | 'forbidden') => void
}
const key = (i: Item) => JSON.stringify([i.person, i.item])
const label = (i: Item) => i.label + '｜' + i.title
const amount = (s: string) =>
  /^(0|[1-9][0-9]*)$/.test(s) && Number.isSafeInteger(Number(s))
    ? Number(s)
    : NaN
const money = (n: number) => 'NT$ ' + n.toLocaleString('zh-TW')
function valid(p: Props, q: Quote) {
  const ids = new Set<string>(),
    labels = new Set<string>()
  let total = 0
  if (
    q.event !== p.event ||
    q.version !== p.version ||
    q.person !== p.person ||
    !q.ledger ||
    q.currency !== 'TWD'
  )
    return false
  for (const row of q.items) {
    if (
      !row.item ||
      !row.person ||
      !row.label.trim() ||
      !row.title.trim() ||
      ids.has(key(row)) ||
      labels.has(label(row)) ||
      !Number.isSafeInteger(row.due) ||
      row.due < 1
    )
      return false
    if (row.person === p.person) {
      if (row.label !== p.name) return false
      total += row.due
    }
    ids.add(key(row))
    labels.add(label(row))
  }
  return (
    total === p.balance &&
    Number.isSafeInteger(q.items.reduce((n, i) => n + i.due, 0))
  )
}
export function RegistrationPayment(p: Props) {
  if (
    !p.event ||
    !p.version ||
    !p.person ||
    !p.name ||
    !Number.isSafeInteger(p.balance) ||
    p.balance < 1
  )
    return null
  return (
    <Payment
      key={JSON.stringify([p.event, p.version, p.person, p.name, p.balance])}
      {...p}
    />
  )
}
function Payment(props: Props) {
  const tr = useStaffCopy()

  const { source, done, event, version, person, name } = props
  const [open, setOpen] = useState(false)
  const [quote, setQuote] = useState<Quote | null>(null)
  const [combined, setCombined] = useState(false)
  const [values, setValues] = useState<Record<string, string>>({})
  const [method, setMethod] = useState<'cash' | 'transfer'>('cash')
  const [received, setReceived] = useState('')
  const [review, setReview] = useState<Posting | null>(null)
  const [state, setState] = useState<
    'editing' | 'saving' | 'unknown' | 'stale'
  >('editing')
  const description = useId()
  const active = useRef(false)
  const [interrupted, setInterrupted] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useReleaseHold(open || state === 'unknown')
  const heading = useRef<HTMLHeadingElement>(null)
  const focus = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    // A server commit can outlive the dialog. Require a new statement
    // before accepting another payment after a hidden or suspended form.
    function interrupt() {
      if (!active.current) return
      active.current = false
      pending.current?.abort()
      pending.current = null
      setInterrupted(true)
      setOpen(false)
      setQuote(null)
      setReview(null)
      setValues({})
      setReceived('')
    }
    function hide() {
      if (document.hidden) interrupt()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      interrupt()
    }
  }, [])
  useLayoutEffect(() => {
    if (state === 'unknown' || state === 'stale') focus.current?.focus()
    else if (review) heading.current?.focus()
  }, [review, state])
  function deny() {
    active.current = false
    setOpen(false)
    setQuote(null)
    setReview(null)
    done('forbidden')
  }
  function deadline(request: AbortController, outcome: 'stale' | 'unknown') {
    const timer = window.setTimeout(() => {
      if (pending.current !== request) return
      pending.current = null
      request.abort()
      setState(outcome)
    }, 30000)
    const stop = () => window.clearTimeout(timer)
    request.signal.addEventListener('abort', stop, { once: true })
    return stop
  }
  async function show() {
    if (pending.current || open) return
    const request = new AbortController()
    pending.current = request
    active.current = true
    setOpen(true)
    setQuote(null)
    setReview(null)
    setMethod('cash')
    setState('editing')
    const stop = deadline(request, 'stale')
    try {
      const q = await source.lookup({ event, version, person }, request.signal)
      if (request.signal.aborted) return
      if (q === 'forbidden') return deny()
      if (typeof q === 'string' || !valid(props, q)) {
        setState('stale')
        return
      }
      setCombined(false)
      setReceived('')
      setValues(Object.fromEntries(q.items.map((i) => [key(i), String(i.due)])))
      setQuote(q)
    } catch {
      if (!request.signal.aborted) setState('stale')
    } finally {
      stop()
      if (pending.current === request) pending.current = null
    }
  }
  function close() {
    if (state === 'saving' || state === 'unknown') return
    active.current = false
    pending.current?.abort()
    pending.current = null
    setOpen(false)
    setQuote(null)
    setReview(null)
    if (state === 'stale') done('refresh')
  }
  const items = (quote?.items ?? []).filter(
    (i) => combined || i.person === person,
  )
  const lines = items.map((i) => ({
    person: i.person,
    item: i.item,
    amount: amount(values[key(i)]),
  }))
  const total = lines.reduce((n, l) => n + l.amount, 0)
  const limit = items.reduce((n, i) => n + i.due, 0)
  const error = lines.some((line, i) => line.amount > items[i].due)
    ? '超過未收金額，請核對每一項。'
    : !Number.isSafeInteger(total) || total <= 0
      ? '請填寫整數金額，至少一項大於零。'
      : combined && !received
        ? '請輸入本次實收總額。'
        : combined && amount(received) !== total
          ? '分攤合計與實收不符，請核對。'
          : ''
  function prepare() {
    if (error || !quote || pending.current || state !== 'editing') return
    setReview({
      event,
      version,
      person,
      method,
      amount: total,
      currency: 'TWD',
      ledger: quote.ledger,
      operation: crypto.randomUUID(),
      lines: lines.filter((l) => l.amount > 0),
    })
  }
  async function submit() {
    if (!review || !quote || pending.current || state === 'stale') return
    const request = new AbortController()
    pending.current = request
    const stop = deadline(request, 'unknown')
    setState('saving')
    try {
      const result = await source.post(review, request.signal)
      if (request.signal.aborted) return
      setQuote(null)
      setReview(null)
      if (result === 'forbidden') return deny()
      if (result === 'recorded') {
        setOpen(false)
        setState('editing')
        active.current = false
        done('recorded')
      } else setState('stale')
    } catch {
      if (!request.signal.aborted) setState('unknown')
    } finally {
      stop()
      if (pending.current === request) pending.current = null
    }
  }
  if (interrupted)
    return (
      <>
        <p role="alert">{tr("收款中斷，請先核對帳目。")}</p>
        <Button onPress={() => done('refresh')}>{tr("重新查帳")}</Button>
      </>
    )
  return (
    <Dialog
      trigger={
        <Button variant="secondary" aria-label={tr('為{0}收款', name)}>
          {tr("收款")}
        </Button>
      }
      title={tr("核對收款")}
      isOpen={open}
      isDismissable={false}
      onOpenChange={(next) => (next ? void show() : close())}
      closeLabel={tr("關閉收款")}
    >
      <section className="registration-payment">
        {state === 'stale' ? (
          <>
            <p role="alert" tabIndex={-1} ref={focus}>
              {tr("資料或權限可能已變更，請重新查詢名冊。")}
            </p>
            <Button onPress={close}>{tr("返回名冊")}</Button>
          </>
        ) : !quote ? (
          <p role="status">{tr("正在核對應收資料…")}</p>
        ) : review ? (
          <>
            <h3 tabIndex={-1} ref={heading}>{tr("確認{0}實收 {1}", method === 'cash' ? tr("現金") : tr("轉帳"), money(review.amount))}</h3>
            <dl>
              {items.map((item, i) => (
                <div key={key(item)}>
                  <dt>{label(item)}</dt>
                  <dd>{tr("{0}，尚欠 {1}", money(lines[i].amount), money(item.due - lines[i].amount))}</dd>
                </div>
              ))}
            </dl>
            {state === 'unknown' && (
              <p ref={focus} tabIndex={-1} role="alert">
                {tr("尚未收到入帳結果。重查會沿用原操作，請勿另收一次。")}
              </p>
            )}
            <div className="payment-actions">
              {state === 'editing' && (
                <Button variant="secondary" onPress={() => setReview(null)}>
                  {tr("返回修改")}
                </Button>
              )}
              <Button isDisabled={state === 'saving'} onPress={submit}>
                {state === 'saving'
                  ? tr("正在入帳…")
                  : state === 'unknown'
                    ? tr("重查原收款")
                    : tr("確認入帳")}
              </Button>
              {state === 'unknown' && (
                <Button
                  variant="secondary"
                  onPress={() => {
                    setOpen(false)
                    setQuote(null)
                    setReview(null)
                    active.current = false
                    done('refresh')
                  }}
                >
                  {tr("返回名冊查帳")}
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            {quote.items.some((i) => i.person !== person) && (
              <label className="payment-combine">
                <input
                  type="checkbox"
                  checked={combined}
                  onChange={(e) => {
                    setCombined(e.target.checked)
                    setReceived('')
                  }}
                />
                {tr("合併收款")}
              </label>
            )}
            <label className="operations-field">
              {tr("收款方式")}
              <span className="payment-method">
                <select
                  value={method}
                  onChange={(e) =>
                    setMethod(
                      e.target.value === 'transfer' ? 'transfer' : 'cash',
                    )
                  }
                >
                  <option value="cash">{tr("現金")}</option>
                  <option value="transfer">{tr("銀行轉帳")}</option>
                </select>
                <ChevronDown size={18} aria-hidden="true" />
              </span>
            </label>
            {combined && (
              <TextField
                value={received}
                isInvalid={received !== '' && amount(received) !== total}
                onChange={setReceived}
              >
                <Label>{tr("本次實收總額")}</Label>
                <Input inputMode="numeric" autoComplete="off" />
                <FieldError>{tr("實收須等於所有人的分攤合計。")}</FieldError>
              </TextField>
            )}
            {items.map((item, index) => (
              <div key={key(item)}>
                <TextField
                  isInvalid={
                    !Number.isSafeInteger(lines[index].amount) ||
                    lines[index].amount > item.due
                  }
                  aria-describedby={description + '-' + index}
                  value={values[key(item)]}
                  onChange={(v) =>
                    setValues((old) => ({ ...old, [key(item)]: v }))
                  }
                >
                  <Label>{label(item)}</Label>
                  <Input inputMode="numeric" autoComplete="off" />
                  <FieldError>{tr("請填寫 0 至 {0} 的整數。", money(item.due))}</FieldError>
                </TextField>
                <small id={description + '-' + index}>{tr("未收 {0}", money(item.due))}</small>
              </div>
            ))}
            {error ? (
              <p role="alert">{tr(error)}</p>
            ) : (
              <p role="status">{tr("本次收款 {0}，尚欠 {1}", money(total), money(limit - total))}</p>
            )}
            <div className="payment-actions">
              <Button variant="secondary" onPress={close}>
                {tr("取消")}
              </Button>
              <Button isDisabled={!!error} onPress={prepare}>
                {tr("核對款項")}
              </Button>
            </div>
          </>
        )}
      </section>
    </Dialog>
  )
}

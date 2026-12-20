import { useStaffCopy } from '../../preferences/staff-copy'
import { Button, Input, Label, TextField } from '@hallelujahhomechurch/ui'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useLayoutEffect, useRef, useState } from 'react'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import { registrationFee, statement, verifyReceipt, type Client, type Scope, type Statement } from './registration-finance'

type Props = {
  client: Client
  scope: Scope
  person: { id: string; label: string }
  collect: boolean
  refund: boolean
  back: () => void
  invalidate: (reason: unknown) => boolean
}
type Payment = Statement['payments'][number]
type Reverse = Parameters<Client['reverseRegistrationFees']>[1]
type Assess = Parameters<Client['assessRegistrationFees']>[1]
type Review = { assess: Assess } | { reverse: Reverse; payment: Payment }
const reasons = { wrong_allocation: '分攤有誤', duplicate: '重複入帳', refund: '已退款' }
const money = (value?: number) => value === undefined ? '待定' : 'NT$ ' + value.toLocaleString('zh-TW')

function Receipt({ payment }: { payment: Payment }) {
  const tr = useStaffCopy()

  return <>
    <p>{tr("{0} {1} · 收據 {2}", payment.method === 'cash' ? tr("現金") : tr("轉帳"), money(payment.amount), payment.revision)}</p>
    <ul>{payment.lines.map(line => <li key={line.personId}>{line.personId} · {money(line.amount)}</li>)}</ul>
  </>
}

export function RegistrationFees({ client, scope, person, collect, refund, back, invalidate }: Props) {
  const tr = useStaffCopy()

  const [data, setData] = useState<Statement>()
  const [value, change] = useState('')
  const [reason, choose] = useState<Reverse['reason']>('wrong_allocation')
  const [review, prepare] = useState<Review>()
  const [state, setState] = useState<'edit' | 'saving' | 'unknown' | 'failed' | 'done'>('edit')
  const busy = useRef(false)
  const controller = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    const request = new AbortController()
    controller.current = request
    statement(client, scope, person.id, AbortSignal.any([request.signal, AbortSignal.timeout(30000)]))
      .then(page => {
        if (request.signal.aborted) return
        setData(page)
        change(page.items[0]?.due?.toString() ?? '')
      })
      .catch(error => {
        if (!request.signal.aborted && !invalidate(error)) setState('failed')
      })
    return () => request.abort()
  }, [client, scope, person.id, invalidate])
  useLayoutEffect(() => { heading.current?.focus() }, [review, state])

  const fee = data?.items[0]
  const due = value === '' ? undefined : /^(0|[1-9]\d*)$/.test(value) ? Number(value) : NaN
  const invalid = due === undefined ? !!fee?.paid : !Number.isSafeInteger(due) || due < (fee?.paid ?? 0)
  const unchanged = !!fee && due === fee.due

  async function submit() {
    const lifetime = controller.current?.signal
    if (!review || !lifetime || lifetime.aborted || busy.current || (state !== 'edit' && state !== 'unknown')) return
    if ('assess' in review ? !collect : !refund) return
    busy.current = true
    setState('saving')
    const signal = AbortSignal.any([lifetime, AbortSignal.timeout(30000)])
    try {
      if ('reverse' in review) {
        if (!refund) throw Error()
        const receipt = await client.reverseRegistrationFees(scope.event, review.reverse, signal)
        verifyReceipt(receipt, -review.payment.amount, review.reverse.ledgerVersion)
      } else {
        const receipt = await client.assessRegistrationFees(scope.event, review.assess, signal)
        verifyReceipt(receipt, 0, review.assess.ledgerVersion)
      }
      if (!lifetime.aborted) setState('done')
    } catch (error) {
      if (lifetime.aborted || invalidate(error)) return
      setState(error instanceof OperationsApiError && [400, 422].includes(error.status) ? 'failed' : 'unknown')
    } finally { busy.current = false }
  }
  const eventVersion = scope.version, ledgerVersion = data?.ledgerVersion
  return <AdminEditorPageLayout title={tr("核對費用")} className="registration-roster"
    description={scope.title + ' ' + tr("· 報名識別碼") + ' ' + person.label}
    actions={<Button variant="ghost" isDisabled={state === 'saving'} onPress={back}>{tr("返回名冊")}</Button>}>
    {state === 'failed' ? <p role="alert">{tr("費用資料無法核對，請返回名冊重新查帳。")}</p>
      : state === 'done' ? <p role="status">{review && 'reverse' in review ? tr("已沖銷原收款。系統未執行銀行退款。") : tr("已更新應收金額。")}</p>
      : !data ? <p role="status">{tr("正在查帳…")}</p>
      : review ? <AdminSectionCard tone={'reverse' in review ? 'danger' : 'default'}>
        <h2 ref={heading} tabIndex={-1}>{'reverse' in review ? tr("核對整筆沖銷") : tr("核對報名費")}</h2>
        {'reverse' in review ? <>
          <Receipt payment={review.payment} />
          <p>{tr("{0}。這會恢復以上所有人的未收金額，請另行處理實際退款。", tr(reasons[review.reverse.reason]))}</p>
        </> : <p>{tr("應收由 {0} 改為 {1}，已收 {2}。", tr(money(fee?.due)), tr(money(due)), money(fee?.paid ?? 0))}</p>}
        {state === 'unknown' && <p role="alert">{tr("尚未核實結果，請沿用原操作或返回名冊查帳。")}</p>}
        <div className="toolbar-actions">
          {state === 'edit' && <Button variant="secondary" onPress={() => prepare(undefined)}>{tr("返回修改")}</Button>}
          <Button variant={'reverse' in review ? 'danger' : 'primary'} isDisabled={state === 'saving'} onPress={submit}>
            {state === 'unknown' ? tr("重查原操作") : state === 'saving' ? tr("處理中…") : 'reverse' in review ? tr("確認沖銷") : tr("確認核費")}
          </Button>
        </div>
      </AdminSectionCard> : <>
        <AdminSectionCard title={tr("報名費")}>
          <p>{tr("原應收 {0} · 已收 {1}", tr(money(fee?.due)), money(fee?.paid ?? 0))}</p>
          {collect && <>
          <TextField value={value} onChange={change} isInvalid={invalid}>
            <Label>{tr("應收金額（元）")}</Label>
            <Input inputMode="numeric" autoComplete="off" />
          </TextField>
          <p>{tr("留空表示待定。填 0 表示免收。")}</p>
          {invalid && <p role="alert">{tr("請填寫不低於已收金額的整數。")}</p>}
          <Button isDisabled={invalid || unchanged} onPress={() => prepare({ assess: {
            eventVersion, ledgerVersion, operationId: crypto.randomUUID(),
            reason: due === 0 ? 'waiver' : fee ? 'correction' : undefined,
            charges: [{ personId: person.id, itemId: registrationFee, due }],
          } })}>{tr("核對變更")}</Button>
          </>}
        </AdminSectionCard>
        {refund && ledgerVersion && !!data.payments.length && <AdminSectionCard title={tr("沖銷原收款")} tone="danger">
          <label className="operations-field">{tr("沖銷原因")}
            <select value={reason} onChange={e => choose(e.target.value as Reverse['reason'])}>
              {Object.entries(reasons).map(([id, label]) => <option value={id} key={id}>{tr(label)}</option>)}
            </select>
          </label>
          {data.payments.map(payment => <div key={payment.revision}>
            <Receipt payment={payment} />
            <Button variant="secondary" onPress={() => prepare({ payment, reverse: {
              eventVersion, ledgerVersion, operationId: crypto.randomUUID(), reason, reverses: payment.revision,
            } })}>{tr("沖銷")}</Button>
          </div>)}
        </AdminSectionCard>}
      </>}
  </AdminEditorPageLayout>
}

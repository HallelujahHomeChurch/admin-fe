import { useLayoutEffect, useRef, useState } from 'react'
import { Button, Select } from '@hallelujahhomechurch/ui'
import { AdminPageHeader, AdminSectionCard } from '../../components/patterns'
import './review.css'

type Scope = {
  event: string
  version: string
  entry: string
  revision: string
  capacityVersion: string
}
type ReviewItem = Scope & {
  label: string
  people: number
  regular: number
  extra: number | null
}
const reasons = [
  { id: 'confirmed', label: '已與申請人確認' },
  { id: 'organized', label: '主辦同工已核實' },
  { id: 'ineligible', label: '未符合報名資格' },
  { id: 'capacity', label: '剩餘席位不足' },
] as const
type Reason = (typeof reasons)[number]['id']
type Action = 'approve' | 'reject'
type Decision = Scope & {
  contextVersion: string
  action: Action
  reason: Reason
  operation: string
}
type Outcome =
  | { status: 'recorded'; entry: string; operation: string; action: Action }
  | { status: 'stale' | 'forbidden' }
// The source must resolve current authority, audit the reason and check
// the entire application's capacity atomically. Only retry the same command.
export type Decide = (
  command: Decision,
  signal: AbortSignal,
) => Promise<Outcome>
type Props = {
  allowed: boolean
  contextVersion: string
  item: ReviewItem | null
  decide: Decide
}

function seats(n: number) {
  return Number.isSafeInteger(n) && n >= 0
}
export function RegistrationReview({
  allowed,
  contextVersion,
  item,
  decide,
}: Props) {
  if (!allowed || !contextVersion)
    return <p role="alert">沒有審核報名申請的權限。</p>
  if (!item) return <p role="status">目前沒有待審的逾期申請。</p>
  const {
    event,
    version,
    entry,
    revision,
    capacityVersion,
    people,
    regular,
    extra,
  } = item
  if (
    !event ||
    !version ||
    !entry ||
    !revision ||
    !capacityVersion ||
    !item.label.trim() ||
    !seats(people) ||
    people === 0 ||
    !seats(regular) ||
    (extra !== null && !seats(extra))
  )
    return <p role="alert">申請資料不完整，請重新查詢。</p>
  return (
    <Review
      key={JSON.stringify([
        contextVersion,
        event,
        version,
        entry,
        revision,
        capacityVersion,
        people,
        regular,
        extra,
        item.label,
      ])}
      item={item}
      decide={decide}
      contextVersion={contextVersion}
    />
  )
}

function Review({
  item,
  decide,
  contextVersion,
}: {
  item: ReviewItem
  decide: Decide
  contextVersion: string
}) {
  const {
    event,
    version,
    entry,
    revision,
    capacityVersion,
    people,
    regular,
    extra,
  } = item
  const normal = Math.min(people, regular)
  const additional = people - normal
  const short = extra === null ? 0 : Math.max(0, additional - extra)
  const [reason, setReason] = useState<Reason>()
  const [command, setCommand] = useState<Decision>()
  const [phase, show] = useState<
    'edit' | 'check' | 'busy' | 'unknown' | 'stale' | 'forbidden' | 'done'
  >('edit')
  const pending = useRef<AbortController | null>(null)
  const focus = useRef<HTMLParagraphElement>(null)
  const initial = useRef(true)
  useLayoutEffect(() => () => pending.current?.abort(), [])
  useLayoutEffect(() => {
    if (!initial.current) focus.current?.focus()
    initial.current = false
  }, [phase])
  const positive = reason === 'confirmed' || reason === 'organized'
  const negative =
    reason === 'ineligible' || (reason === 'capacity' && short > 0)
  function check(action: Action) {
    if (!reason || (action === 'approve' ? !positive || short > 0 : !negative))
      return
    setCommand({
      event,
      version,
      entry,
      revision,
      capacityVersion,
      reason,
      action,
      contextVersion,
      operation: crypto.randomUUID(),
    })
    show('check')
  }
  async function record() {
    if (!command || pending.current) return
    const c = new AbortController()
    pending.current = c
    show('busy')
    const timeout = window.setTimeout(() => {
      if (pending.current === c) {
        pending.current = null
        c.abort()
        show('unknown')
      }
    }, 15000)
    const stop = () => window.clearTimeout(timeout)
    c.signal.addEventListener('abort', stop, { once: true })
    try {
      const result = await decide({ ...command }, c.signal)
      if (c.signal.aborted) return
      if (
        result.status === 'recorded' &&
        result.entry === entry &&
        result.operation === command.operation &&
        result.action === command.action
      )
        show('done')
      else show(result.status === 'forbidden' ? 'forbidden' : 'stale')
    } catch {
      if (!c.signal.aborted) show('unknown')
    } finally {
      stop()
      if (pending.current === c) pending.current = null
    }
  }
  if (phase === 'stale' || phase === 'forbidden')
    return (
      <p tabIndex={-1} role="alert" ref={focus}>
        {phase === 'stale'
          ? '席位或申請狀態需要重新查詢，請先核對原操作。'
          : '審核權限已變更，請返回活動總覽。'}
      </p>
    )
  const verb = command?.action === 'approve' ? '核准' : '婉拒'
  if (phase === 'done')
    return (
      <p role="status" tabIndex={-1} ref={focus}>
        已{verb}整筆申請，共 {people} 人。
      </p>
    )
  return (
    <section className="page-stack registration-review">
      <AdminPageHeader
        title="逾期審核"
        description="這筆申請已超過截止時間，請整筆處理。"
      />
      <AdminSectionCard title={item.label}>
        <p tabIndex={-1} ref={phase === 'edit' ? focus : undefined}>
          1 件申請，共 {people} 人
        </p>
        <p>
          剩餘一般席位 {regular} 席，額外席位
          {extra === null ? '不限' : ' ' + extra + ' 席'}。
        </p>
        <p>
          {short > 0
            ? '還缺 ' + short + ' 席，無法整筆核准。'
            : '核准將使用一般 ' + normal + ' 席、額外 ' + additional + ' 席。'}
        </p>
      </AdminSectionCard>
      {phase === 'edit' ? (
        <AdminSectionCard title="決定如何處理">
          <Select
            label="審核理由"
            placeholder="請選擇理由"
            items={reasons.filter((r) => r.id !== 'capacity' || short > 0)}
            selectedKey={reason}
            onSelectionChange={(id) =>
              setReason(reasons.find((r) => r.id === id)?.id)
            }
          />
          <p>
            已核實的申請可核准。若資格不符或席位不足，請選擇對應的婉拒理由。
          </p>
          <div className="registration-review-actions">
            <Button
              isDisabled={!!short || !positive}
              onPress={() => check('approve')}
            >
              核對整筆核准
            </Button>
            <Button
              variant="secondary"
              isDisabled={!negative}
              onPress={() => check('reject')}
            >
              核對整筆婉拒
            </Button>
          </div>
        </AdminSectionCard>
      ) : (
        <AdminSectionCard title={'整筆' + verb}>
          <p
            tabIndex={-1}
            ref={focus}
            role={phase === 'unknown' ? 'alert' : 'status'}
          >
            {phase === 'unknown'
              ? '結果尚未確認，請重查原操作。'
              : phase === 'busy'
                ? '正在核對申請…'
                : '審核理由為「' +
                  reasons.find((r) => r.id === command?.reason)?.label +
                  '」。'}
          </p>
          <div className="registration-review-actions">
            {phase === 'check' && (
              <Button variant="secondary" onPress={() => show('edit')}>
                返回修改
              </Button>
            )}
            {phase !== 'busy' && (
              <Button onPress={() => void record()}>
                {phase === 'unknown'
                  ? '重查原操作'
                  : '確認' + verb + ' ' + people + ' 人'}
              </Button>
            )}
          </div>
        </AdminSectionCard>
      )}
    </section>
  )
}

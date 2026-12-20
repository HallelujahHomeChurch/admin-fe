import { useStaffCopy } from '../../preferences/staff-copy'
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
  regular: number | null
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
  refresh?: () => void
}

function seats(n: number) {
  return Number.isSafeInteger(n) && n >= 0
}
export function RegistrationReview({
  allowed,
  contextVersion,
  item,
  decide,
  refresh,
}: Props) {
  const tr = useStaffCopy()

  if (!allowed || !contextVersion)
    return <p role="alert">{tr("沒有審核報名申請的權限。")}</p>
  if (!item) return <p role="status">{tr("目前沒有待審的逾期申請。")}</p>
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
    (regular !== null && !seats(regular)) ||
    (extra !== null && !seats(extra))
  )
    return <p role="alert">{tr("申請資料不完整，請重新查詢。")}</p>
  return (
    <Review
      key={JSON.stringify([contextVersion, event, entry])}
      item={item}
      decide={decide}
      refresh={refresh}
      contextVersion={contextVersion}
    />
  )
}

function Review({
  item: latest,
  refresh,
  decide,
  contextVersion,
}: {
  item: ReviewItem
  decide: Decide
  refresh?: () => void
  contextVersion: string
}) {
  const tr = useStaffCopy()

  // Pin the impact and reason to this entry until the original operation
  // has a definitive receipt. Refreshing the queue cannot reset an unknown result.
  const [snapshot, pin] = useState<ReviewItem>()
  const item = snapshot ?? latest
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
  const changed =
    latest.version !== version ||
    latest.revision !== revision ||
    latest.capacityVersion !== capacityVersion ||
    latest.people !== people ||
    latest.regular !== regular ||
    latest.extra !== extra ||
    latest.label !== item.label
  const normal = regular === null ? people : Math.min(people, regular)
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
  }, [phase, changed])
  const positive = reason === 'confirmed' || reason === 'organized'
  const negative =
    reason === 'ineligible' || (reason === 'capacity' && short > 0)
  function check(action: Action) {
    if (!reason || (action === 'approve' ? !positive || short > 0 : !negative))
      return
    pin({ ...latest })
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
    if (!command || pending.current || (phase === 'check' && changed)) return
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
      else if (result.status === 'forbidden' || result.status === 'stale')
        show(result.status)
      else show('unknown')
    } catch {
      if (!c.signal.aborted) show('unknown')
    } finally {
      stop()
      if (pending.current === c) pending.current = null
    }
  }
  if (
    phase === 'stale' ||
    phase === 'forbidden' ||
    (changed && (phase === 'edit' || phase === 'check'))
  )
    return (
      <>
        <p tabIndex={-1} role="alert" ref={focus}>
          {phase !== 'forbidden'
            ? tr("席位或申請狀態需要重新查詢，請先核對原操作。")
            : tr("審核權限已變更，請返回活動總覽。")}
        </p>
        {phase !== 'forbidden' && refresh && (
          <Button onPress={refresh}>{tr("重新查詢")}</Button>
        )}
      </>
    )
  const verb = command?.action === 'approve' ? '核准' : '婉拒'
  if (phase === 'done')
    return (
      <p role="status" tabIndex={-1} ref={focus}>{tr("已{0}整筆申請，共 {1} 人。", tr(verb), people)}</p>
    )
  return (
    <section className="page-stack registration-review">
      <AdminPageHeader
        title={tr("逾期審核")}
        description={tr("這筆申請已超過截止時間，請整筆處理。")}
      />
      <AdminSectionCard title={item.label}>
        <p tabIndex={-1} ref={phase === 'edit' ? focus : undefined}>{tr("1 件申請，共 {0} 人", people)}</p>
        <p>{tr("剩餘一般席位{0} ，額外席位 {1}。", regular === null ? tr("不限") : ' ' + regular + tr("席"), extra === null ? tr("不限") : ' ' + extra + tr("席"))}</p>
        <p>
          {short > 0
            ? tr("還缺") + ' ' + short + ' ' + tr("席，無法整筆核准。")
            : tr("核准將使用一般") + ' ' + normal + ' ' + tr("席、額外") + ' ' + additional + ' ' + tr("席。")}
        </p>
      </AdminSectionCard>
      {phase === 'edit' ? (
        <AdminSectionCard title={tr("決定如何處理")}>
          <Select
            label={tr("審核理由")}
            placeholder={tr("請選擇理由")}
            items={reasons.filter((r) => r.id !== 'capacity' || short > 0).map(r => ({...r, label: tr(r.label)}))}
            selectedKey={reason}
            onSelectionChange={(id) =>
              setReason(reasons.find((r) => r.id === id)?.id)
            }
          />
          <p>
            {tr("已核實的申請可核准。若資格不符或席位不足，請選擇對應的婉拒理由。")}
          </p>
          <div className="registration-review-actions">
            <Button
              isDisabled={!!short || !positive}
              onPress={() => check('approve')}
            >
              {tr("核對整筆核准")}
            </Button>
            <Button
              variant="secondary"
              isDisabled={!negative}
              onPress={() => check('reject')}
            >
              {tr("核對整筆婉拒")}
            </Button>
          </div>
        </AdminSectionCard>
      ) : (
        <AdminSectionCard title={tr('整筆{0}', tr(verb))}>
          <p
            tabIndex={-1}
            ref={focus}
            role={phase === 'unknown' ? 'alert' : 'status'}
          >
            {phase === 'unknown'
              ? tr("結果尚未確認，請重查原操作。")
              : phase === 'busy'
                ? tr("正在核對申請…")
                : tr('審核理由為「{0}」。', tr(reasons.find(r => r.id === command?.reason)?.label ?? ''))}
          </p>
          <div className="registration-review-actions">
            {phase === 'check' && (
              <Button
                variant="secondary"
                onPress={() => {
                  pin(undefined)
                  show('edit')
                }}
              >
                {tr("返回修改")}
              </Button>
            )}
            {phase !== 'busy' && (
              <Button onPress={() => void record()}>
                {phase === 'unknown'
                  ? tr("重查原操作")
                  : tr('確認{0} {1} 人', tr(verb), people)}
              </Button>
            )}
          </div>
        </AdminSectionCard>
      )}
    </section>
  )
}

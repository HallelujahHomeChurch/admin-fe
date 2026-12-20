import { useStaffCopy } from '../../preferences/staff-copy'
import { Button } from '@hallelujahhomechurch/ui'
import {
  BusFront,
  ClipboardCheck,
  Clock3,
  FileCheck2,
  Wallet,
} from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AdminPageHeader,
  AdminSectionCard,
  AdminStatLinkCard,
} from '../../components/patterns'
import './overview.css'

type Right =
  | 'people'
  | 'settings'
  | 'review'
  | 'finance'
  | 'documents'
  | 'shuttle'
  | 'checkIn'
  | 'summary'
type Scope = { event: string; contextVersion: string }
type Snapshot = Scope & {
  asOf: string
  overdue?: { requests: number; people: number }
  outstanding?: { people: number; balance: number }
  documents?: number
  outbound?: number
  inbound?: number
  confirmed?: number
}
// The adapter requests a fresh field-authorized projection. Missing metrics
// mean unavailable. Navigation must recheck permission on the destination.
export type OverviewSource = (
  scope: Scope,
  signal: AbortSignal,
) => Promise<Snapshot>
type Props = Scope & {
  title: string
  allowed: readonly Right[]
  read: OverviewSource
}
const eventId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const count = (n: unknown) =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0

export function RegistrationOverview(props: Props) {
  const tr = useStaffCopy()

  if (
    !props.allowed.some((right) =>
      [
        'people',
        'settings',
        'review',
        'shuttle',
        'checkIn',
        'summary',
      ].includes(right),
    ) ||
    !eventId.test(props.event) ||
    !props.contextVersion
  )
    return <p role="alert">{tr("無法查看這個活動。")}</p>
  return (
    <Overview
      {...props}
      key={JSON.stringify([props.event, props.contextVersion, props.allowed])}
    />
  )
}
function Overview({ event, contextVersion, allowed, title, read }: Props) {
  const tr = useStaffCopy()

  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const request = useEffectEvent((scope: Scope, signal: AbortSignal) =>
    read(scope, signal),
  )
  const has = (right: Right) => allowed.includes(right)
  const root = '/registrations/' + event
  const showTasks =
    has('review') ||
    has('shuttle') ||
    (has('people') && (has('finance') || has('documents')))
  const needsSnapshot = showTasks || has('summary')
  useEffect(() => {
    if (!needsSnapshot) return
    const controller = new AbortController()
    const { signal } = controller
    const fetchTasks = async () => {
      try {
        const data = await request({ event, contextVersion }, signal)
        if (signal.aborted) return
        if (
          data.event !== event ||
          data.contextVersion !== contextVersion ||
          !Number.isFinite(Date.parse(data.asOf))
        )
          throw Error()
        setSnapshot(data)
      } catch {
        if (!signal.aborted) setFailed(true)
      }
    }
    void fetchTasks()
    return () => controller.abort()
  }, [event, contextVersion, retry, needsSnapshot])
  const review = has('review') && snapshot?.overdue
  const bill = has('people') && has('finance') && snapshot?.outstanding
  const tasks = snapshot && (
    <>
      {has('review') &&
        (review && count(review.requests) && count(review.people) ? (
          <AdminStatLinkCard
            to={root + '/review?status=overdue'}
            icon={<Clock3 />}
            label={tr("逾期審核")}
            description={tr("涉及") + ' ' + review.people + ' ' + tr("人")}
            count={tr('{0} 件', review.requests)}
          />
        ) : (
          <p>{tr("暫時無法取得審核件數。")}</p>
        ))}
      {has('people') &&
        has('finance') &&
        (bill && count(bill.people) && count(bill.balance) ? (
          <AdminStatLinkCard
            to={root + '/people?status=outstanding'}
            icon={<Wallet />}
            label={tr("未繳清")}
            description={'NT$ ' + bill.balance.toLocaleString('zh-TW')}
            count={tr('{0} 人', bill.people)}
          />
        ) : (
          <p>{tr("暫時無法取得未收金額。")}</p>
        ))}
      {has('people') &&
        has('documents') &&
        (count(snapshot.documents) ? (
          <AdminStatLinkCard
            to={root + '/people?status=passport_pending'}
            icon={<FileCheck2 />}
            label={tr("待補件")}
            count={tr('{0} 人', snapshot.documents)}
            tone="teal"
          />
        ) : (
          <p>{tr("暫時無法取得補件人數。")}</p>
        ))}
      {has('shuttle') &&
        (['outbound', 'inbound'] as const).map((direction) => {
          const label = tr(direction === 'outbound' ? '去程待分車' : '回程待分車')
          return count(snapshot[direction]) ? (
            <AdminStatLinkCard
              key={direction}
              to={
                root + '/assign?direction=' + direction + '&status=unassigned'
              }
              icon={<BusFront />}
              label={label}
              tone="teal"
              count={tr('{0} 人', snapshot[direction])}
            />
          ) : (
            <p key={direction}>{tr("{0}人數暫時無法取得。", label)}</p>
          )
        })}
    </>
  )
  return (
    <section className="registration-overview page-stack">
      <AdminPageHeader title={title} eyebrow={tr("活動總覽")} />
      <nav aria-label={tr("活動工作區")}>
        <Link aria-current="page" to={root}>
          {tr("總覽")}
        </Link>
        {has('people') && <Link to={root + '/people'}>{tr("名冊")}</Link>}
        {has('settings') && <Link to={root + '/settings'}>{tr("設定")}</Link>}
      </nav>
      {!needsSnapshot ? null : failed ? (
        <div role="alert">
          {tr("無法取得最新待辦。")}
          <Button
            onPress={() => {
              setFailed(false)
              setRetry((v) => v + 1)
            }}
          >
            {tr("重新載入")}
          </Button>
        </div>
      ) : !snapshot ? (
        <p role="status">{tr("正在讀取待辦…")}</p>
      ) : (
        showTasks && (
          <AdminSectionCard
            title={tr("待辦")}
            description={
              tr("更新於") + ' ' +
              new Date(snapshot.asOf).toLocaleString(tr.locale, {
                timeZone: 'Asia/Taipei',
              }) +
              tr("（台灣時間）")
            }
          >
            <div className="registration-tasks">{tasks}</div>
          </AdminSectionCard>
        )
      )}
      {has('checkIn') && (
        <AdminStatLinkCard
          to={root + '/scan'}
          label={tr("現場報到")}
          description={tr("掃描報到碼或查找姓名")}
          icon={<ClipboardCheck />}
          tone="neutral"
        />
      )}

      {has('summary') && snapshot && (
        <details>
          <summary>{tr("報名統計")}</summary>
          <p>
            {count(snapshot.confirmed)
              ? tr("已確認") + ' ' + snapshot.confirmed + ' ' + tr("人")
              : tr("暫時無法取得確認人數。")}
          </p>
        </details>
      )}
    </section>
  )
}

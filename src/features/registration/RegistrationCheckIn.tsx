import { useStaffCopy } from '../../preferences/staff-copy'
import { Button, TextField, Label, Input } from '@hallelujahhomechurch/ui'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AdminPageHeader, AdminSectionCard } from '../../components/patterns'
import './check-in.css'

type Person = { id: string; label: string }
type Scope = { event: string; version: string }
type Target = { code: string } | { personId: string }
type Arrival = { checkedAt: string; duplicate: boolean; total: number }
type Blocked = 'stale' | 'forbidden'
export interface CheckInSource {
  // Only event-local, uniquely distinguishable labels from a fresh authorized lookup.
  find(
    scope: Scope & { search: string },
    signal: AbortSignal,
  ): Promise<readonly Person[] | Blocked | 'incomplete'>
  arrive(scope: Scope & Target, signal: AbortSignal): Promise<Arrival | Blocked>
  scan(video: HTMLVideoElement, signal: AbortSignal): Promise<string>
}
// Replace this opaque session version on every identity or grant change.
type Props = Scope & {
  personLabel?: '姓名' | '報名識別碼'
  sessionVersion: string
  allowed: boolean
  title: string
  source: CheckInSource
}
const opaque = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const valid = (s: string) =>
  opaque.test(s) && s !== '00000000-0000-0000-0000-000000000000'
export function RegistrationCheckIn(props: Props) {
  const tr = useStaffCopy()

  if (!props.sessionVersion || !props.allowed || !props.event || !props.version)
    return <p role="alert">{tr("沒有這個活動的報到權限。")}</p>
  return (
    <Desk
      {...props}
      key={JSON.stringify([props.event, props.version, props.sessionVersion])}
    />
  )
}
function Desk({ personLabel = '姓名', event, version, title, source }: Props) {
  const tr = useStaffCopy()

  const scope = { event, version }
  const [search, setSearch] = useState('')
  const [people, setPeople] = useState<readonly Person[]>([])
  const [chosen, setChosen] = useState<Person | null>(null)
  const [stage, setStage] = useState<
    'idle' | 'camera' | 'finding' | 'saving' | 'blocked'
  >('idle')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const work = useRef<AbortController | null>(null)
  const confirm = useRef<HTMLHeadingElement>(null)
  const notice = useRef<HTMLParagraphElement>(null)
  const input = useRef<HTMLInputElement>(null)
  function clear() {
    work.current?.abort()
    work.current = null
    setChosen(null)
    setPeople([])
    setMessage('')
    setError('')
    setStage((current) => (current === 'blocked' ? 'blocked' : 'idle'))
  }
  // Suspense hides layout effects before passive cleanup. Cancel capture
  // at that boundary so an old pass cannot arrive on the previous event.
  useLayoutEffect(() => {
    function hide() {
      if (document.hidden) {
        work.current?.abort()
        work.current = null
        setStage('blocked')
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      clear()
      setSearch('')
    }
  }, [])
  useEffect(() => {
    if (chosen) confirm.current?.focus()
    else if (error || message) notice.current?.focus()
  }, [chosen, error, message])
  function blocked() {
    setPeople([])
    setSearch('')
    setChosen(null)
    setStage('blocked')
  }
  function start(next: 'camera' | 'finding' | 'saving') {
    clear()
    const controller = new AbortController()
    work.current = controller
    setStage(next)
    return controller
  }
  function finish(controller: AbortController) {
    if (work.current !== controller) return
    controller.abort()
    work.current = null
    setStage((current) => (current === 'blocked' ? 'blocked' : 'idle'))
  }
  async function find() {
    const name = search.trim()
    if (!name || work.current) return
    const controller = start('finding')
    try {
      const rows = await source.find(
        { ...scope, search: name },
        controller.signal,
      )
      if (controller.signal.aborted) return
      if (rows === 'incomplete') {
        setError(tr('名單不完整，請輸入完整的{0}或使用報到碼。', tr(personLabel)))
        return
      }
      if (typeof rows === 'string') {
        blocked()
        return
      }
      if (!rows.length) {
        setMessage(tr('找不到符合的報名者，請核對{0}與活動。', tr(personLabel)))
        return
      }
      if (
        rows.some((p) => !valid(p.id) || !p.label.trim()) ||
        new Set(rows.map((p) => p.id)).size !== rows.length ||
        new Set(rows.map((p) => p.label.trim())).size !== rows.length
      ) {
        setError(tr("無法分辨報名者，請改用報到碼或洽主辦同工。"))
        return
      }
      setPeople(rows)
    } catch {
      if (!controller.signal.aborted) setError(tr("查詢失敗，請重新查找。"))
    } finally {
      finish(controller)
    }
  }
  async function arrive(controller: AbortController, target: Target) {
    if (controller.signal.aborted) return
    setStage('saving')
    setSearch('')
    try {
      const result = await source.arrive(
        { ...scope, ...target },
        controller.signal,
      )
      if (controller.signal.aborted) return
      if (typeof result === 'string') {
        blocked()
        return
      }
      const when = new Date(result.checkedAt)
      if (
        !Number.isSafeInteger(result.total) ||
        result.total < 1 ||
        typeof result.duplicate !== 'boolean' ||
        !Number.isFinite(when.getTime())
      )
        throw new Error()
      const stamp = when.toLocaleString(tr.locale, {
        timeZone: 'Asia/Taipei',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
      setMessage(
        (result.duplicate ? tr("已報到過，不會重複計人。") : tr("已完成報到。")) +
          tr('首次報到時間（台灣）{0}，共 {1} 人。', stamp, result.total),
      )
    } catch {
      if (!controller.signal.aborted)
        setError(tr("尚未確認報到結果。請重新掃描或查找同一人，系統只會計一次。"))
    } finally {
      finish(controller)
    }
  }
  async function capture() {
    if (!video.current || work.current) return
    const controller = start('camera')
    setSearch('')
    try {
      const code = await source.scan(video.current, controller.signal)
      if (controller.signal.aborted) return
      if (!valid(code)) {
        setError(tr("報到碼無效，請一次只掃一個碼。"))
        return
      }
      await arrive(controller, { code })
    } catch {
      if (!controller.signal.aborted) setError(tr('無法使用相機，請改用{0}查找。', tr(personLabel)))
    } finally {
      finish(controller)
    }
  }
  if (stage === 'blocked')
    return <p role="alert">{tr("請重新開啟活動，確認目前的報到權限及名單。")}</p>
  const busy = stage !== 'idle'
  return (
    <section className="page-stack registration-check-in">
      <AdminPageHeader
        title={tr("現場報到")}
        eyebrow={title}
        description={tr("每人一碼。重複報到會顯示第一次的時間。")}
      />
      {error ? (
        <p tabIndex={-1} ref={notice} role="alert">
          {tr(error)}
        </p>
      ) : message ? (
        <p tabIndex={-1} ref={notice} role="status">
          {tr(message)}
        </p>
      ) : null}
      {stage === 'saving' && <p role="status">{tr("確認報到中，請稍候。")}</p>}
      <AdminSectionCard
        title={tr("掃描報到碼")}
        description={tr("請對準一人的報到碼，辨識成功就會直接報到。")}
      >
        <video
          ref={video}
          muted
          playsInline
          hidden={stage !== 'camera'}
          aria-label={tr("報到碼取景")}
        />
        {stage === 'camera' ? (
          <Button onPress={clear}>{tr("停止掃描")}</Button>
        ) : (
          <Button onPress={capture} isDisabled={busy || !!chosen}>
            {tr("開啟相機")}
          </Button>
        )}
      </AdminSectionCard>
      <AdminSectionCard
        title={tr('{0}查找', tr(personLabel))}
        description={tr("沒有報到碼也可以查找。請先核對本人，再確認報到。")}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void find()
          }}
        >
          <TextField
            value={search}
            onChange={(value) => {
              clear()
              setSearch(value)
            }}
            isDisabled={busy}
          >
            <Label>{tr(personLabel)}</Label>
            <Input ref={input} autoComplete="off" maxLength={100} />
          </TextField>
          <Button
            type="submit"
            variant="secondary"
            isDisabled={busy || !search.trim()}
          >
            {tr("查找")}
          </Button>
        </form>
        {stage === 'finding' && <p role="status">{tr("正在查找…")}</p>}
        {chosen ? (
          <div>
            <h3 ref={confirm} tabIndex={-1}>{tr("為{0}報到？", chosen.label)}</h3>
            <div className="check-in-actions">
              <Button
                variant="secondary"
                onPress={() => {
                  setChosen(null)
                  input.current?.focus()
                }}
              >
                {tr("返回查找")}
              </Button>
              <Button
                onPress={() => {
                  if (!work.current)
                    void arrive(start('saving'), { personId: chosen.id })
                }}
              >
                {tr("確認報到")}
              </Button>
            </div>
          </div>
        ) : (
          people.length > 0 && (
            <>
              <p role="status">{tr("找到 {0} 人，請選擇一人。", people.length)}</p>
              <ul>
                {people.map((p) => (
                  <li key={p.id}>
                    <Button variant="secondary" onPress={() => setChosen(p)}>{tr("選擇{0}", p.label)}</Button>
                  </li>
                ))}
              </ul>
            </>
          )
        )}
      </AdminSectionCard>
    </section>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Button, Field, StatusBadge } from '@hallelujahhomechurch/ui'
import { generatePath, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../auth/auth-context'
import { hasConsoleAccess } from '../../../lib/access-control'
import { AssistantShell } from '../StaffAssistant'
import styles from '../assistant.module.css'
import { areas, available, currentTopic, type Topic } from './catalog'
import { confirmedOption, resolve } from './resolve'
import { useLineHarnessApi } from '../../../lib/use-line-harness-api'
import { AgentPanel } from './agent/AgentPanel'
import { canUse } from './agent/core'
import { plan, registry, selectSuggestion } from './agent/planner'
import type { Context, Tool } from './agent/types'
import { tasksFor, source, type Task } from './tools'

type Props = { correction: boolean; sandbox: boolean; remote: boolean }
type Suggest = (codes: readonly string[], signal: AbortSignal) => Promise<unknown>

export function ConsoleAssistant({ correction, sandbox, remote }: Props) {
  const auth = useAuth()
  const { profile, operationsAccess, cmsApi } = auth
  const location = useLocation()
  if (
    auth.status !== 'authenticated' ||
    auth.isBootstrapping ||
    auth.authorizationStatus !== 'available' ||
    !profile?.is_active || !profile.is_email_verified ||
    !profile.permissions?.includes('cms:staff-assistant:use') ||
    !hasConsoleAccess(profile, operationsAccess) ||
    location.pathname === '/forbidden'
  )
    return null
  const visible = available(auth, correction, sandbox)
  if (!visible.length) return null
  const current = currentTopic(location.pathname, location.search)
  const suggest: Suggest | undefined =
    remote && 'suggestConsoleTask' in cmsApi
      ? (codes, signal) => cmsApi.suggestConsoleTask(codes, signal)
      : undefined
  // React scope only. None of this data is sent with a model request.
  const key = JSON.stringify([
    location.key,
    profile.id,
    profile.roles,
    profile.is_email_verified,
    profile.permissions,
    operationsAccess?.status === 'available' ? operationsAccess.snapshot.version : operationsAccess?.status,
    visible,
    !!suggest,
  ])
  return (
    <AssistantShell key={key}>
      {(close) => (
        <ConsolePanel
          visible={visible}
          current={current && visible.includes(current) ? current : undefined}
          suggest={suggest}
          close={close}
        />
      )}
    </AssistantShell>
  )
}

interface Result {
  title: string
  detail?: string
  source?: string
  open?: Task
  steps?: string[]
  choices?: Task[]
  tools?: Tool[]
  bookingKind?: Context['bookingKind']
  initial?: string
}
const groups: [string, Topic[]][] = [
  [
    '網站與影音',
    ['pages', 'legal', 'news', 'bulletins', 'recordings', 'analytics', 'live', 'paper_trace', 'video_trace'],
  ],
  ['聚會與預約', ['meetings', 'resources', 'bookings', 'rosters']],
  ['會籍與帳號', ['members', 'units', 'users', 'roles', 'principals', 'audit', 'correction']],
  ['通知與 LINE', ['notifications', 'schedules', 'files', 'groups']],
  ['其他功能', ['overview', 'donations']],
]

export function ConsolePanel({
  visible,
  current,
  suggest,
  close,
}: {
  visible: Topic[]
  current?: Topic
  suggest?: Suggest
  close: () => void
}) {
  const clients = useAuth()
  const line = useLineHarnessApi()
  const ctx = { ...clients, line }
  const tools = registry.filter((t) => visible.includes(t.topic) && canUse(ctx, t))
  const [active, setActive] = useState<{ tool: Tool; bookingKind?: Context['bookingKind']; initial?: string }>()
  const navigate = useNavigate()
  const tasks = tasksFor(visible)
  const [input, setInput] = useState('')
  const [result, setResult] = useState<Result>()
  const [subject, setSubject] = useState<Topic>()
  const [busy, setBusy] = useState('')
  const pending = useRef<AbortController | null>(null)
  const until = useRef(0)
  const status = useRef<HTMLDivElement>(null)
  const start = useRef<HTMLHeadingElement>(null)
  const reset = () => {
    setResult(undefined)
    setActive(undefined)
    setSubject(undefined)
    setInput('')
    until.current = 0
  }
  const expire = () => {
    setSubject(undefined)
    setResult({ title: '資料已過期，請重新詢問' })
  }
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    if (!result) {
      if (!busy) start.current?.focus()
      return
    }
    status.current?.focus()
    if (!result.open && !result.choices?.length && !result.tools?.length) return
    const timer = window.setTimeout(expire, Math.max(0, until.current - Date.now()))
    return () => window.clearTimeout(timer)
  }, [result, busy])
  const focus = subject ?? current
  const first = tasks.filter((t) => t.topic === focus)
  const popular = [
    'bookings.attention',
    'bulletins.drafts',
    'news.drafts',
    'notifications.delivery',
    'meetings.total',
    'members.guide',
    'files.guide',
  ]
  const starters = [
    ...new Set([
      ...first,
      ...popular.map((k) => tasks.find((t) => t.id === k)).filter((t): t is Task => !!t),
      ...tasks,
    ]),
  ].slice(0, 4)

  async function run(label: string, work: (signal: AbortSignal) => Promise<Result>, fallback: Result) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(label)
    setResult(undefined)
    const timer = window.setTimeout(() => controller.abort(), 8000)
    try {
      const next = await Promise.race([
        work(controller.signal),
        new Promise<never>((_, reject) =>
          controller.signal.addEventListener('abort', () => reject(), { once: true }),
        ),
      ])
      if (!controller.signal.aborted) setResult(next)
    } catch {
      setResult(fallback)
    } finally {
      window.clearTimeout(timer)
      pending.current = null
      setBusy('')
    }
  }

  function choose(id: string, fromResult = false) {
    if (pending.current) return
    if (fromResult && Date.now() >= until.current) return expire()
    const task = tasks.find((t) => t.id === id)
    if (!task) return reset()
    setInput('')
    setSubject(task.topic)
    until.current = Date.now() + 120000
    if (!task.read) {
      setResult({
        title: areas[task.topic].label,
        steps: areas[task.topic].steps,
        open: task,
        tools: tools.filter((t) => t.topic === task.topic),
        choices: tasks.filter((t) => t.topic === task.topic && t.read),
      })
      return
    }
    const read = task.read
    void run(
      '正在核對資料…',
      async (signal) => {
        const answer = await read(clients, signal)
        return { ...answer, source: source(task, answer.stamp), open: task }
      },
      { title: '目前無法核對資料', detail: '請確認權限或稍後重試。原頁內容會保留。' },
    )
  }

  function ask() {
    if (pending.current) return
    const operation = plan(input, tools, focus)
    if (operation) {
      setInput('')
      setSubject(operation.topic)
      until.current = Date.now() + 120000
      const bookingKind: Context['bookingKind'] = operation.codes.includes('venue')
        ? 'venue'
        : operation.codes.includes('vehicle')
          ? 'vehicle'
          : undefined
      const manual = { bookingKind, title: '選擇要處理的工作', tools: operation.tools, initial: operation.initial }
      if (!suggest) return setResult(manual)
      void run(
        '正在比對操作…',
        async (signalForPlan) => {
          const matches = selectSuggestion(operation, await suggest(operation.codes, signalForPlan))
          return matches ? { ...manual, title: '請核對要執行的工作', tools: matches } : manual
        },
        manual,
      )
      return
    }
    const proposal = resolve(input, tasks, focus)
    setInput('')
    setSubject(proposal.topic)
    until.current = Date.now() + 120000
    if (proposal.exact) return choose(proposal.exact.id)
    const { codes, title, choices } = proposal
    if (!suggest || !codes) return setResult({ title, choices })
    const fallback = { title: '請直接選擇工作', detail: 'AI 未能確認，仍可使用下列功能。', choices }
    void run(
      '正在比對工作…',
      async (signal) => {
        const option = confirmedOption(await suggest(codes, signal), proposal)
        return option
          ? { title: '想做的是這一項嗎？', detail: '選擇後才會開啟說明或查詢資料。', choices: [option] }
          : fallback
      },
      fallback,
    )
  }

  function open(id: string) {
    const task = tasks.find((t) => t.id === id)
    if (!task || Date.now() >= until.current) return expire()
    close()
    // All destinations are fixed in the registry. Native router blockers
    // still own unsaved changes, confirmations and cancellation.
    navigate(task.path)
  }

  if (active && tools.includes(active.tool)) {
    return (
      <AgentPanel
        ctx={{ ...ctx, bookingKind: active.bookingKind }}
        tool={active.tool}
        initial={active.initial}
        cancel={reset}
        openNative={(user) => {
          if (!tools.includes(active.tool)) return reset()
          const path =
            active.tool.topic === 'users' && user && /^[a-zA-Z0-9_-]{1,80}$/.test(user)
              ? generatePath('/users/:userId', { userId: user })
              : areas[active.tool.topic].path
          close()
          navigate(path)
        }}
      />
    )
  }
  function begin(tool: Tool) {
    if (pending.current || !tools.includes(tool)) return
    if (result && Date.now() >= until.current) return expire()
    setActive({ tool, bookingKind: result?.bookingKind, initial: result?.initial })
    setResult(undefined)
    setInput('')
  }
  return (
    <div className={styles.panel}>
      <p className={styles.meta}>{current ? areas[current].label : '後台工作'} · 僅顯示可用功能</p>
      <div className={styles.answer} ref={status} tabIndex={-1}>
        <div role="status" aria-live="polite" aria-atomic="true">
          {busy}
          {result && (
            <section className={styles.result}>
              {result.source && <StatusBadge>查詢結果</StatusBadge>}
              <h3>{result.title}</h3>
              {result.steps && (
                <ol>
                  {result.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              )}
              {result.detail && <p>{result.detail}</p>}
              {result.source && <p className={styles.meta}>{result.source}</p>}
            </section>
          )}
        </div>
      </div>
      {!busy && (
        <>
          {!result && (
            <h3 tabIndex={-1} ref={start}>
              今天想做什麼？
            </h3>
          )}
          {(result?.choices ?? (result ? [] : starters)).map((t) => (
            <Button key={t.id} variant="secondary" onPress={() => choose(t.id, !!result)}>
              {t.label}
            </Button>
          ))}
          {result?.tools?.map((tool) => (
            <Button key={tool.id} variant="secondary" onPress={() => begin(tool)}>
              {tool.label}
            </Button>
          ))}
          {result?.open && (
            <Button onPress={() => open(result.open!.id)}>前往{areas[result.open.topic].label}</Button>
          )}
          {!result && tools.length > 0 && (
            <details>
              <summary>交辦工作（{tools.length}）</summary>
              <p className={styles.meta}>先選工作、填寫資料，再核對影響。只有按下確認才會送出變更。</p>
              {groups.map(([group, topics]) => {
                const actions = tools.filter((t) => topics.includes(t.topic))
                return actions.length ? (
                  <section key={group}>
                    <h3>{group}</h3>
                    {actions.map((t) => (
                      <Button variant="outline" key={t.id} onPress={() => begin(t)}>
                        {t.label}
                      </Button>
                    ))}
                  </section>
                ) : null
              })}
            </details>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              ask()
            }}
          >
            <Field
              label={subject ? '繼續詢問 · ' + areas[subject].label : '輸入問題'}
              description={
                tools.length
                  ? '例如「新增消息草稿」或「核准預約」。請勿輸入個資，AI 只會收到工作代碼。'
                  : suggest
                    ? '請勿輸入個資。AI 只收到工作主題與用途代碼。'
                    : '請勿輸入個資。可查詢統計或詢問操作步驟。'
              }
              maxLength={100}
              autoComplete="off"
              value={input}
              onChange={setInput}
            />
            <Button type="submit" isDisabled={!input.trim()}>
              詢問
            </Button>
          </form>
          {result && (
            <Button variant="ghost" onPress={reset}>
              重新提問
            </Button>
          )}
          <p className={styles.meta}>依功能找工作</p>
          {groups.map(([group, topics]) => {
            const allowed = topics.filter((t) => visible.includes(t))
            return allowed.length ? (
              <details key={group}>
                <summary>{group}</summary>
                {allowed.map((t) => (
                  <Button key={t} variant="secondary" onPress={() => choose(t + '.guide')}>
                    {areas[t].label}
                  </Button>
                ))}
              </details>
            ) : null
          })}
        </>
      )}
    </div>
  )
}

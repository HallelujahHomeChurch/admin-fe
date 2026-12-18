import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Drawer, EmptyState, Field, StatusBadge } from '@hallelujahhomechurch/ui'
import { CircleHelp } from 'lucide-react'
import type { Answer, AssistantModule, AssistantProps, Reply } from './contract'
import styles from './assistant.module.css'

const errors = {
  forbidden: '目前沒有這項權限',
  stale: '資料已變更，請重新查詢',
  unavailable: '助理暫時無法使用',
  unsupported: '目前無法處理這項工作',
}
function failure(status: keyof typeof errors) {
  return { title: errors[status], detail: '請回原頁繼續操作，已填寫的內容會保留。', stop: true }
}

type Props<I> = AssistantProps<I> & { feature: AssistantModule<I> }

export function AssistantDrawer<I>(props: Props<I>) {
  const { context, onClose } = props
  const key = JSON.stringify([
    context.module,
    context.page,
    context.contextVersion,
    context.hasFilter,
    context.allowedKeys,
    Boolean(props.onSuggest),
  ])
  return (
    <AssistantShell onClose={onClose}>{(close) => <Panel key={key} {...props} close={close} />}</AssistantShell>
  )
}

export function AssistantShell({
  children,
  onClose,
}: {
  children: (close: () => void) => ReactNode
  onClose?: () => void
}) {
  return (
    <Drawer
      title="同工助理"
      closeLabel="關閉助理"
      placement="right"
      onOpenChange={onClose ? (open) => { if (!open) onClose() } : undefined}
      trigger={
        <Button variant="ghost" size="lg" aria-label="助理" className={styles.trigger}>
          <CircleHelp size={18} aria-hidden />
          <span>助理</span>
        </Button>
      }
    >
      {children}
    </Drawer>
  )
}

function Panel<I>({ feature, context, onRequest, onSuggest, onOpen, close }: Props<I> & { close: () => void }) {
  const [input, setInput] = useState('')
  const [reply, setReply] = useState<Reply<I>>()
  const [loading, setLoading] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const deadline = useRef(0)
  const busy = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const pending = useRef<AbortController | undefined>(undefined)
  const active = useRef(true)
  const start = useRef<HTMLHeadingElement>(null)
  const status = useRef<HTMLDivElement>(null)
  const version = context.contextVersion
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      pending.current?.abort()
      window.clearTimeout(timer.current)
    }
  }, [])
  useEffect(() => {
    if (reply) status.current?.focus()
    else if (!loading) start.current?.focus()
  }, [reply, loading])

  function reset() {
    if (busy.current) return
    window.clearTimeout(timer.current)
    deadline.current = 0
    setReply(undefined)
    setInput('')
    setConfirm(false)
  }

  function expire() {
    setConfirm(false)
    setReply(failure('stale'))
  }

  async function submit() {
    if (busy.current) return
    const intent = feature.identify(input)
    if (intent || !onSuggest || !feature.suggestion) return ask(intent)
    const codes = feature.terms?.(input)
    if (!codes) return ask()
    busy.current = true
    setInput('')
    setLoading(true)
    const controller = new AbortController()
    pending.current = controller
    const until = Date.now() + 120_000
    const manual = feature.local()
    try {
      const result = await Promise.race([
        onSuggest(codes, controller.signal),
        new Promise<never>((_, reject) => {
          timer.current = window.setTimeout(() => {
            controller.abort()
            reject()
          }, 8000)
        }),
      ])
      if (!active.current) return
      window.clearTimeout(timer.current)
      if (Date.now() >= until) return expire()
      const option = feature.suggestion(codes, result)
      if (!option || !feature.allowed(option.intent)) return setReply(manual)
      deadline.current = until
      timer.current = window.setTimeout(expire, until - Date.now())
      setReply({ title: '想查的是這一項嗎？', detail: '確認後才會查詢。', choices: [option] })
    } catch {
      window.clearTimeout(timer.current)
      if (active.current) setReply(manual)
    } finally {
      pending.current = undefined
      busy.current = false
      if (active.current) setLoading(false)
    }
  }

  async function ask(intent?: I) {
    if (busy.current) return
    setInput('')
    setConfirm(false)
    if (deadline.current && Date.now() >= deadline.current) return expire()
    const local = feature.local(intent)
    if (local) return setReply(local)
    if (!intent || !feature.allowed(intent, reply)) return setReply(failure('forbidden'))
    busy.current = true
    setLoading(true)
    setReply(undefined)
    window.clearTimeout(timer.current)
    const until = deadline.current || Date.now() + 120_000
    try {
      const result = await Promise.race([
        onRequest(intent, version),
        new Promise<Answer>((_, reject) => {
          timer.current = window.setTimeout(reject, 8000)
        }),
      ])
      if (!active.current) return
      window.clearTimeout(timer.current)
      if (result.contextVersion !== version || Date.now() >= until) return expire()
      if (result.status === 'ok' || result.status === 'empty') {
        const next = feature.answer(intent, result)
        setReply(next)
        if (next.choices || next.open) {
          deadline.current = until
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(expire, until - Date.now())
        }
      } else {
        setReply(failure(Object.hasOwn(errors, result.status) ? result.status : 'unavailable'))
      }
    } catch {
      window.clearTimeout(timer.current)
      setReply(failure('unavailable'))
    } finally {
      busy.current = false
      setLoading(false)
    }
  }

  async function open() {
    if (busy.current || !reply?.open) return
    if (Date.now() >= deadline.current) return expire()
    if (context.dirty && !confirm) return setConfirm(true)
    busy.current = true
    try {
      await onOpen(reply.open.intent, version)
      if (active.current) close()
    } catch (error) {
      window.clearTimeout(timer.current)
      setReply(failure(error === 'stale' || error === 'forbidden' ? error : 'unavailable'))
      setConfirm(false)
    } finally {
      busy.current = false
    }
  }

  return (
    <div className={styles.panel}>
      <p className={styles.meta}>{feature.page}</p>
      <div ref={status} tabIndex={-1} className={styles.answer}>
        <div role="status" aria-live="polite" aria-atomic="true">
          {loading && '正在核對資料…'}
          {reply &&
            (reply.stop ? (
              <EmptyState title={reply.title} description={reply.detail} />
            ) : (
              <section className={styles.result}>
                {reply.open && <StatusBadge>待核對</StatusBadge>}
                <h3>{reply.title}</h3>
                {reply.detail && <p>{reply.detail}</p>}
              </section>
            ))}
          {reply?.source && <p className={styles.meta}>{reply.source}</p>}
        </div>
      </div>
      {!loading && !reply && (
        <>
          <h3 ref={start} tabIndex={-1}>
            今天想做什麼？
          </h3>
          {feature.suggestions.slice(0, 5).map(({ label, intent }) => (
            <Button key={label} variant="secondary" onPress={() => ask(intent)}>
              {label}
            </Button>
          ))}
          {feature.suggestions.length > 5 && (
            <Button variant="ghost" onPress={() => ask()}>
              查看所有工作
            </Button>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <Field
              label="輸入問題"
              description={
                onSuggest ? '請勿輸入個資。需要 AI 協助時，只傳送工作關鍵詞。' : '請勿輸入姓名、證件或聯絡資料。'
              }
              value={input}
              onChange={setInput}
              maxLength={80}
              autoComplete="off"
            />
            <Button type="submit" isDisabled={!input.trim()}>
              詢問
            </Button>
          </form>
        </>
      )}
      {reply?.choices?.map(({ label, intent }) => (
        <Button key={label} variant="secondary" onPress={() => ask(intent)}>
          {label}
        </Button>
      ))}
      {reply?.open &&
        (confirm ? (
          <>
            <p role="alert">原頁有尚未儲存的內容。要繼續編輯嗎？</p>
            <Button autoFocus onPress={close}>
              繼續編輯
            </Button>
            <Button variant="secondary" onPress={open}>
              前往原功能核對
            </Button>
          </>
        ) : (
          <Button onPress={open}>{reply.open.label}</Button>
        ))}
      {reply && (
        <>
          <Button variant="secondary" onPress={reset}>
            重新提問
          </Button>
          <Button variant="ghost" onPress={close}>
            回到原頁
          </Button>
        </>
      )}
    </div>
  )
}

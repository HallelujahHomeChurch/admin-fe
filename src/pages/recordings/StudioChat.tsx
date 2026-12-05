import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {Avatar} from '@hallelujahhomechurch/ui'
import {ArrowDown, BadgeCheck, MessageSquare, SendHorizontal} from 'lucide-react'
import {useAuth} from '../../auth/auth-context'
import {useLocale} from '../../preferences/locale-context'
import {useChatSetting} from './use-chat-setting'
import {ChatSettingControl} from './StudioChatSetting'
import {readChatStream, type StudioChatMessage} from './studio-chat-stream'
import {chatText} from './studio-chat-labels'
import './studio-chat.css'

const channel = '哈利路亞家教會'
// The console ships the same church logo as www under its own image policy.
const logo = '/assets/brand/logo.png'

export function StudioChat({room, live, ended, editable}: {room: string; live: boolean; ended: boolean; editable: boolean}) {
  const {locale} = useLocale(), t = chatText[locale]
  const setting = useChatSetting(room)
  return <aside className="studio-chat" aria-label={t.title}>
    <div className="studio-chat-heading"><header><MessageSquare size={19} aria-hidden="true"/><h2>{t.title}</h2></header>
    <ChatSettingControl setting={setting} editable={editable}/></div>
    {setting.enabled && live ? <ChatConversation room={room} editable={editable}/> :
      <div className="studio-chat-empty">{setting.enabled === false ? t.closed : setting.enabled ? ended ? t.ended : t.waiting : null}</div>}
  </aside>
}

function ChatConversation({room, editable}: {room: string; editable: boolean}) {
  const {cmsApi} = useAuth(), {locale} = useLocale(), t = chatText[locale]
  const clock = useMemo(() => new Intl.DateTimeFormat(locale, {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}), [locale])
  const [connection, setConnection] = useState<'connecting'|'open'|'reconnecting'|'unavailable'>('connecting')
  const [retry, setRetry] = useState(0)
  const [messages, setMessages] = useState<StudioChatMessage[]>([])
  const [frozen, setFrozen] = useState<StudioChatMessage[] | null>(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<'failed'|'limited'|'denied'|'unavailable'|null>(null)
  const input = useRef<HTMLTextAreaElement>(null), list = useRef<HTMLDivElement>(null)
  const attempt = useRef<{text: string; key: string} | null>(null)
  const sendingRequest = useRef<AbortController | null>(null)
  const cursor = useRef('')
  useEffect(() => () => sendingRequest.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController(), signal = controller.signal
    let timer = 0, failures = 0
    async function connect() {
      try {
        const started = Date.now()
        const response = await cmsApi.broadcastChatEvents(room, cursor.current, signal)
        if (signal.aborted) return
        if ([401,403,404,410].includes(response.status)) {
          setConnection('unavailable'); setMessages([]); setFrozen(null); return
        }
        if (response.status === 409 && cursor.current) {
          cursor.current = ''; setMessages([]); setFrozen(null)
        } else {
          if (!response.ok || !response.headers.get('content-type')?.startsWith('text/event-stream')) throw Error('Unavailable')
          setConnection('open')
          await readChatStream(response, room, (id, msg) => {
            if (signal.aborted) return
            cursor.current = id; failures = 0
            setMessages(old => old.some(item => item.id === msg.id) ? old : [...old.slice(-299), msg])
          })
          // Each 25-second server lease ends normally, including quiet rooms.
          if (!signal.aborted && Date.now() - started >= 20000) {
            failures = 0
            timer = window.setTimeout(connect, 0)
            return
          }
        }
      } catch {
        if (signal.aborted) return
      }
      if (!signal.aborted) {
        setConnection('reconnecting')
        timer = window.setTimeout(connect, Math.min(10000, 400 * 2 ** Math.min(failures++, 5)))
      }
    }
    void connect()
    return () => {controller.abort(); clearTimeout(timer)}
  }, [cmsApi, room, retry])

  useLayoutEffect(() => {
    if (!frozen && list.current) list.current.scrollTop = list.current.scrollHeight
  }, [messages, frozen])

  async function send() {
    const text = draft.trim()
    if (!editable || connection !== 'open' || !text || [...text].length > 200 || sendingRequest.current) return
    const current = attempt.current?.text === text ? attempt.current : {text, key: crypto.randomUUID()}
    attempt.current = current
    const controller = new AbortController()
    sendingRequest.current = controller; setSending(true); setFailure(null)
    try {
      await cmsApi.postBroadcastChat(room, text, current.key, controller.signal)
      if (!controller.signal.aborted) {setDraft(''); attempt.current = null}
    } catch (error) {
      const status = error && typeof error === 'object' && 'status' in error ? error.status : 0
      if (!controller.signal.aborted) setFailure(status === 429 ? 'limited' : status === 403 ? 'denied' : [404,409].includes(Number(status)) ? 'unavailable' : 'failed')
    } finally {
      sendingRequest.current = null
      if (!controller.signal.aborted) setSending(false)
    }
  }
  const count = [...draft.trim()].length
  return <>
    <div className="studio-chat-body">
      <div className="studio-chat-log" tabIndex={0} ref={list} role="log" aria-label={t.title} aria-live={frozen ? 'off' : 'polite'}
        onScroll={e => {
          const node = e.currentTarget
          if (node.scrollHeight - node.scrollTop - node.clientHeight < 24) setFrozen(null)
          else if (!frozen) setFrozen(messages)
        }}>
        {!(frozen ?? messages).length && connection === 'open' ? <p className="studio-chat-empty">{t.empty}</p> : null}
        {(frozen ?? messages).map(msg => {
          const official = msg.authorKind === 'official'
          const name = official ? channel : msg.displayName || t.member
          const sentAt = msg.createdAt ? Date.parse(msg.createdAt) : NaN
          return <div key={msg.id} className="studio-chat-line">
            {official ? <img src={logo} alt=""/> : <span className="studio-chat-member" aria-hidden="true"><Avatar size="sm" name={name} src={msg.avatarUrl?.startsWith('https://') ? msg.avatarUrl : undefined}/></span>}
            <p><strong data-official={official}>{name}{official ? <BadgeCheck size={13} aria-label={t.channel}/> : null}</strong>{' '}{msg.text}</p>
            {Number.isFinite(sentAt) && <time className="studio-chat-time" dateTime={msg.createdAt}>{clock.format(sentAt)}</time>}
          </div>
        })}
      </div>
      {frozen ? <button type="button" className="studio-chat-jump" onClick={() => {
        setFrozen(null); list.current?.focus({preventScroll:true})
      }}><ArrowDown size={15}/>{t.latest}</button> : null}
    </div>
    {connection !== 'open' ? <p className="studio-chat-notice" role="status">{t[connection]} {connection === 'unavailable' ? <button onClick={() => {setConnection('connecting'); setRetry(n => n + 1)}}>{t.retry}</button> : null}</p> : null}
    {editable ? <form className="studio-chat-compose" onSubmit={e => {
      e.preventDefault()
      // Keep keyboard users in the composer when the pending send disables its button.
      input.current?.focus({preventScroll:true})
      void send()
    }}>
      <div className="studio-chat-sender"><img src={logo} alt=""/><strong>{channel}</strong><span>{t.channel}</span></div>
      <div className="studio-chat-input"><textarea aria-label={t.placeholder} placeholder={t.placeholder} rows={1} ref={input}
        value={draft} readOnly={sending} onChange={e => {setDraft(e.target.value); setFailure(null)}}
        onKeyDown={e => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
          e.preventDefault(); void send()
        }}/>
        <button type="submit" aria-label={t.send} title={t.send}
          disabled={!count || count > 200 || sending || connection !== 'open'}><SendHorizontal size={18}/></button>
      </div>
      {count > 170 ? <small aria-live={count > 200 ? 'polite' : 'off'}>{count}/200</small> : null}
      {failure ? <p className="studio-chat-notice" role="status">{t[failure]}</p> : null}
    </form> : <p className="studio-chat-notice">{t.readonly}</p>}
  </>
}

import { Button, Field, Select, Switch } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { AdminEditorPageLayout, AdminSectionCard } from '../components/patterns'
import { hasGlobalAdmin } from '../lib/access-control'
import { ListSessionExpired, analysis, media, preparation, registry, replies, type Capabilities, type Group, type Intent, type Preview } from '../lib/line-groups'
import { useLocale } from '../preferences/locale-context'
import { groupCopy } from './line-group-copy'

type Editor = { group: Group, intent: Intent['intent'] }
type Review = { preview: Preview, intent: Intent, token: string }

export function LineGroupsPage() {
  const { profile } = useAuth()
  return profile && hasGlobalAdmin(profile) ? <Groups key={profile.id} owner={profile.id} /> : null
}

function Groups({ owner }: { owner: string }) {
  const { getAccessToken, refreshAccessToken } = useAuth()
  const { locale, messages } = useLocale()
  const t = groupCopy(locale)
  const [groups, setGroups] = useState<Group[]>([])
  const [editing, setEditing] = useState<Editor>()
  const [review, setReview] = useState<Review>()
  const [busy, setBusy] = useState(true)
  const [notice, setNotice] = useState<'changed'|'expired'|'unavailable'>()
  const current = useRef<AbortController | null>(null)
  const run = useCallback(async (operation?: { group: Group, intent: Intent } | { review: Review, action: 'confirm'|'cancel' }) => {
    if (current.current) return
    const controller = new AbortController()
    const { signal } = controller
    current.current = controller
    setBusy(true)
    setNotice(undefined)
    try {
      let token = getAccessToken() ?? (!operation && await refreshAccessToken())
      if (!token || signal.aborted) throw Error()
      const api = registry(token, signal)
      if (operation && 'group' in operation) {
        const { group, intent } = operation
        const preview = await api.preview(group, intent)
        if (signal.aborted || token !== getAccessToken()) throw Error()
        setEditing(undefined)
        setReview({ preview, intent, token })
        return
      }
      if (operation) {
        if (operation.review.token !== token) throw Error()
        await api.finish(operation.review.preview, operation.action)
        if (signal.aborted) return
        if (operation.action === 'confirm') setNotice('changed')
      }
      setGroups([])
      setReview(undefined)
      setEditing(undefined)
      let items: Group[]
      try {
        items = await api.list()
      } catch (error) {
        if (!(error instanceof ListSessionExpired) || signal.aborted || token !== getAccessToken()) throw error
        token = await refreshAccessToken(token)
        if (!token || signal.aborted || token !== getAccessToken()) throw error
        items = await registry(token, signal).list()
      }
      if (signal.aborted || token !== getAccessToken()) throw Error()
      setGroups(items.sort((a,b) => Number(b.requested) - Number(a.requested)))
    } catch {
      if (!signal.aborted) {
        setReview(undefined)
        setEditing(undefined)
        setGroups([])
        setNotice('unavailable')
      }
    } finally {
      if (current.current === controller) {
        current.current = null
        setBusy(false)
      }
    }
  }, [getAccessToken, refreshAccessToken])

  useEffect(() => {
    void run()
    return () => { current.current?.abort(); current.current = null }
  }, [run])
  useEffect(() => {
    if (!review) return
    const timer = setTimeout(() => {
      setGroups([])
      setReview(undefined)
      setNotice('expired')
    }, Math.max(0,Date.parse(review.preview.expiresAt) - Date.now()))
    return () => clearTimeout(timer)
  }, [review])

  function identity(g: Group) {
    return <p className="muted-copy break-all"><bdi>{g.id}</bdi> · {t.version} {g.generation}/{g.revision} · {t.changes} {new Date(g.lastChange).toLocaleString(locale)}</p>
  }
  return <AdminEditorPageLayout className="[overflow-wrap:anywhere]" title={messages.lineGroups} description={t.intro}
    actions={!review && !editing && <Button variant="outline" isDisabled={busy} onPress={() => void run()}>{messages.refresh}</Button>}
    notices={notice && <p role={notice === 'changed' ? 'status' : 'alert'}>{t[notice]}</p>}>
    {busy && <p role="status">{messages.loading}</p>}
    {review ? <AdminSectionCard title={review.preview.item.name} tone={review.intent.intent === 'disable' ? 'danger' : 'default'}>
      {identity(review.preview.item)}
      <p className="whitespace-pre-wrap break-words">{review.preview.disclosure}</p>
      {review.intent.intent === 'settings' && <p>{review.intent.settings.purposes.join(' · ')} · {review.intent.settings.timeZone} · {t.reminders} {review.intent.settings.reminderUserIds.length ? t.self : t.off}</p>}
      <p>{t.expires} {new Date(review.preview.expiresAt).toLocaleString(locale)}</p>
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" isDisabled={busy} onPress={() => void run({ review, action: 'cancel' })}>{messages.cancel}</Button>
        <Button isDisabled={busy} onPress={() => void run({ review, action: 'confirm' })}>{t.confirm} {t[review.intent.intent]}</Button>
      </div>
    </AdminSectionCard> : editing ? <GroupEditor {...editing} owner={owner} busy={busy} back={() => setEditing(undefined)}
      submit={intent => void run({ group: editing.group, intent })} /> : <>
      <p className="muted-copy">{t.cloud}</p>
      {!busy && !notice && !groups.length && <p>{t.empty}</p>}
      {groups.map(g => {
        const pending = g.status === 'provisioning' || g.pendingSettings
        return <AdminSectionCard key={g.id} title={g.name} description={t[g.status] + ' · ' + t[g.announcement]}
          actions={g.requested && <strong>{t.requested}</strong>}>
          {identity(g)}
          {pending && g.announcement !== 'unknown' && <p>{g.announcement === 'delivered' ? t.waiting : t.announce}</p>}
          {(g.status === 'pending' && !g.canRegister || g.status === 'active' && !g.canConfigure) && <p>{t.denied}</p>}
          {g.settings && <div className="grid gap-2">
            <p>{g.settings.purposes.join(' · ')} · {g.settings.timeZone}</p>
            <p>{t.collect} · {g.collect.map(k => t[k]).join(', ') || t.off} · {messages.retentionDays} {g.retentionDays}</p>
            <p>{t.analyze} · {g.settings.analyze.map(k => t[k]).join(', ') || t.off}</p>
            <p>{t.prepare} · {g.settings.prepare.map(k => t[k]).join(', ') || t.off}</p>
            <p>{t.reply} · {t[g.settings.replies]} {g.settings.reminderConfigured && t.configured}</p>
            {g.pauseUntil && <p>{t.until} {new Date(g.pauseUntil).toLocaleString(locale)}</p>}
          </div>}
          <div className="flex flex-wrap gap-3">
            {g.canRegister && <Button isDisabled={busy} onPress={() => setEditing({ group: g, intent: 'register' })}>{t.register}</Button>}
            {g.canConfigure && <Button isDisabled={busy} onPress={() => setEditing({ group: g, intent: 'settings' })}>{t.settings}</Button>}
            {g.canDisable && <Button variant="outline" isDisabled={busy} onPress={() => void run({ group: g, intent: { intent: 'disable' } })}>{t.disable}</Button>}
          </div>
        </AdminSectionCard>
      })}
    </>}
  </AdminEditorPageLayout>
}

function GroupEditor({ group, owner, busy, submit, back }: Editor & {
  owner: string, busy: boolean, submit(intent: Intent): void, back(): void
}) {
  const { locale, messages } = useLocale()
  const t = groupCopy(locale)
  const s = group.settings
  const [collect, setCollect] = useState(group.collect)
  const [days, setDays] = useState(String(group.retentionDays))
  const [analyze, setAnalyze] = useState(s?.analyze ?? [])
  const [prepare, setPrepare] = useState(s?.prepare ?? [])
  const [purpose, setPurpose] = useState(s?.purposes.join('\n') ?? '')
  const [timeZone, setZone] = useState(s?.timeZone ?? '')
  const [reply, setReply] = useState<Capabilities['replies']>(s?.replies ?? 'on_request')
  const [reminder, setReminder] = useState(s?.reminderConfigured ? 'configured' : 'off')
  const [until, setUntil] = useState('')
  const [invalid, setInvalid] = useState(false)
  function preview() {
    setInvalid(true)
    const retentionDays = Number(days)
    if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 90) return
    if (!s) return submit({ intent: 'register', collect, retentionDays })
    const purposes = purpose.split('\n').map(p => p.trim()).filter(Boolean)
    if (purposes.length > 16 || purposes.some(p => p.length > 120) || new Set(purposes).size !== purposes.length ||
      reminder === 'configured' || (prepare.length && !analyze.length) ||
      (until && !(Date.parse(until) > Date.now()))) return
    try { new Intl.DateTimeFormat('en',{ timeZone }) } catch { return }
    submit({ intent: 'settings', settings: { purposes, timeZone, collect, analyze, prepare, replies: reply,
      reminderUserIds: reminder === 'self' ? [owner] : [] }, ...(until && { pauseUntil: new Date(until).toISOString() }) })
  }

  function toggles<T extends (typeof media | typeof analysis | typeof preparation)[number]>(
    label: string, choices: readonly T[], selected: T[], change: (next: T[]) => void, disabled?: (key: T) => boolean,
  ) {
    return <fieldset className="grid gap-2"><legend>{label}</legend>
      {choices.map(k => <Switch key={k} label={t[k]} isDisabled={busy || disabled?.(k)} isSelected={selected.includes(k)}
        onChange={on => change(on ? [...selected,k] : selected.filter(x => x !== k))} />)}
    </fieldset>
  }
  return <AdminSectionCard title={group.name} description={t.cloud}>
    <div className="grid gap-4">
      {toggles(t.collect, media, collect, next => {
        setCollect(next)
        const stillAllowed = analyze.filter(key => key === 'text' || next.includes(key))
        setAnalyze(stillAllowed)
        if (!stillAllowed.length) setPrepare([])
      })}
      {!s ? <Field label={messages.retentionDays} type="number" isDisabled={busy} value={days} onChange={setDays} /> : <>
        {toggles(t.analyze, analysis, analyze, next => { setAnalyze(next); if (!next.length) setPrepare([]) }, k => k !== 'text' && !collect.includes(k))}
        {toggles(t.prepare, preparation, prepare, setPrepare, () => !analyze.length)}
        <label className="content-field"><span>{t.purposes}</span><textarea value={purpose} disabled={busy} onChange={e => setPurpose(e.target.value)} /></label>
        <Field label={t.zone} isDisabled={busy} value={timeZone} onChange={setZone} />
        <Select label={t.reply} isDisabled={busy} items={replies.map(id => ({ id, label: t[id] }))} selectedKey={reply} onSelectionChange={key => setReply(key as Capabilities['replies'])} />
        <Select label={t.reminders} isDisabled={busy} items={(['off','self','configured'] as const).filter(k => k !== 'configured' || s.reminderConfigured).map(id => ({ id, label: t[id] }))} selectedKey={reminder} onSelectionChange={key => setReminder(String(key))} />
        {!group.pauseUntil && <label className="content-field"><span>{t.until}</span><input type="datetime-local" disabled={busy} value={until} onChange={event => setUntil(event.target.value)} /></label>}
      </>}
      {invalid && !busy && <p role="alert">{t.invalid}</p>}
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" isDisabled={busy} onPress={back}>{messages.back}</Button>
        <Button isDisabled={busy} onPress={preview}>{messages.preview}</Button>
      </div>
    </div>
  </AdminSectionCard>
}

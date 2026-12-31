import {uniqueAnnualNames} from './annual-names'
import {passportLabels, passportDisplay, usePassportRows} from './passport-status'
import {overseasUrl} from './overseas-url'
import {useEffect, useId, useRef, useState} from 'react'
import {Button, EmptyState, FilterChipGroup, SearchInput, StatusBadge, type ToastTone} from '@hallelujahhomechurch/ui'
import {Check, ChevronDown, Copy, Eye, EyeOff, Link2, Plus, RefreshCw, Sparkles, Users} from 'lucide-react'
import {AdminSectionCard} from '../../components/patterns'
import {useStaffCopy} from '../../preferences/staff-copy'
import type {AdminApi} from '../../lib/api'
import {Sheet} from './AnnualGrid'
import {localTime} from './annual-deadlines'
import {taipei} from './registration-time'
import {registrationId} from './registration-receipts'

type Link = {
  ID: string; Generation: string; Label: string; Pending: boolean; Paused: boolean; Expires: string; PasswordAvailable?: boolean
}
type Person = {
  Name: string; Code: string; Room: string; Provided: boolean; Status?: string; Missing?: string[]; PassportUntil?: string; CareReview?: boolean
}
type LinkState = 'active' | 'pending' | 'paused' | 'expired'

const stateMeta: Record<LinkState, {label: string; tone: ToastTone}> = {
  active: {label: '有效', tone: 'success'},
  pending: {label: '待同步', tone: 'warning'},
  paused: {label: '已停用', tone: 'neutral'},
  expired: {label: '已過期', tone: 'danger'},
}
const successNotices = new Set(['已複製連結', '已複製密碼', '已儲存。原登入已失效。'])

function resolveState(link: Link, now: number): LinkState {
  if (link.Pending) return 'pending'
  if (link.Paused) return 'paused'
  return Date.parse(link.Expires) <= now ? 'expired' : 'active'
}

// Generates a 19-char printable ASCII password without ambiguous glyphs or spaces.
function generateSecurePassword() {
  const pools = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%&*+?'] as const
  const all = pools.join('')
  const rand = new Uint32Array(20)
  crypto.getRandomValues(rand)
  const chars = Array.from({length: 16}, (_, i) => all[rand[i]! % all.length]!)
  pools.forEach((pool, i) => { chars[i * 4] = pool[rand[16 + i]! % pool.length]! })
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}-${chars.slice(12, 16).join('')}`
}

export function OverseasLinks({
  api, event, version, assignment, deadline,
}: {
  api: Pick<AdminApi, 'overseas'>; event: string; version: string; assignment?: string; deadline?: string
}) {
  const tr = useStaffCopy()
  const passwordId = useId()
  const [open, setOpen] = useState(false)
  const [links, setLinks] = useState<Link[]>()
  const [edit, setEdit] = useState<Link | null>()
  const [staff, show] = useState<{id: string; people: Person[]}>()
  const [busy, setBusy] = useState(false)
  const [search, query] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | LinkState>('all')
  const [early, warn] = useState(false)
  const [notice, setNotice] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [revealed, setRevealed] = useState<{id: string; password: string}>()
  const [copiedKey, setCopiedKey] = useState<string>()
  const disclosure = useRef<AbortController | null>(null)
  const current = useRef<AbortController | null>(null)
  const passwordRef = useRef<HTMLInputElement | null>(null)
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function markCopied(key: string) {
    if (copiedTimer.current) clearTimeout(copiedTimer.current)
    setCopiedKey(key)
    copiedTimer.current = setTimeout(() => { copiedTimer.current = null; setCopiedKey(undefined) }, 2000)
  }

  useEffect(() => {
    const hide = () => { disclosure.current?.abort(); setRevealed(undefined); setPasswordVisible(false) }
    const visibility = () => { if (document.hidden) hide() }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', hide)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', hide)
    }
  }, [])

  useEffect(() => () => {
    current.current?.abort()
    if (copiedTimer.current) clearTimeout(copiedTimer.current)
  }, [])

  const people = usePassportRows(staff?.people ?? [])
  const roomIds = [...new Set(staff?.people.map((p) => p.Room).filter(registrationId))]
  const unique = uniqueAnnualNames(people.map((p) => p.Name))

  function close() {
    current.current?.abort()
    current.current = null
    if (copiedTimer.current) { clearTimeout(copiedTimer.current); copiedTimer.current = null }
    setCopiedKey(undefined); query(''); setStatusFilter('all'); warn(false); setOpen(false)
    setLinks(undefined); setEdit(undefined); setPasswordVisible(false); show(undefined)
    setRevealed(undefined); setNotice(''); setBusy(false)
  }

  async function run(action: string, item?: Link | null, values?: Record<string, unknown>) {
    if (current.current) return
    const request = new AbortController()
    current.current = request
    setBusy(true); setPasswordVisible(false); warn(false)
    if (action !== 'passwordRead' && action !== 'passwordCopy' && action !== 'staff') {
      query(''); setStatusFilter('all')
    }
    show(undefined); setRevealed(undefined); setNotice('')
    const call = (Action: string, more?: Record<string, unknown>) =>
      api.overseas({Action, Event: event, Version: version, Assignment: assignment, ...more}, request.signal)
    let saved = false
    const passwordRead = action === 'passwordRead' || action === 'passwordCopy'
    if (passwordRead) disclosure.current = request
    try {
      if (action !== 'links') {
        const data = await call(passwordRead ? 'passwordRead' : action, {Group: item?.ID, Expected: item?.Generation, ...values})
        if (request.signal.aborted) return
        if (passwordRead && item) {
          const password = (data as {Password?: unknown})?.Password
          if (typeof password !== 'string' || !password) throw Error()
          if (document.hidden) return
          if (action === 'passwordCopy') {
            try {
              await navigator.clipboard.writeText(password)
              if (!request.signal.aborted) { setNotice('已複製密碼'); markCopied(`pwd:${item.ID}`) }
            } catch {
              if (!request.signal.aborted && !document.hidden) {
                setRevealed({id: item.ID, password})
                setNotice('無法複製密碼，請手動複製已顯示的密碼。')
              }
            }
          } else setRevealed({id: item.ID, password})
          return
        }
        if (action === 'staff' && item) { show({id: item.ID, people: data as Person[]}); return }
        saved = true; setEdit(undefined); setNotice('已儲存。原登入已失效。')
      }
      const rows = await call('links')
      if (!request.signal.aborted) setLinks(rows as Link[])
    } catch {
      if (!request.signal.aborted) {
        if (passwordRead) { setLinks(undefined); setNotice('無法查閱密碼，請重新載入清單。'); return }
        query(''); setStatusFilter('all'); warn(false); setLinks(undefined); setEdit(undefined)
        setNotice(saved ? '已儲存，請重新載入清單。' : '請重新載入確認結果。若顯示待同步，請續作，避免重複建立。')
      }
    } finally {
      if (disclosure.current === request) disclosure.current = null
      if (current.current === request) { current.current = null; setBusy(false) }
    }
  }

  const startCreate = () => { warn(false); setRevealed(undefined); setPasswordVisible(false); setEdit(null) }
  const now = Date.now()
  const counts: Record<LinkState, number> = {active: 0, pending: 0, paused: 0, expired: 0}
  for (const l of links ?? []) counts[resolveState(l, now)] += 1
  const presentStates = (['active', 'pending', 'paused', 'expired'] as const).filter((k) => counts[k] > 0)
  const activeFilter = statusFilter !== 'all' && counts[statusFilter] === 0 ? 'all' : statusFilter
  const filtered = (links ?? []).filter((l) =>
    l.Label.toLowerCase().includes(search.trim().toLowerCase()) &&
    (activeFilter === 'all' || resolveState(l, now) === activeFilter),
  )
  const isSuccessNotice = successNotices.has(notice)

  return (
    <>
      <Button aria-haspopup="dialog" aria-label={tr('海外連結')} variant="secondary" isDisabled={busy}
        onPress={() => { if (open) close(); else if (!busy) { setOpen(true); void run('links') } }}>
        <Link2 size={16} aria-hidden />
        <span className="annual-tool-label">{tr('海外連結')}</span>
      </Button>
      {open && (
        <Sheet title={tr('海外連結')} busy={busy} close={close}>
          <section data-sentry-block="" aria-label={tr('海外連結')} className="overseas-links">
            <p className="annual-callout">{tr('僅交給團體負責人。請分開傳送連結與密碼。變更設定會登出負責人。')}</p>
            {notice && (
              <p role="status" data-tone={isSuccessNotice ? 'success' : undefined}
                className={isSuccessNotice ? 'annual-callout overseas-notice' : 'annual-callout annual-callout--warning'}>
                {tr(notice)}
              </p>
            )}
            {!links && busy && <AdminSectionCard><p role="status">{tr('讀取中…')}</p></AdminSectionCard>}
            {!links && !busy && (
              <AdminSectionCard>
                <div><Button onPress={() => void run('links')}><RefreshCw size={15} aria-hidden />{tr('重新載入清單')}</Button></div>
              </AdminSectionCard>
            )}
            {links && (
              <fieldset disabled={busy}>
                {edit === undefined ? (
                  <>
                    <div className="overseas-head">
                      <div className="toolbar-actions">
                        <strong>{tr('海外團體')}</strong>
                        <span className="overseas-count">{links.length}</span>
                      </div>
                      {links.length > 0 && <Button size="sm" onPress={startCreate}><Plus size={15} aria-hidden />{tr('建立連結')}</Button>}
                    </div>
                    {links.length === 0 ? (
                      <AdminSectionCard>
                        <EmptyState title={tr('尚未建立海外團體連結')}
                          description={tr('建立專屬連結與密碼，交由海外團體負責人協助團員報名與補件。')}
                          action={<Button onPress={startCreate}><Plus size={16} aria-hidden />{tr('建立連結')}</Button>} />
                      </AdminSectionCard>
                    ) : (
                      <>
                        {links.length > 1 && (
                          <>
                            <SearchInput hideLabel label={tr('搜尋團體')} placeholder={tr('搜尋團體')} clearLabel={tr('清除搜尋')}
                              value={search} onChange={(value) => { query(value); setRevealed(undefined) }} />
                            {presentStates.length > 1 && (
                              <FilterChipGroup label={tr('篩選')} selectedKey={activeFilter}
                                onSelectionChange={(key) => { setStatusFilter(key as 'all' | LinkState); setRevealed(undefined) }}
                                items={[
                                  {id: 'all', label: `${tr('全部')} (${links.length})`},
                                  ...presentStates.map((k) => ({id: k, label: `${tr(stateMeta[k].label)} (${counts[k]})`})),
                                ]} />
                            )}
                          </>
                        )}
                        {filtered.length === 0 ? (
                          <AdminSectionCard>
                            <EmptyState title={tr('沒有符合條件的海外團體')}
                              action={<Button variant="secondary" size="sm" onPress={() => { query(''); setStatusFilter('all') }}>{tr('清除篩選')}</Button>} />
                          </AdminSectionCard>
                        ) : filtered.map((l) => {
                          const state = resolveState(l, now)
                          const meta = stateMeta[state]
                          const isExpired = Date.parse(l.Expires) <= now
                          const isEarly = state === 'active' && !!deadline && Date.parse(l.Expires) < Date.parse(deadline)
                          const isRevealed = revealed?.id === l.ID
                          const isStaffOpen = staff?.id === l.ID
                          const expiryDesc = tr('有效至 {0}', taipei(l.Expires, tr.locale)) + (isEarly ? ` · ${tr('早於補件截止')}` : '')
                          return (
                            <AdminSectionCard key={l.ID} headingLevel="h3" title={l.Label} description={expiryDesc}
                              actions={<StatusBadge tone={meta.tone}>{tr(meta.label)}</StatusBadge>}>
                              {l.Pending ? (
                                <div className="overseas-cred-row annual-callout">
                                  <span>{tr('設定尚未完成同步，請續作以避免重複建立。')}</span>
                                  <Button size="sm" onPress={() => void run('resume', l)}><RefreshCw size={14} aria-hidden />{tr('繼續同步')}</Button>
                                </div>
                              ) : (
                                <>
                                  <div className="overseas-credentials">
                                    <div className="overseas-cred-row">
                                      <div className="overseas-cred-meta">
                                        <strong>{tr('專屬連結')}</strong>
                                        <small data-mono={!l.Paused && !isExpired || undefined}>
                                          {l.Paused ? tr('連結已停用，重新啟用後即可複製。')
                                            : isExpired ? tr('連結已過期，請先延長有效期限。')
                                            : `/registrations/overseas#${l.ID.slice(0, 8)}…`}
                                        </small>
                                      </div>
                                      {!l.Paused && !isExpired && (
                                        <Button variant="secondary" size="sm" onPress={async () => {
                                          try {
                                            await navigator.clipboard.writeText(overseasUrl(l.ID, location.hostname))
                                            setNotice('已複製連結'); markCopied(`link:${l.ID}`)
                                          } catch { setNotice('無法複製連結') }
                                        }}>
                                          {copiedKey === `link:${l.ID}` ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                                          {tr('複製連結')}
                                        </Button>
                                      )}
                                    </div>
                                    <div className="overseas-cred-row">
                                      <div className="overseas-cred-meta">
                                        <strong>{tr('團體密碼')}</strong>
                                        {l.PasswordAvailable === false
                                          ? <small data-warn="">{tr('密碼尚未可查閱，請修改密碼一次。')}</small>
                                          : !isRevealed && <small data-mono="">••••••••••••</small>}
                                      </div>
                                      {l.PasswordAvailable && (
                                        <div className="toolbar-actions">
                                          <Button variant="ghost" size="sm"
                                            onPress={() => isRevealed ? setRevealed(undefined) : void run('passwordRead', l)}>
                                            {isRevealed ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
                                            {tr(isRevealed ? '隱藏密碼' : '顯示密碼')}
                                          </Button>
                                          <Button variant="secondary" size="sm" onPress={async () => {
                                            if (!isRevealed) { void run('passwordCopy', l); return }
                                            try {
                                              await navigator.clipboard.writeText(revealed.password)
                                              setNotice('已複製密碼'); markCopied(`pwd:${l.ID}`)
                                            } catch { setNotice('無法複製密碼，請手動複製已顯示的密碼。') }
                                          }}>
                                            {copiedKey === `pwd:${l.ID}` ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                                            {tr('複製密碼')}
                                          </Button>
                                        </div>
                                      )}
                                      {isRevealed && (
                                        <div className="overseas-cred-reveal">
                                          <label className="operations-field">
                                            {tr('團體密碼')}
                                            <input readOnly value={revealed.password} autoComplete="off" onFocus={(e) => e.currentTarget.select()} />
                                          </label>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <div className="overseas-card-foot">
                                    <Button variant="ghost" size="sm" aria-expanded={isStaffOpen}
                                      onPress={() => isStaffOpen ? show(undefined) : void run('staff', l)}>
                                      <Users size={15} aria-hidden />{tr(isStaffOpen ? '收合團員' : '查看團員')}<ChevronDown size={14} aria-hidden />
                                    </Button>
                                    <div className="toolbar-actions">
                                      <Button variant="ghost" size="sm" onPress={() => {
                                        show(undefined); setRevealed(undefined); setPasswordVisible(false)
                                        warn(!!deadline && Date.parse(l.Expires) < Date.parse(deadline)); setEdit(l)
                                      }}>{tr('修改設定／密碼')}</Button>
                                      <Button variant="ghost" size="sm" isDisabled={l.Paused && isExpired}
                                        onPress={() => void run('configure', l, {Label: l.Label, Expires: l.Expires, Paused: !l.Paused})}>
                                        {tr(l.Paused ? '重新啟用' : '停用')}
                                      </Button>
                                    </div>
                                  </div>
                                  {isStaffOpen && (
                                    <div className="overseas-roster">
                                      <p className="overseas-roster-stats">
                                        <span data-total="">{staff.people.length} {tr('人')}</span>
                                        {Object.entries(passportLabels).map(([key, label]) => {
                                          const count = people.filter((p) => passportDisplay(p) === key).length
                                          return count > 0 ? <span key={key} data-status={key}>{tr(label)} {count}</span> : null
                                        })}
                                      </p>
                                      {people.length === 0 ? <p>{tr('目前尚無團員報名。')}</p> : people.map((p) => (
                                        <p key={p.Code} className="overseas-roster-row" data-care={p.CareReview === true || undefined}>
                                          <span className={unique(p.Name) ? 'annual-secondary-code' : undefined}>{p.Code} · </span>
                                          {p.Name} · {tr(passportLabels[passportDisplay(p)])} ·{' '}
                                          {tr(p.Room === '00000000-0000-0000-0000-000000000000' ? '辦公室安排' : '同住組')}{' '}
                                          {registrationId(p.Room) && <> {roomIds.indexOf(p.Room) + 1} ({people.filter((x) => x.Room === p.Room).length})</>}
                                          {p.CareReview === true && <> · {tr('照顧安排待確認')}</>}
                                        </p>
                                      ))}
                                    </div>
                                  )}
                                </>
                              )}
                            </AdminSectionCard>
                          )
                        })}
                      </>
                    )}
                  </>
                ) : (
                  <AdminSectionCard headingLevel="h3" title={tr(edit ? '修改設定／密碼' : '建立海外團體連結')}
                    description={tr(edit ? '儲存後將立即登出負責人目前的工作階段。' : '設定團體名稱、存取效期與負責人專用密碼。')}
                    actions={edit && <StatusBadge tone={stateMeta[resolveState(edit, now)].tone}>{tr(stateMeta[resolveState(edit, now)].label)}</StatusBadge>}>
                    <form className="admin-section-card__body" autoComplete="off" onSubmit={(e) => {
                      e.preventDefault()
                      const data = new FormData(e.currentTarget)
                      void run('configure', edit, {
                        Label: data.get('label'),
                        Password: data.get('password'),
                        Paused: edit?.Paused ?? false,
                        Expires: edit && localTime(edit.Expires) === data.get('expires')
                          ? edit.Expires : new Date(data.get('expires') + '+08:00').toISOString(),
                      })
                    }}>
                      <label className="operations-field">
                        {tr('團體名稱')}
                        <input required name="label" maxLength={80} placeholder={tr('例如：北美溫哥華團')} defaultValue={edit?.Label} />
                      </label>
                      <label className="operations-field">
                        {tr('有效至（台灣時間，最晚到活動結束）')}
                        <input required type="datetime-local" name="expires" step="1" defaultValue={localTime(edit?.Expires ?? deadline)}
                          onChange={(e) => warn(!!deadline && !!e.target.value && Date.parse(e.target.value + '+08:00') < Date.parse(deadline))} />
                      </label>
                      {early && (
                        <p role="status" className="annual-callout annual-callout--warning">
                          {tr('連結會在護照或住宿期限前失效，負責人須提早完成補件。')}
                        </p>
                      )}
                      <div>
                        <div className="overseas-field-head">
                          <label htmlFor={passwordId} className="operations-field">{tr(edit ? '新密碼（留空沿用）' : '密碼')}</label>
                          <Button type="button" variant="ghost" size="sm" onPress={() => {
                            if (!passwordRef.current) return
                            passwordRef.current.value = generateSecurePassword()
                            setPasswordVisible(true)
                            passwordRef.current.focus()
                          }}><Sparkles size={14} aria-hidden />{tr('產生安全密碼')}</Button>
                        </div>
                        <div className="overseas-password-edit">
                          <input ref={passwordRef} id={passwordId} className="hhc-input" required={!edit} name="password"
                            type={passwordVisible ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={72} pattern="[!-~]{12,72}" />
                          <Button type="button" variant="ghost" className="overseas-password-eye"
                            aria-label={tr(passwordVisible ? '隱藏密碼' : '顯示密碼')} onPress={() => setPasswordVisible((v) => !v)}>
                            {passwordVisible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                          </Button>
                        </div>
                        <small>{tr('請使用 12 至 72 個半形英數或符號，不含空格。')}</small>
                      </div>
                      <div className="toolbar-actions">
                        <Button variant="secondary" onPress={() => { setPasswordVisible(false); warn(false); setEdit(undefined) }}>{tr('取消')}</Button>
                        <Button type="submit">{tr('儲存')}</Button>
                      </div>
                    </form>
                  </AdminSectionCard>
                )}
              </fieldset>
            )}
          </section>
        </Sheet>
      )}
    </>
  )
}

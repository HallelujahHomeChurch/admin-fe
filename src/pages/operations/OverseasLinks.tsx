import {uniqueAnnualNames} from './annual-names'
import {passportLabels, passportDisplay, usePassportRows} from './passport-status'
import {overseasUrl} from './overseas-url'
import {useEffect, useRef, useState} from 'react'
import {SearchInput, Button} from '@hallelujahhomechurch/ui'
import {Eye, EyeOff, Link2} from 'lucide-react'
import {useStaffCopy} from '../../preferences/staff-copy'
import type {AdminApi} from '../../lib/api'
import {Sheet} from './AnnualGrid'
import {localTime} from './annual-deadlines'
import {taipei} from './registration-time'
import {registrationId} from './registration-receipts'

type Link = {
  ID: string
  Generation: string
  Label: string
  Pending: boolean
  Paused: boolean
  Expires: string
  PasswordAvailable?: boolean
}
type Person = {Name: string; Code: string; Room: string; Provided: boolean; Status?:string; Missing?:string[]; PassportUntil?:string; CareReview?:boolean}
export function OverseasLinks({
  api,
  event,
  version,
  assignment,
  deadline,
}: {
  api: Pick<AdminApi, 'overseas'>
  event: string
  version: string
  assignment?: string
  deadline?: string
}) {
  const tr = useStaffCopy()
  const [open, setOpen] = useState(false)
  const [links, setLinks] = useState<Link[]>()
  const [edit, setEdit] = useState<Link | null>()
  const [staff, show] = useState<{id: string; people: Person[]}>()
  const [busy, setBusy] = useState(false)
  const [search, query] = useState('')
  const [early, warn] = useState(false)
  const [notice, setNotice] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [revealed, setRevealed] = useState<{id: string; password: string}>()
  const disclosure = useRef<AbortController | null>(null)
  useEffect(() => {
    const hide = () => {
      disclosure.current?.abort()
      setRevealed(undefined)
      setPasswordVisible(false)
    }
    const visibility = () => { if (document.hidden) hide() }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', hide)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', hide)
    }
  }, [])
  const people = usePassportRows(staff?.people ?? [])
  const roomIds = [...new Set(staff?.people.map((p) => p.Room).filter(registrationId))]
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])
  function close() {
    current.current?.abort()
    current.current = null
    query('')
    warn(false)
    setOpen(false)
    setLinks(undefined)
    setEdit(undefined)
    setPasswordVisible(false)
    show(undefined)
    setRevealed(undefined)
    setNotice('')
    setBusy(false)
  }
  async function run(action: string, item?: Link | null, values?: Record<string, unknown>) {
    if (current.current) return
    const request = new AbortController()
    current.current = request
    setBusy(true)
    setPasswordVisible(false)
    warn(false)
    if (action !== 'passwordRead' && action !== 'passwordCopy') query('')
    show(undefined)
    setRevealed(undefined)
    setNotice('')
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
              if (!request.signal.aborted) setNotice('已複製密碼')
            } catch {
              if (!request.signal.aborted && !document.hidden) {
                setRevealed({id: item.ID, password})
                setNotice('無法複製密碼，請手動複製已顯示的密碼。')
              }
            }
          } else setRevealed({id: item.ID, password})
          return
        }
        if (action === 'staff' && item) {
          show({id: item.ID, people: data as Person[]})
          return
        }
        saved = true
        setEdit(undefined)
        setNotice('已儲存。原登入已失效。')
      }
      const rows = await call('links')
      if (!request.signal.aborted) setLinks(rows as Link[])
    } catch {
      if (!request.signal.aborted) {
        if (passwordRead) {
          setLinks(undefined)
          setNotice('無法查閱密碼，請重新載入清單。')
          return
        }
        query('')
        warn(false)
        setLinks(undefined)
        setEdit(undefined)
        setNotice(
          saved ? '已儲存，請重新載入清單。' : '請重新載入確認結果。若顯示待同步，請續作，避免重複建立。',
        )
      }
    } finally {
      if (disclosure.current === request) disclosure.current = null
      if (current.current === request) {
        current.current = null
        setBusy(false)
      }
    }
  }
  function openLinks() {
    if (busy || open) return
    setOpen(true)
    void run('links')
  }
  const unique=uniqueAnnualNames(people.map(p=>p.Name))
  return (
    <>
      <Button aria-haspopup="dialog" aria-label={tr('海外連結')} variant="secondary" isDisabled={busy} onPress={open ? close : openLinks}>
        <Link2 size={16} aria-hidden />
        <span className="annual-tool-label">{tr('海外連結')}</span>
      </Button>
      {open && (
        <Sheet title={tr('海外連結')} busy={busy} close={close}>
          <section data-sentry-block="" aria-label={tr('海外連結')} className="overseas-links">
            {notice && <p role="status">{tr(notice)}</p>}
            {!links && busy && <p role="status">{tr('讀取中…')}</p>}
            {!links && !busy && <Button onPress={() => void run('links')}>{tr('重新載入清單')}</Button>}
            {links && (
              <fieldset disabled={busy}>
                <legend>
                  {tr('海外團體')} · {links.length}
                </legend>
                <p>{tr('僅交給團體負責人。請分開傳送連結與密碼。變更設定會登出負責人。')}</p>
          {edit === undefined ? (
            <>
              <Button
                onPress={() => {
                  warn(false)
                  setRevealed(undefined)
                  setPasswordVisible(false)
                  setEdit(null)
                }}
              >
                {tr('建立連結')}
              </Button>
              {links.length > 1 && (
                <SearchInput label={tr('搜尋團體')} clearLabel={tr('清除搜尋')} value={search} onChange={value => { query(value); setRevealed(undefined) }} />
              )}
              {links
                .filter((l) => l.Label.toLowerCase().includes(search.trim().toLowerCase()))
                .map((l) => (
                  <article key={l.ID}>
                    <strong>{l.Label}</strong> ·{' '}
                    {tr(
                      l.Pending
                        ? '待同步'
                        : l.Paused
                          ? '已停用'
                          : Date.parse(l.Expires) <= Date.now()
                            ? '已過期'
                            : '有效',
                    )}{' '}
                    · {taipei(l.Expires)}
                    {l.Pending ? (
                      <Button onPress={() => void run('resume', l)}>{tr('繼續同步')}</Button>
                    ) : (
                      <>
                        <Button
                          variant="ghost"
                          onPress={() => {
                            show(undefined)
                            setRevealed(undefined)
                            setPasswordVisible(false)
                            warn(!!deadline && Date.parse(l.Expires) < Date.parse(deadline))
                            setEdit(l)
                          }}
                        >
                          {tr('修改設定／密碼')}
                        </Button>
                        <Button
                          variant="ghost"
                          onPress={() =>
                            void run('configure', l, {Label: l.Label, Expires: l.Expires, Paused: !l.Paused})
                          }
                          isDisabled={l.Paused && Date.parse(l.Expires) <= Date.now()}
                        >
                          {tr(l.Paused ? '重新啟用' : '停用')}
                        </Button>
                        {!l.Paused && Date.parse(l.Expires) > Date.now() && (
                          <Button
                            variant="ghost"
                            onPress={async () => {
                              try {
                                await navigator.clipboard.writeText(overseasUrl(l.ID, location.hostname))
                                setNotice('已複製連結')
                              } catch {
                                setNotice('無法複製連結')
                              }
                            }}
                          >
                            {tr('複製連結')}
                          </Button>
                        )}
                        {l.PasswordAvailable && (
                          <>
                            <Button variant="ghost" onPress={() => revealed?.id === l.ID ? setRevealed(undefined) : void run('passwordRead', l)}>
                              {tr(revealed?.id === l.ID ? '隱藏密碼' : '顯示密碼')}
                            </Button>
                            <Button variant="ghost" onPress={async () => {
                              if (revealed?.id !== l.ID) {
                                void run('passwordCopy', l)
                                return
                              }
                              try {
                                await navigator.clipboard.writeText(revealed.password)
                                setNotice('已複製密碼')
                              } catch {
                                setNotice('無法複製密碼，請手動複製已顯示的密碼。')
                              }
                            }}>
                              {tr('複製密碼')}
                            </Button>
                          </>
                        )}
                        {l.PasswordAvailable === false && <p>{tr('密碼尚未可查閱，請修改密碼一次。')}</p>}
                        {revealed?.id === l.ID && (
                          <div>
                            <label>
                              {tr('團體密碼')}
                              <input readOnly value={revealed.password} autoComplete="off" />
                            </label>
                          </div>
                        )}
                        <Button variant="ghost" onPress={() => void run('staff', l)}>
                          {tr('查看團員')}
                        </Button>
                        {staff?.id === l.ID && (
                          <div>
                            <p>
                              {staff.people.length} {tr('人')}
                              {Object.entries(passportLabels).map(([key,label])=>{
                                const count=people.filter(p=>passportDisplay(p)===key).length
                                return key==='unverified'&&!count?null:<span key={key}> · {tr(label)} {count}</span>
                              })}
                            </p>
                            {people.map((p) => (
                              <p key={p.Code}>
                                <span className={unique(p.Name)?'annual-secondary-code':undefined}>{p.Code} · </span>{p.Name} · {tr(passportLabels[passportDisplay(p)])} ·{' '}
                                {tr(
                                  p.Room === '00000000-0000-0000-0000-000000000000' ? '辦公室安排' : '同住組',
                                )}{' '}
                                {registrationId(p.Room) && (
                                  <>
                                    {' '}
                                    {roomIds.indexOf(p.Room) + 1} (
                                    {people.filter((x) => x.Room === p.Room).length})
                                  </>
                                )}
                                {p.CareReview === true && <> · {tr('照顧安排待確認')}</>}
                              </p>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </article>
                ))}
            </>
          ) : (
            <form
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault()
                const data = new FormData(e.currentTarget)
                void run('configure', edit, {
                  Label: data.get('label'),
                  Password: data.get('password'),
                  Paused: edit?.Paused ?? false,
                  Expires:
                    edit && localTime(edit.Expires) === data.get('expires')
                      ? edit.Expires
                      : new Date(data.get('expires') + '+08:00').toISOString(),
                })
              }}
            >
              <label>
                {tr('團體名稱')}
                <input required name="label" maxLength={80} defaultValue={edit?.Label} />
              </label>
              <label>
                {tr('有效至（台灣時間，最晚到活動結束）')}
                <input
                  required
                  type="datetime-local"
                  name="expires"
                  step="1"
                  defaultValue={localTime(edit?.Expires ?? deadline)}
                  onChange={(e) =>
                    warn(!!deadline && Date.parse(e.target.value + '+08:00') < Date.parse(deadline))
                  }
                />
              </label>
              <div className="overseas-password-edit">
                <label>
                  {early && (
                    <strong role="status">{tr('連結會在護照或住宿期限前失效，負責人須提早完成補件。')}</strong>
                  )}
                  {tr(edit ? '新密碼（留空沿用）' : '密碼')}
                  <input
                    required={!edit}
                    name="password"
                    type={passwordVisible ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={72}
                    pattern="[!-~]{12,72}"
                  />
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  className="overseas-password-eye"
                  aria-label={tr(passwordVisible ? '隱藏密碼' : '顯示密碼')}
                  onPress={() => setPasswordVisible(visible => !visible)}
                >
                  {passwordVisible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                </Button>
              </div>
              <p>{tr('請使用 12 至 72 個半形英數或符號，不含空格。')}</p>
              <button type="submit">{tr('儲存')}</button>{' '}
              <Button variant="ghost" onPress={() => setEdit(undefined)}>
                {tr('取消')}
              </Button>
            </form>
          )}
        </fieldset>
      )}
          </section>
        </Sheet>
      )}
    </>
  )
}

import {useEffect, useEffectEvent, useRef, useState} from 'react'
import {Button, PaginationBar} from '@hallelujahhomechurch/ui'
import type {AdminApi} from '../../lib/api'
import {useStaffCopy} from '../../preferences/staff-copy'
import {registrationId} from './registration-receipts'
import {localTime} from './annual-deadlines'
import {passportLabels, passportStatus, usePassportRows, type PassportStatus} from './passport-status'
import {useVisibleOffice} from './office-session'

type Person = {
  Entry: string
  Subject: string
  Revision: string
  Code: string
  Name: string
  GroupLabel: string
  Status: PassportStatus
  PassportMode: 'booking' | 'event'
  PassportUntil: string
  Extended: boolean
  CanRead: boolean
  CanExtend: boolean
}
type DocumentFields = {
  Family: string
  Given: string
  Number: string
  Expiry: string
  Nationality: string
  IssuingCountry: string
}
type Action = 'passportList' | 'passportRead' | 'passportExtend' | 'passportRestore'
type Props = {
  api: Pick<AdminApi, 'overseas'>
  event: string
  version: string
  assignment?: string
  endsAt: string
  busy: (value: boolean) => void
}
const size = 12

function summaries(result: unknown): Person[] {
  if (!Array.isArray(result)) throw Error()
  return result.map((row: Person) => {
    if (
      !registrationId(row.Entry) ||
      !registrationId(row.Subject) ||
      typeof row.Code !== 'string' ||
      typeof row.Name !== 'string'
    )
      throw Error()
    const supported = row.PassportMode === 'booking' || row.PassportMode === 'event'
    const status = supported && Date.parse(row.PassportUntil) > 0 ? passportStatus(row.Status) : 'unverified'
    const verified =
      status !== 'unverified' &&
      registrationId(row.Revision) &&
      Number.isFinite(Date.parse(row.PassportUntil))
    return {
      ...row,
      Status: status,
      CanRead: verified && status === 'provided' && row.CanRead === true,
      CanExtend: verified && row.CanExtend === true,
    }
  })
}

export function PassportRoster({api, event, version, assignment, endsAt, busy}: Props) {
  const tr = useStaffCopy()
  const visible = useVisibleOffice()
  const [loaded, show] = useState<Person[]>([])
  const rows = usePassportRows(loaded)
  const [query, search] = useState('')
  const [filter, choose] = useState<PassportStatus>()
  const [page, go] = useState(1)
  const [working, pending] = useState(false)
  const [notice, tell] = useState('')
  const [selected, select] = useState<{person: Person; action: Exclude<Action, 'passportList'>}>()
  const [doc, reveal] = useState<DocumentFields>()
  const [until, change] = useState('')
  const active = useRef<AbortController | null>(null)
  const term = query.trim().toLowerCase()
  const matches = rows.filter(
    (p) =>
      (!filter || p.Status === filter) &&
      [p.Code, p.Name, p.GroupLabel].some((s) => s?.toLowerCase().includes(term)),
  )
  const pages = Math.max(1, Math.ceil(matches.length / size))
  const current = Math.min(page, pages)
  const person = selected?.person
  const expires = Date.parse(until + '+08:00')
  const later =
    !!person &&
    expires > Math.max(Date.now(), Date.parse(person.PassportUntil)) &&
    expires <= Date.parse(endsAt)

  function reset() {
    select(undefined)
    reveal(undefined)
    change('')
  }
  function narrow() {
    reset()
    go(1)
  }
  async function run(action: Action, p?: Person) {
    if (active.current || !visible()) return
    const writing = action === 'passportExtend' || action === 'passportRestore'
    if (writing && (!p?.CanExtend || (action === 'passportExtend' ? !later : !p.Extended))) return
    if (action === 'passportRead' && !p?.CanRead) return
    const request = new AbortController()
    active.current = request
    const call = (Action: Action, data?: object) =>
      api.overseas({Action, Event: event, Version: version, Assignment: assignment, ...data}, request.signal)
    pending(true)
    busy(true)
    reveal(undefined)
    tell('')
    let saved = false
    try {
      if (p) {
        const value = await call(action, {
          Entry: p.Entry,
          Subject: p.Subject,
          Expected: p.Revision,
          ...(action === 'passportExtend' ? {Expires: new Date(expires).toISOString()} : {}),
        })
        if (request.signal.aborted || !visible()) return
        if (action === 'passportRead') {
          const data = value as DocumentFields
          if (
            !['Family', 'Given', 'Number', 'Expiry', 'Nationality', 'IssuingCountry'].every(
              (k) => typeof data?.[k as keyof DocumentFields] === 'string',
            ) ||
            !data.Number
          )
            throw Error()
          reveal(data)
          return
        }
        if ((value as {saved?: boolean})?.saved !== true) throw Error()
        saved = true
      }
      reset()
      const next = summaries(await call('passportList'))
      if (request.signal.aborted || !visible()) return
      show(next)
      if (saved) tell('已更新個人護照期限。')
    } catch {
      if (!request.signal.aborted) {
        reset()
        search('')
        show([])
        tell(
          saved
            ? '已儲存，請重新載入清單。'
            : writing
              ? '請重新載入核對個人期限，勿重複送出。'
              : '無法讀取護照資料，請重新載入清單。',
        )
      }
    } finally {
      if (active.current === request) {
        active.current = null
        pending(false)
        busy(false)
      }
    }
  }
  const load = useEffectEvent(() => {
    void run('passportList')
  })
  useEffect(() => {
    load()
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [])
  useEffect(() => {
    if (!doc) return
    const timer = setTimeout(() => reveal(undefined), Math.min(60000, Date.parse(endsAt) - Date.now()))
    return () => clearTimeout(timer)
  }, [doc, endsAt])
  const labels = Object.keys(passportLabels) as PassportStatus[]
  return (
    <section className="passport-roster sentry-block" data-sentry-block="" aria-busy={working}>
      <div className="toolbar-actions">
        <strong>{tr('共 {0} 人', rows.length)}</strong>
        <Button variant="ghost" isDisabled={working} onPress={() => void run('passportList')}>
          {tr('重新載入')}
        </Button>
      </div>
      {notice && <p role="status">{tr(notice)}</p>}
      <fieldset disabled={working}>
        <label>
          {tr('搜尋姓名、編號或海外團體')}
          <input
            type="search"
            autoComplete="off"
            value={query}
            onChange={(e) => {
              narrow()
              search(e.target.value)
            }}
          />
        </label>
        <div className="annual-shortcuts">
          <button
            type="button"
            aria-pressed={!filter}
            onClick={() => {
              narrow()
              choose(undefined)
            }}
          >
            {tr('全部')} <b>{rows.length}</b>
          </button>
          {labels.map((key) => {
            const count = rows.filter((p) => p.Status === key).length
            if (key === 'unverified' && !count && filter !== key) return null
            return (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => {
                  narrow()
                  choose(key)
                }}
              >
                {tr(passportLabels[key])} <b>{count}</b>
              </button>
            )
          })}
        </div>
        {!working && !notice && !matches.length && <p>{tr('沒有符合條件的參加者。')}</p>}
        {matches.slice((current - 1) * size, current * size).map((p) => (
          <article key={p.Entry + p.Subject}>
            <strong>{p.Name}</strong> · {p.Code} {p.GroupLabel && <>· {p.GroupLabel}</>}
            <p>
              {tr(passportLabels[p.Status])}
              {(p.PassportMode === 'booking' || p.PassportMode === 'event') && (
                <> · {tr(p.PassportMode === 'booking' ? '辦公室代訂' : '海外及特殊狀況')}</>
              )}
            </p>
            {Date.parse(p.PassportUntil) > 0 && (
              <p>
                {tr('護照最後受理時間（台灣）')} {localTime(p.PassportUntil, true)}{' '}
                {p.Extended && tr('已展延')}
              </p>
            )}
            <div className="toolbar-actions">
              {p.CanRead && (
                <Button
                  variant="secondary"
                  isDisabled={working}
                  onPress={() => {
                    reset()
                    select({person: p, action: 'passportRead'})
                    void run('passportRead', p)
                  }}
                >
                  {tr('查看護照')}
                </Button>
              )}
              {p.CanExtend && (
                <Button
                  variant="secondary"
                  isDisabled={working}
                  onPress={() => {
                    reset()
                    select({person: p, action: 'passportExtend'})
                  }}
                >
                  {tr('展延護照期限')}
                </Button>
              )}
              {p.Extended && p.CanExtend && (
                <Button
                  variant="ghost"
                  isDisabled={working}
                  onPress={() => {
                    reset()
                    select({person: p, action: 'passportRestore'})
                  }}
                >
                  {tr('恢復場次期限')}
                </Button>
              )}
            </div>
            {selected && person?.Entry === p.Entry && person.Subject === p.Subject && person.Revision === p.Revision && (
              <div className="passport-detail">
                {selected.action === 'passportRead' ? (
                  doc && (
                    <>
                      <dl>
                        <dt>{tr('護照英文姓')}</dt>
                        <dd>{doc.Family}</dd>
                        <dt>{tr('護照英文名')}</dt>
                        <dd>{doc.Given}</dd>
                        <dt>{tr('護照號碼')}</dt>
                        <dd>{doc.Number}</dd>
                        <dt>{tr('護照效期')}</dt>
                        <dd>{doc.Expiry}</dd>
                        <dt>{tr('國籍')}</dt>
                        <dd>{doc.Nationality}</dd>
                        <dt>{tr('核發國')}</dt>
                        <dd>{doc.IssuingCountry}</dd>
                      </dl>
                      <Button variant="ghost" onPress={reset}>
                        {tr('隱藏護照')}
                      </Button>
                    </>
                  )
                ) : (
                  <>
                    {selected.action === 'passportExtend' ? (
                      <>
                        <label>
                          {tr('展延至（台灣時間）')}
                          <input
                            type="datetime-local"
                            step="1"
                            value={until}
                            onChange={(e) => change(e.target.value)}
                          />
                        </label>
                        <p>{tr('請填晚於目前期限及現在的時間，最晚為場次結束。從所填時間起停止受理。')}</p>
                        <p>
                          {tr('結束時間')} {localTime(endsAt).replace('T', ' ')}
                        </p>
                      </>
                    ) : (
                      <p>{tr('取消這位參加者的展延。若場次期限已過，將立即停止受理。')}</p>
                    )}
                    <p>{tr('只調整個人護照期限，不變更訂票委託、住宿或團體連結。')}</p>
                    <div className="toolbar-actions">
                      <Button
                        isDisabled={working || (selected.action === 'passportExtend' && !later)}
                        onPress={() => void run(selected.action, p)}
                      >
                        {tr(selected.action === 'passportExtend' ? '確認展延' : '確認恢復')}
                      </Button>
                      <Button variant="ghost" isDisabled={working} onPress={reset}>
                        {tr('取消')}
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </article>
        ))}
        {pages > 1 && (
          <PaginationBar
            page={current}
            totalPages={pages}
            countLabel={matches.length + ' ' + tr('人')}
            labels={{previous: tr('上一頁'), next: tr('下一頁')}}
            onPageChange={(n) => {
              reset()
              go(n)
            }}
          />
        )}
      </fieldset>
    </section>
  )
}

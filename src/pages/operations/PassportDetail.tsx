import {useEffect, useEffectEvent, useLayoutEffect, useRef, useState} from 'react'
import {PassportPhoto} from './PassportPhoto'
import {Button} from '@hallelujahhomechurch/ui'
import {registrationId} from './registration-receipts'
import {passportDocumentParts, passportName} from './passport-name'
import {PassportNameRows} from './PassportNameRows'
import {PassportCorrectionForm, type PassportCorrection} from './PassportCorrectionForm'
import {useStaffCopy} from '../../preferences/staff-copy'
import {localTime} from './annual-deadlines'
import {onlyPhotoMissing, passportDisplay, passportLabels} from './passport-status'
import {useVisibleOffice} from './office-session'
import type {Person, PassportAccess} from './usePassports'

type DocumentFields = {
  PassportName?: string
  PassportAlias?: string
  NameBlank?: string
  UnsplitName?: string
  NameNeedsCorrection?: boolean
  Family: string
  Given: string
  Number: string
  Expiry: string
  Nationality: string
  IssuingCountry: string
}
type Action = 'passportRead' | 'passportExtend' | 'passportRestore' | 'passportCorrect' | 'passportCreate' | 'passportAddPhoto'
export function PassportDetail({
  api,
  event,
  version,
  assignment,
  endsAt,
  p,
  passportTab,
  generation,
  busy,
  fail,
  reload,
}: PassportAccess & {
  p: Person
  passportTab?: boolean
  generation?: number
  busy: (value: boolean) => void
  fail: (message: string) => void
  reload: (corrected?: boolean) => Promise<void>
}) {
  const tr = useStaffCopy()
  const visible = useVisibleOffice()
  const [working, pending] = useState(false)
  const [readFailed, setReadFailed] = useState(false)
  const [selected, select] = useState<Action>()
  const [doc, reveal] = useState<DocumentFields>()
  const [documentRevision, setDocumentRevision] = useState<string>()
  const [until, change] = useState('')
  const active = useRef<AbortController | null>(null)
  const expires = Date.parse(until + '+08:00')
  const later = expires > Math.max(Date.now(), Date.parse(p.PassportUntil)) && expires <= Date.parse(endsAt)

  const creating = selected === 'passportCreate'
  const editing = creating || selected === 'passportAddPhoto' || selected === 'passportCorrect'
  function allowed(action: Action) {
    if (action === 'passportCreate') return p.CanCreatePassport && !p.CanRead
    return doc && documentRevision === p.Revision && registrationId(p.PassportVersion) &&
      (action === 'passportAddPhoto' ? p.CanAddPassportPhoto : p.CanCorrectPassport)
  }
  function reset() {
    setReadFailed(false)
    select(undefined)
    if (!passportTab) reveal(undefined)
    change('')
  }
  async function run(action: Action, correction?: PassportCorrection) {
    if (active.current || !visible() || !(Date.parse(endsAt) > Date.now())) return
    const correcting = action === 'passportCorrect' || action === 'passportAddPhoto' || action === 'passportCreate'
    const writing = action !== 'passportRead'
    if (correcting ? !correction || !allowed(action)
      : writing && (!p.CanExtend || (action === 'passportExtend' ? !later : !p.Extended))) return
    if (action === 'passportRead' && !p.CanRead) return
    const request = new AbortController()
    active.current = request
    pending(true)
    if (writing || !passportTab) busy(true)
    if (!passportTab && !correcting) reveal(undefined)

    try {
      const value = await api.overseas(
        {
          Action: action,
          Event: event,
          Version: version,
          Assignment: assignment,
          Entry: p.Entry,
          Subject: p.Subject,
          Expected: p.Revision,
          ...(action === 'passportExtend' ? {Expires: new Date(expires).toISOString()} : {}),
          ...(correcting && action !== 'passportCreate' ? {PassportVersion:p.PassportVersion} : {}),
          ...correction,
        },
        request.signal,
      )
      if (request.signal.aborted || !visible() || Date.now() >= Date.parse(endsAt)) return
      if (action === 'passportRead') {
        const data = value as DocumentFields
        if (
          !data ||
          !(passportName(data) || data.NameNeedsCorrection === true && (data.Family || data.Given || data.PassportName)) ||
          !['Number', 'Expiry', 'Nationality', 'IssuingCountry'].every(
            (k) => typeof data?.[k as keyof DocumentFields] === 'string',
          ) ||
          !data.Number || (data.PassportAlias !== undefined && typeof data.PassportAlias !== 'string')
        )
          throw Error()
        reveal(data)
        setDocumentRevision(p.Revision)
        return
      }
      if ((value as {saved?: boolean})?.saved !== true) throw Error()
      reset()
      if (correcting) { reveal(undefined); setDocumentRevision(undefined) }
      await reload(correcting)
    } catch (error) {
      if (!request.signal.aborted) {
        reset()
        if (!writing && passportTab) {
          setReadFailed(true)
          return
        }
        if (correcting) { reveal(undefined); setDocumentRevision(undefined) }
        if (correcting && error instanceof Error && 'status' in error && error.status === 422) {
          fail('活動開始日後效期不足六個月')
          return
        }
        fail(correcting ? '請重新載入護照確認儲存結果，勿重複送出。' : writing ? '請重新載入核對個人期限，勿重複送出。' : '無法讀取護照資料，請重新載入清單。')
      }
    } finally {
      if (active.current === request) {
        active.current = null
        pending(false)
        if (writing || !passportTab) busy(false)
      }
    }
  }
  function read() {
    reset()
    select('passportRead')
    void run('passportRead')
  }
  const onEnter = useEffectEvent(()=>{
    if(!editing&&!working&&(!selected||selected==='passportRead'))read()
  })
  useEffect(() => {
    if (!passportTab || !p.CanRead) return
    // Defer until the active tab survives StrictMode setup and cleanup.
    const id = setTimeout(onEnter, 0)
    return () => clearTimeout(id)
  }, [passportTab, p.CanRead, p.Revision,generation])
  useLayoutEffect(() => () => {
    if(active.current){
      active.current.abort()
      active.current=null
      busy(false)
    }
  }, [busy])
  useEffect(() => {
    if (!doc && !creating) return
    const deadline = Math.min(Date.parse(endsAt), passportTab || creating ? Infinity : Date.now() + 60000)
    let timer: ReturnType<typeof setTimeout>
    function expire() {
      const remaining = deadline - Date.now()
      if (remaining > 0) timer = setTimeout(expire, Math.min(remaining, 2_147_483_647))
      else {
        reveal(undefined)
        select(undefined)
      }
    }
    expire()
    return () => clearTimeout(timer)
  }, [doc, endsAt, passportTab, creating])
  const Heading = passportTab ? 'h3' : 'h4'
  return (
    <section className="sentry-block" data-sentry-block="" aria-busy={working}>
      <div className={passportTab ? 'passport-heading' : 'annual-block-title toolbar-actions'}>
        <Heading>{tr('護照')}</Heading>
        {p.CanReadPhoto && (
          <PassportPhoto
            key={[event, version, assignment, p.Entry, p.Subject, p.Revision, endsAt].join('/')}
            api={api} event={event} version={version} assignment={assignment} endsAt={endsAt} p={p}
          />
        )}
      </div>
      <p>
        {tr(passportLabels[passportDisplay(p)])}
        {p.Status==='overdue' && onlyPhotoMissing(p) && <small> · {tr('待補照片')}</small>}
        {p.Status!=='provided'&&p.Status!=='unverified'&&!onlyPhotoMissing(p)&&Array.isArray(p.Missing)&&p.Missing.map(key=>{
          const reason=new Map([['passportName','請依護照補填英文姓、名'],['passportAlias','護照外文別名'],['passportNumber','護照號碼'],['nationality','國籍'],['issuingCountry','核發國'],['passportExpiry','護照效期無效或已過期'],['shortValidity','活動開始日後效期不足六個月'],['passportPhoto','護照照片']]).get(key)
          return reason?<small key={key}> · {tr(reason)}</small>:null
        })}
        {(p.PassportMode === 'booking' || p.PassportMode === 'event') && (
          <> · {tr(p.PassportMode === 'booking' ? '辦公室代訂' : '海外及特殊狀況')}</>
        )}
      </p>
      {p.PhotoOnly && onlyPhotoMissing(p) && p.Status==='missing' && <p>{tr(p.TicketProgress ? '機票已完成登記，請補交護照照片。' : '已出票，待補交原護照照片。護照文字與票務資料仍鎖定。')}</p>}
      {p.CareReview && <p>{tr('更正生日後，請核對原照顧安排。')}</p>}
      {passportTab && working && selected === 'passportRead' && <p role="status">{tr('讀取中…')}</p>}
      {readFailed && <p role="alert">{tr('無法讀取護照資料')}</p>}
      {p.CanRead && (!passportTab || readFailed) && (
        <Button variant="secondary" isDisabled={working} onPress={read}>
          {tr(passportTab ? '重試' : '查看護照')}
        </Button>
      )}
      {p.CanCreatePassport && !editing && <Button isDisabled={working} onPress={() => select('passportCreate')}>{tr('新增護照資料')}</Button>}
      {doc && p.CanRead && documentRevision === p.Revision && (
        <div className={passportTab ? undefined : 'passport-detail'}>
          <dl>
            <PassportNameRows name={passportName(doc) || doc.Family || doc.Given} parts={passportDocumentParts(doc)} copy={!doc.NameNeedsCorrection} />
            <div><dt>{tr('護照外文別名')}</dt><dd dir="auto">{doc.PassportAlias || '—'}</dd></div>
            <div><dt>{tr('護照號碼')}</dt><dd>{doc.Number}</dd></div>
            <div><dt>{tr('護照效期')}</dt><dd>{doc.Expiry}</dd></div>
            <div><dt>{tr('國籍')}</dt><dd>{doc.Nationality}</dd></div>
            <div><dt>{tr('核發國')}</dt><dd>{doc.IssuingCountry}</dd></div>
          </dl>
          {doc.NameNeedsCorrection && <p>{tr('這份舊資料的護照姓名仍需更正。')}</p>}
          {p.CanAddPassportPhoto && !editing && <Button isDisabled={working} onPress={() => select('passportAddPhoto')}>{tr('補上護照照片')}</Button>}
          {p.CanCorrectPassport && registrationId(p.PassportVersion) && !editing && <Button variant="secondary" isDisabled={working} onPress={() => select('passportCorrect')}>{tr('更正護照')}</Button>}
          {!passportTab && <Button variant="ghost" onPress={reset}>{tr('隱藏護照')}</Button>}
        </div>
      )}
      {Date.parse(p.PassportUntil) > 0 && (
        <p>
          {tr('護照最後受理時間（台灣）')} {localTime(p.PassportUntil, true)} {p.Extended && tr('已展延')}
        </p>
      )}
      <div className="toolbar-actions">
        {!editing && p.CanExtend && (
          <Button
            variant="secondary"
            isDisabled={working}
            onPress={() => {
              reset()
              select('passportExtend')
            }}
          >
            {tr('展延護照期限')}
          </Button>
        )}
        {!editing && p.Extended && p.CanExtend && (
          <Button
            variant="ghost"
            isDisabled={working}
            onPress={() => {
              reset()
              select('passportRestore')
            }}
          >
            {tr('恢復場次期限')}
          </Button>
        )}
      </div>
      {editing && allowed(selected) && <PassportCorrectionForm key={selected} mode={selected} document={doc}
        canKeepPhoto={selected === 'passportCorrect' && p.CanKeepPhoto === true} busy={working}
        close={() => select(undefined)} save={correction => void run(selected, correction)}/>}
      {(selected === 'passportExtend' || selected === 'passportRestore') && (
        <div className="passport-detail">
          {selected === 'passportExtend' ? (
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
              <p>{tr(registrationId(p.Group)
                ? '請填晚於目前期限及現在的時間，不能超過團體連結效期或場次結束時間。若連結已停用或效期不足，請先到「海外團體連結」重新啟用或延長效期。從所填時間起停止受理。'
                : '請填晚於目前期限及現在的時間，最晚為場次結束。從所填時間起停止受理。')}</p>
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
              isDisabled={working || (selected === 'passportExtend' && !later)}
              onPress={() => void run(selected)}
            >
              {tr(selected === 'passportExtend' ? '確認展延' : '確認恢復')}
            </Button>
            <Button variant="ghost" isDisabled={working} onPress={reset}>
              {tr('取消')}
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

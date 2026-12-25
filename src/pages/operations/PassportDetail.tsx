import {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {Image as ImageIcon} from 'lucide-react'
import {Button} from '@hallelujahhomechurch/ui'
import {registrationId} from './registration-receipts'
import {passportDocumentParts, passportName} from './passport-name'
import {PassportNameRows} from './PassportNameRows'
import {useStaffCopy} from '../../preferences/staff-copy'
import {localTime} from './annual-deadlines'
import {passportLabels} from './passport-status'
import {useVisibleOffice} from './office-session'
import type {Person, PassportAccess} from './usePassports'

type DocumentFields = {
  PassportName?: string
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
type Action = 'passportRead' | 'passportExtend' | 'passportRestore'
export function PassportDetail({
  api,
  event,
  version,
  assignment,
  endsAt,
  p,
  busy,
  fail,
  reload,
}: PassportAccess & {
  p: Person
  busy: (value: boolean) => void
  fail: (message: string) => void
  reload: () => Promise<void>
}) {
  const tr = useStaffCopy()
  const visible = useVisibleOffice()
  const [working, pending] = useState(false)
  const [selected, select] = useState<Action>()
  const [doc, reveal] = useState<DocumentFields>()
  const [until, change] = useState('')
  const [photoVersion, setPhotoVersion] = useState<string>()
  const [photoStatus, photoState] = useState<'loading'|'missing'|'available'|'failed'>('loading')
  const [image, showImage] = useState<string>()
  const [photoBusy, setPhotoBusy] = useState(false)
  const photoRequest = useRef<AbortController | null>(null)
  const active = useRef<AbortController | null>(null)
  const expires = Date.parse(until + '+08:00')
  const later = expires > Math.max(Date.now(), Date.parse(p.PassportUntil)) && expires <= Date.parse(endsAt)

  useEffect(() => {
    showImage(undefined)
    setPhotoVersion(undefined)
    photoState('loading')
    if (!p.CanReadPhoto) return
    const controller = new AbortController()
    const request = {Action:'passportPhotoStatus',Event:event,Version:version,Assignment:assignment,Entry:p.Entry,Subject:p.Subject,Expected:p.Revision}
    void api.overseas(request,controller.signal).then(value => {
      if(controller.signal.aborted)return
      const state=value as {present?:boolean;version?:string}
      if(state.present===false){photoState('missing');return}
      if(!state.present || !registrationId(state.version))throw Error()
      setPhotoVersion(state.version)
      photoState('available')
    }).catch(()=>{if(!controller.signal.aborted)photoState('failed')})
    return () => {controller.abort();photoRequest.current?.abort();photoRequest.current=null}
  },[api,event,version,assignment,p.Entry,p.Subject,p.Revision,p.CanReadPhoto])

  async function openPhoto() {
    if(!photoVersion || photoRequest.current || !visible())return
    const controller=new AbortController()
    photoRequest.current=controller
    setPhotoBusy(true)
    try {
      const state=await api.overseas({Action:'passportPhotoRead',Event:event,Version:version,Assignment:assignment,Entry:p.Entry,Subject:p.Subject,Expected:p.Revision,AttachmentVersion:photoVersion},controller.signal) as {version?:string;imageBase64?:string}
      if(controller.signal.aborted || !visible())return
      if(state.version!==photoVersion || !state.imageBase64 || !/^[A-Za-z0-9_-]+$/.test(state.imageBase64))throw Error()
      showImage('data:image/jpeg;base64,'+state.imageBase64.replace(/-/g,'+').replace(/_/g,'/'))
    }catch{if(!controller.signal.aborted){photoState('failed');showImage(undefined)}}
    finally{if(photoRequest.current===controller){photoRequest.current=null;setPhotoBusy(false)}}
  }
  useEffect(()=>{
    if(!image)return
    const clear=()=>showImage(undefined)
    const timeout=setTimeout(clear,Math.max(0,Math.min(60000,Date.parse(endsAt)-Date.now())))
    document.addEventListener('visibilitychange',clear)
    return()=>{clearTimeout(timeout);document.removeEventListener('visibilitychange',clear)}
  },[image,endsAt])

  function reset() {
    select(undefined)
    reveal(undefined)
    change('')
  }
  async function run(action: Action) {
    if (active.current || !visible()) return
    const writing = action === 'passportExtend' || action === 'passportRestore'
    if (writing && (!p.CanExtend || (action === 'passportExtend' ? !later : !p.Extended))) return
    if (action === 'passportRead' && !p.CanRead) return
    const request = new AbortController()
    active.current = request
    pending(true)
    busy(true)
    reveal(undefined)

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
        },
        request.signal,
      )
      if (request.signal.aborted || !visible()) return
      if (action === 'passportRead') {
        const data = value as DocumentFields
        if (
          !data ||
          !(passportName(data) || data.NameNeedsCorrection === true && (data.Family || data.Given || data.PassportName)) ||
          !['Number', 'Expiry', 'Nationality', 'IssuingCountry'].every(
            (k) => typeof data?.[k as keyof DocumentFields] === 'string',
          ) ||
          !data.Number
        )
          throw Error()
        reveal(data)
        return
      }
      if ((value as {saved?: boolean})?.saved !== true) throw Error()
      reset()
      await reload()
    } catch {
      if (!request.signal.aborted) {
        reset()
        fail(writing ? '請重新載入核對個人期限，勿重複送出。' : '無法讀取護照資料，請重新載入清單。')
      }
    } finally {
      if (active.current === request) {
        active.current = null
        pending(false)
        busy(false)
      }
    }
  }
  useLayoutEffect(() => () => {
    if(active.current){
      active.current.abort()
      active.current=null
      busy(false)
    }
  }, [busy])
  useEffect(() => {
    if (!doc) return
    const timer = setTimeout(() => reveal(undefined), Math.min(60000, Date.parse(endsAt) - Date.now()))
    return () => clearTimeout(timer)
  }, [doc, endsAt])
  return (
    <section className="sentry-block" data-sentry-block="" aria-busy={working}>
      <div className="toolbar-actions">
        <h4 className="annual-block-title">{tr('護照')}</h4>
        {photoVersion && <Button variant="ghost" aria-label={tr('預覽護照照片')} isDisabled={photoBusy}
          className="min-h-11 min-w-11 rounded-full" onPress={()=>void openPhoto()}><ImageIcon size={20} aria-hidden="true"/></Button>}
      </div>
      {p.CanReadPhoto && photoStatus==='missing' && <p>{tr('未附照片')}</p>}
      {p.CanReadPhoto && photoStatus==='failed' && <p role="alert">{tr('無法讀取護照照片')}</p>}
      {image && <div className="passport-detail"><img src={image} alt={tr('護照照片')} style={{maxWidth:'100%'}}/><Button variant="ghost" onPress={()=>showImage(undefined)}>{tr('關閉')}</Button></div>}
      <p>
        {tr(passportLabels[p.Status])}
        {p.Status!=='provided'&&Array.isArray(p.Missing)&&p.Missing.map(key=>{
          const reason=new Map([['passportName','請依護照補填英文姓、名'],['passportNumber','護照號碼'],['nationality','國籍'],['issuingCountry','核發國'],['passportExpiry','護照效期無效或已過期'],['shortValidity','活動開始日後效期不足六個月'],['passportPhoto','護照照片']]).get(key)
          return reason?<small key={key}> · {tr(reason)}</small>:null
        })}
        {(p.PassportMode === 'booking' || p.PassportMode === 'event') && (
          <> · {tr(p.PassportMode === 'booking' ? '辦公室代訂' : '海外及特殊狀況')}</>
        )}
      </p>
      {Date.parse(p.PassportUntil) > 0 && (
        <p>
          {tr('護照最後受理時間（台灣）')} {localTime(p.PassportUntil, true)} {p.Extended && tr('已展延')}
        </p>
      )}
      <div className="toolbar-actions">
        {p.CanRead && (
          <Button
            variant="secondary"
            isDisabled={working}
            onPress={() => {
              reset()
              select('passportRead')
              void run('passportRead')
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
              select('passportExtend')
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
              select('passportRestore')
            }}
          >
            {tr('恢復場次期限')}
          </Button>
        )}
      </div>
      {selected && (
        <div className="passport-detail">
          {selected === 'passportRead' ? (
            doc && (
              <>
                <dl>
                  <PassportNameRows name={passportName(doc) || doc.Family || doc.Given} parts={passportDocumentParts(doc)} copy={!doc.NameNeedsCorrection} />
                  <dt>{tr('護照號碼')}</dt>
                  <dd>{doc.Number}</dd>
                  <dt>{tr('護照效期')}</dt>
                  <dd>{doc.Expiry}</dd>
                  <dt>{tr('國籍')}</dt>
                  <dd>{doc.Nationality}</dd>
                  <dt>{tr('核發國')}</dt>
                  <dd>{doc.IssuingCountry}</dd>
                </dl>
                {doc.NameNeedsCorrection && <p>{tr('這份舊資料的護照姓名仍需更正。')}</p>}
                <Button variant="ghost" onPress={reset}>
                  {tr('隱藏護照')}
                </Button>
              </>
            )
          ) : (
            <>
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
            </>
          )}
        </div>
      )}
    </section>
  )
}

import {useEffect, useRef, useState} from 'react'
import {Button, Input, passportCountries} from '@hallelujahhomechurch/ui'
import {PassportPhotoField, PassportPhotoPreview} from '@hallelujahhomechurch/ui/passport'
import {useStaffLocale} from '../../preferences/locale-context'
import {useStaffCopy} from '../../preferences/staff-copy'
import {passportNameParts} from './passport-name'

export type CorrectionDocument = {
  Family: string
  Given: string
  NameBlank?: string
  PassportAlias?: string
  Number: string
  Expiry: string
  Nationality: string
  IssuingCountry: string
}
export type PassportCorrection = {
  Passport?: CorrectionDocument
  Reason?: string
  Operation: string
  KeepPhoto?: true
  ImageBase64?: string
}

// Prepare the original page as a JPEG in memory, within Account's 2 MiB limit.
async function preparePhoto(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png'].includes(file.type) || file.size === 0 || file.size > 12 * 1024 * 1024) throw Error()
  const bitmap = await createImageBitmap(file)
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 40_000_000) throw Error()
    const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw Error()
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const data = canvas.toDataURL('image/jpeg', 0.85)
    canvas.width = 0
    canvas.height = 0
    if (!data.startsWith('data:image/jpeg;base64,')) throw Error()
    const encoded = data.slice('data:image/jpeg;base64,'.length).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    if (!encoded || encoded.length > Math.ceil(2 * 1024 * 1024 * 4 / 3)) throw Error()
    return encoded
  } finally {
    bitmap.close()
  }
}

export function PassportCorrectionForm({mode, document: original, canKeepPhoto, busy, close, save}: {
  mode: 'passportCorrect' | 'passportCreate' | 'passportAddPhoto'
  document?: CorrectionDocument
  canKeepPhoto: boolean
  busy: boolean
  close: () => void
  save: (correction: PassportCorrection) => void
}) {
  const tr = useStaffCopy()
  const locale = useStaffLocale()
  const countries = passportCountries(locale)
  const [document, setDocument] = useState<CorrectionDocument>(() => ({
    Family: original?.Family || '', Given: original?.Given || '', NameBlank: original?.NameBlank, PassportAlias: original?.PassportAlias || '',
    Number: original?.Number || '', Expiry: original?.Expiry || '', Nationality: original?.Nationality || '', IssuingCountry: original?.IssuingCountry || '',
  }))
  const initial = useRef(document)
  const [reason, setReason] = useState('')
  const [keep, setKeep] = useState(false)
  const [image, setImage] = useState<string>()
  const [picking, setPicking] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [photoError, setPhotoError] = useState(false)
  const [preview, setPreview] = useState(false)
  const operation = useRef(crypto.randomUUID())
  const selection = useRef(0)
  useEffect(() => () => {selection.current += 1}, [])

  const field = (name: keyof CorrectionDocument, value: string) => {
    setDocument(previous => ({...previous, [name]: value}))
    setKeep(false)
  }
  function selectFile(file: File) {
    const current = ++selection.current
    setKeep(false)
    setImage(undefined)
    setPhotoError(false)
    setProcessing(true)
    void preparePhoto(file).then(result => {
      if (selection.current === current) setImage(result)
    }).catch(() => {
      if (selection.current === current) setPhotoError(true)
    }).finally(() => {
      if (selection.current === current) setProcessing(false)
    })
  }
  const nameReady = !!passportNameParts({surname: document.Family, givenNames: document.Given, blank: document.NameBlank})
  const changed = JSON.stringify(initial.current) !== JSON.stringify(document) || !!image
  const photoOnly = mode === 'passportAddPhoto'
  const correcting = mode === 'passportCorrect'
  const hint = picking || processing ? '正在處理護照照片…'
    : !photoOnly && !nameReady ? '請依護照補填英文姓、名'
    : !photoOnly && !document.Number.trim() ? '請填寫護照號碼。'
    : !photoOnly && !document.Expiry ? '請填寫護照效期。'
    : !photoOnly && !document.Nationality ? '請選擇國籍。'
    : !photoOnly && !document.IssuingCountry ? '請選擇核發國。'
    : correcting && !reason.trim() ? '請填寫更正原因。'
    : !image && !(canKeepPhoto && keep) ? (canKeepPhoto ? '請核對原照片或選擇新照片。' : '請選擇護照照片。')
    : !changed ? '尚未變更護照資料或照片。' : ''
  const valid = !busy && !hint && !photoError
  const countrySelect = (key: 'Nationality' | 'IssuingCountry', title: string) => {
    const value = document[key]
    const selected = countries.find(country => country.id === value || country.alpha3 === value)?.id || ''
    return <label>{tr(title)}
      <select value={selected} disabled={busy} onChange={e => field(key, e.target.value)}>
        <option value="">{tr('請選擇')}</option>
        {countries.map(country => <option value={country.id} key={country.id}>{country.label}</option>)}
      </select>
    </label>
  }
  return <form className="passport-detail" autoComplete="off" onSubmit={e => {
    e.preventDefault()
    if (!valid) return
    const Passport = {...document, NameBlank:document.NameBlank || undefined, PassportAlias:document.PassportAlias?.trim() || undefined}
    save({
      Operation:operation.current,
      ...(!photoOnly ? {Passport} : {}),
      ...(correcting ? {Reason:reason.trim()} : {}),
      ...(canKeepPhoto && keep ? {KeepPhoto:true} : {ImageBase64:image}),
    })
  }}>
    <p>{tr(photoOnly ? '請核對照片與上方護照資料相符。只會補上照片，護照文字不變。'
      : correcting ? '逐項核對護照與照片後儲存更正。' : '請依護照填寫資料並選擇照片，僅用於本次年會。')}</p>
    {!photoOnly && <>
    <label>{tr('護照英文姓')}<Input value={document.Family} maxLength={128} disabled={busy || document.NameBlank === 'family'} onChange={e => field('Family', e.target.value)}/></label>
    <label>{tr('護照英文名')}<Input value={document.Given} maxLength={128} disabled={busy || document.NameBlank === 'given'} onChange={e => field('Given', e.target.value)}/></label>
    <label>{tr('護照姓名欄位')}
      <select disabled={busy} value={document.NameBlank || ''} onChange={e => {
        const NameBlank = e.target.value
        setDocument(previous => ({...previous, NameBlank, ...(NameBlank === 'family' ? {Family:''} : NameBlank === 'given' ? {Given:''} : {})}))
        setKeep(false)
      }}>
        <option value="">{tr('姓、名均有填寫')}</option>
        <option value="family">{tr('已確認護照姓欄空白')}</option>
        <option value="given">{tr('已確認護照名欄空白')}</option>
      </select>
    </label>
    <label>{tr('護照外文別名（選填）')}<Input value={document.PassportAlias ?? ''} maxLength={128} disabled={busy} onChange={e => field('PassportAlias', e.target.value)}/></label>
    <label>{tr('護照號碼')}<Input value={document.Number} disabled={busy} maxLength={32} onChange={e => field('Number', e.target.value)}/></label>
    <label>{tr('護照效期')}<input type="date" value={document.Expiry} disabled={busy} onChange={e => field('Expiry', e.target.value)}/></label>
    {countrySelect('Nationality','國籍')}{countrySelect('IssuingCountry','核發國')}
    </>}
    {correcting && <label>{tr('更正原因')}<textarea value={reason} maxLength={500} disabled={busy} required onChange={e => setReason(e.target.value)}/></label>}
    {canKeepPhoto && <label><input type="checkbox" checked={keep} disabled={busy || processing || !!image} onChange={e => setKeep(e.target.checked)}/> {tr('我已核對原護照照片，與更正後資料相符。')}</label>}
    <PassportPhotoField label={tr(canKeepPhoto ? '更換護照照片' : '護照照片')} labels={{add:tr('選擇護照照片'), drop:tr('拖曳照片至此'), tooManyFiles:tr('請選擇一張照片'), replace:tr('更換照片'), remove:tr('移除照片')}}
      selected={image ? tr('照片已選好') : undefined} accept="image/jpeg,image/png" isDisabled={busy} pending={processing}
      error={photoError ? tr('無法處理護照照片，請選擇清晰的 JPEG 或 PNG。') : undefined}
      onPicking={setPicking} onFile={selectFile} onRejected={() => {selection.current++; setProcessing(false); setImage(undefined); setPhotoError(true)}} onRemove={() => {selection.current++; setImage(undefined); setProcessing(false); setPhotoError(false)}}
      actions={image && <Button type="button" variant="ghost" isDisabled={busy} onPress={() => setPreview(true)}>{tr('預覽照片')}</Button>}/>
    {preview && image && <PassportPhotoPreview locale={locale} title={tr('護照照片')} closeLabel={tr('關閉')} source={'data:image/jpeg;base64,'+image.replace(/-/g,'+').replace(/_/g,'/')} onClose={() => setPreview(false)}/>}
    {!busy && !photoError && hint && <p role="status">{tr(hint)}</p>}
    <div className="toolbar-actions">
      <Button type="submit" isDisabled={!valid}>{tr(photoOnly ? '確認補上照片' : correcting ? '確認更正護照' : '確認新增護照')}</Button>
      <Button type="button" variant="ghost" isDisabled={busy} onPress={close}>{tr('取消')}</Button>
    </div>
  </form>
}

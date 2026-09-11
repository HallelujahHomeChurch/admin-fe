import {Button, Input, Label, TextField} from '@hallelujahhomechurch/ui'
import {useEffect, useRef, useState} from 'react'
import {useAuth} from '../auth/auth-context'
import {hasPermission} from '../lib/access-control'
import {CmsApiError, type BulletinWatermarkLookup as Lookup} from '../lib/cms-api'
import {useLocale} from '../preferences/locale-context'

const labels = {
  'zh-Hant': {title:'文件來源查核',code:'完整識別碼',reason:'查核理由',submit:'查核',notice:'核發紀錄只能證明文件曾核發至該帳號，不能單獨證明帳號本人外流。',missing:'找不到有效核發紀錄，請勿猜測帳號。',error:'無法查核，請確認權限、完整識別碼與理由後重試。',account:'帳號詳情'},
  'zh-Hans': {title:'文件来源查核',code:'完整识别码',reason:'查核理由',submit:'查核',notice:'核发记录只能证明文件曾核发至该账号，不能单独证明账号本人外流。',missing:'找不到有效核发记录，请勿猜测账号。',error:'无法查核，请确认权限、完整识别码与理由后重试。',account:'账号详情'},
  en: {title:'Document issuance lookup',code:'Complete trace code',reason:'Lookup reason',submit:'Look up',notice:'An issuance record shows the document was issued to an account. It does not prove that the account holder shared it.',missing:'No valid issuance record found. Do not infer an account.',error:'Lookup failed. Check permission, the complete code and reason, then retry.',account:'Account details'},
}
export function BulletinWatermarkLookup() {
  const {cmsApi,profile}=useAuth(); const {locale}=useLocale(); const copy=labels[locale]
  const allowed=hasPermission(profile,'bulletin:trace')
  const [code,setCode]=useState('');const [reason,setReason]=useState('');const [result,setResult]=useState<Lookup|null>(null)
  const [busy,setBusy]=useState(false);const [error,setError]=useState('')
  const request=useRef<AbortController|null>(null)
  useEffect(()=>()=>request.current?.abort(),[cmsApi,allowed,profile?.id])
  if(!allowed)return null
  const reasonLength=Array.from(reason.trim()).length
  async function lookup(event:React.FormEvent) {
    event.preventDefault();if(busy||reasonLength<10||reasonLength>300||!code.trim())return
    request.current?.abort(); const controller=new AbortController();request.current=controller
    setBusy(true);setError('');setResult(null)
    try {const value=await cmsApi.lookupBulletinWatermark(code.trim(),reason.trim(),controller.signal);if(!controller.signal.aborted)setResult(value)}
    catch(error){if(!controller.signal.aborted)setError(error instanceof CmsApiError&&error.status===404?copy.missing:copy.error)}
    finally{if(request.current===controller)setBusy(false)}
  }
  return <section className="bulletin-editor-section page-stack" aria-label={copy.title}>
    <h2>{copy.title}</h2><p>{copy.notice}</p>
    <form onSubmit={event=>void lookup(event)} className="page-stack">
      <TextField isDisabled={busy} value={code} onChange={value=>{setCode(value);setResult(null)}} isRequired><Label>{copy.code}</Label><Input maxLength={40} autoComplete="off" spellCheck={false}/></TextField>
      <TextField isDisabled={busy} value={reason} onChange={value=>{setReason(value);setResult(null)}} isRequired><Label>{copy.reason}</Label><Input maxLength={600} autoComplete="off"/></TextField>
      <Button type="submit" isDisabled={busy||!code.trim()||reasonLength<10||reasonLength>300}>{copy.submit}</Button>
    </form>
    {error?<p role="alert">{error}</p>:null}
    {result?<div role="status" className="page-stack"><code>{result.userId}</code><p>{result.issueId} / {result.locale} / {result.revision}</p><p>{result.issuedAt} / {result.rendererVersion}</p>{hasPermission(profile,'users:read')?<a href={`/users/${encodeURIComponent(result.userId)}`}>{copy.account}</a>:null}</div>:null}
  </section>
}

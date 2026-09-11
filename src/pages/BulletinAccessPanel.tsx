import { AlertDialog, Button, Switch } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import { CmsApiError } from '../lib/cms-api'
import { useLocale } from '../preferences/locale-context'
import { accessCopy, type useBulletinAccess } from './bulletin-access'

export function BulletinAccessPanel({ access }: { access: ReturnType<typeof useBulletinAccess> }) {
  const { cmsApi, profile } = useAuth()
  const { locale } = useLocale()
  const originalCopy = accessCopy[locale]
  const copy = access.state?.membershipEnabled ? originalCopy : {...originalCopy,
    off: locale === 'en' ? 'Close public bulletin downloads?' : locale === 'zh-Hans' ? '关闭公开周报下载？' : '關閉公開週報下載？',
    close: locale === 'en' ? 'Public bulletin access will close while PDF grants are withdrawn. Member downloads remain unavailable until explicitly enabled.' : locale === 'zh-Hans' ? '关闭公开周报并逐步撤回 PDF 授权。会员下载必须另行启用。' : '關閉公開週報並逐步撤回 PDF 授權。會員下載必須另行啟用。',
    disabling: locale === 'en' ? 'Closing public downloads' : locale === 'zh-Hans' ? '关闭公开下载中' : '關閉公開下載中',
  }
  const [target, setTarget] = useState<boolean | null>(null)
  const [activate, setActivate] = useState(false)
  const activationKey = useRef<{version: number; key: string} | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const request = useRef<{ target: boolean; version: number; retry: boolean; key: string } | null>(null)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const state = access.state
  const canChange = hasPermission(profile, 'cms:publish')
  async function mutate(enabled: boolean, retry = false) {
    if (!state || !canChange || busy) return
    const previous = request.current
    const operation = previous && previous.target === enabled && previous.version === state.version && previous.retry === retry
      ? previous : { target: enabled, version: state.version, retry, key: crypto.randomUUID() }
    request.current = operation
    controller.current = new AbortController()
    setBusy(true)
    setFailed(false)
    try {
      const value = await (retry ? cmsApi.retryBulletinAccess(operation.version, operation.key, controller.current.signal)
        : cmsApi.setBulletinAccess(enabled, operation.version, operation.key, controller.current.signal))
      access.accept(value)
      request.current = null
      setTarget(null)
    } catch (error) {
      if (controller.current.signal.aborted) return
      setFailed(true)
      if (error instanceof CmsApiError && error.status === 409) { request.current = null; access.refresh() }
      throw error
    } finally { setBusy(false) }
  }
  const activationLabel = locale === 'en' ? 'Enable member watermark downloads' : locale === 'zh-Hans' ? '启用会员浮水印下载' : '啟用會員浮水印下載'
  async function activateMembership() {
    if (!state || !canChange || !access.stable || busy) return
    if (activationKey.current?.version !== state.version) activationKey.current = {version: state.version, key: crypto.randomUUID()}
    controller.current = new AbortController()
    setBusy(true); setFailed(false)
    try {
      const value = await cmsApi.activateBulletinMembership(state.version, activationKey.current.key, controller.current.signal)
      if (controller.current.signal.aborted) return
      access.accept(value); setActivate(false); activationKey.current = null
    } catch (error) {
      if (controller.current.signal.aborted) return
      setFailed(true)
      if (error instanceof CmsApiError && error.status === 409) { activationKey.current = null; access.refresh() }
      throw error
    } finally { setBusy(false) }
  }
  return <div className="page-stack">
    {state && !state.membershipEnabled && canChange ? <Button isDisabled={!access.stable || busy} onPress={() => setActivate(true)}>{activationLabel}</Button> : null}
    <AlertDialog isOpen={activate} onOpenChange={setActivate} title={activationLabel} description={locale === 'en' ? 'Enable identified member downloads and close public PDF access. Public grants will reconcile; verify the approved privacy notice and renderer acceptance before confirming.' : locale === 'zh-Hans' ? '启用带识别码的会员下载，并关闭公开 PDF 权限。系统会逐步撤回公开授权；请先确认隐私告知与浮水印验收已完成。' : '啟用帶識別碼的會員下載，並關閉公開 PDF 權限。系統會逐步撤回公開授權；請先確認隱私告知與浮水印驗收已完成。'} confirmLabel={copy.confirm} cancelLabel={copy.cancel} onConfirm={activateMembership} />
    <Switch label={copy.label} isSelected={state?.effectiveEnabled ?? false} isDisabled={!canChange || !access.stable || busy} onChange={setTarget} />
    {access.error || failed ? <p role="alert">{copy.error} <Button onPress={access.refresh}>{copy.retry}</Button></p> : null}
    {state?.status === 'enabling' || state?.status === 'disabling' ? <p role="status">{state.requestedEnabled ? copy.enabling : copy.disabling}: {copy.progress} ({state.completed}/{state.total})</p> : null}
    {state?.status === 'failed' ? <p role="alert">{state.requestedEnabled ? copy.enabling : copy.disabling}: {copy.failed} {canChange ? <Button isDisabled={busy || access.error} onPress={() => void mutate(state.requestedEnabled, true).catch(() => {})}>{copy.retry}</Button> : null}</p> : null}
    <AlertDialog isOpen={target !== null} onOpenChange={open => { if (!open) setTarget(null) }} title={target ? copy.on : copy.off} description={<>{target ? copy.open : copy.close}{failed ? <span role="alert"> {copy.error}</span> : null}</>} confirmLabel={copy.confirm} cancelLabel={copy.cancel} confirmVariant={target ? 'primary' : 'danger'} onConfirm={() => target !== null ? mutate(target) : undefined} />
  </div>
}

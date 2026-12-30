import {AlertDialog, Button, Modal} from '@hallelujahhomechurch/ui'
import {Download, ExternalLink, X} from 'lucide-react'
import {useEffect, useEffectEvent, useRef, useState} from 'react'
import {useStaffCopy} from '../../preferences/staff-copy'
import {StatusBadge} from '../../components/StatusBadge'
import {AnnualWorkbookActionError} from './annual-workbook-api'
import './annual-workbook.css'

export type AnnualWorkbookStatus = {
  state: 'unlinked' | 'creating' | 'connected' | 'syncing' | 'stopped' | 'authorization-required' | 'missing' | 'error'
  canManage: boolean
  sheetUrl?: string
  lastCheckedAt?: string
  lastSyncedAt?: string
  count?: number
  error?: string
  stopPending?: boolean
}

// The event-scoped adapter controls credentials, response validation, and download/redirect.
type WorkbookAction = (signal: AbortSignal) => Promise<void>
export type AnnualWorkbookPort = {
  membersOnly?: boolean
  download?: WorkbookAction
  getStatus?: (signal: AbortSignal) => Promise<AnnualWorkbookStatus>
  beginCreate?: WorkbookAction
  syncNow?: WorkbookAction
  stop?: WorkbookAction
  reauthorize?: WorkbookAction
  rebuild?: WorkbookAction
  authorizationPending?: () => boolean
  cancelAuthorization?: () => void
}

type Action = Exclude<keyof AnnualWorkbookPort,'membersOnly'|'download'|'authorizationPending'|'cancelAuthorization'>
type Confirmation = 'rebuild' | 'stop'
const actionLabels: Record<Confirmation, string> = {
  rebuild: '建立替代試算表',
  stop: '停止同步',
}
const descriptions: Record<Confirmation, string> = {
  rebuild: '確認建立替代試算表後，年會工作名冊會同步至新的 Google Drive 檔案。',
  stop: '停止後，Google 試算表不再接收更新。原有資料及分享設定仍由 Google 管理。',
}
const statuses: Record<AnnualWorkbookStatus['state'], [string, 'neutral' | 'success' | 'warning' | 'danger' | 'info']> = {
  unlinked: ['尚未連結', 'neutral'],
  creating: ['正在建立試算表', 'info'],
  connected: ['已連結', 'success'],
  syncing: ['正在同步', 'info'],
  stopped: ['已停止同步', 'neutral'],
  'authorization-required': ['需要重新授權', 'warning'],
  missing: ['試算表已不存在', 'danger'],
  error: ['同步異常', 'danger'],
}

function sheetLink(value?: string) {
  if (!value) return
  try {
    const url = new URL(value)
    const id = /^\/spreadsheets\/d\/([A-Za-z0-9_-]+)(?:\/edit)?\/?$/.exec(url.pathname)?.[1]
    if (url.origin === 'https://docs.google.com' && !url.username && !url.password && id) {
      return `https://docs.google.com/spreadsheets/d/${id}/edit`
    }
  } catch { /* Invalid or unavailable destination. */ }
}

export function AnnualWorkbookDialog({workbook, close}: {
  workbook?: AnnualWorkbookPort
  close: () => void
}) {
  const tr = useStaffCopy()
  const [opener] = useState(()=>document.activeElement instanceof HTMLElement ? document.activeElement : undefined)
  const [status, setStatus] = useState<AnnualWorkbookStatus>()
  const [busy, setBusy] = useState<Action>()
  const [confirmed,setConfirmed] = useState(false)
  const [downloading,setDownloading] = useState(false)
  const [downloadFailed,setDownloadFailed] = useState(false)
  const [notice, setNotice] = useState('')
  const [confirmation, confirm] = useState<Confirmation>()
  const active = useRef<AbortController | undefined>(undefined)
  const activeDownload = useRef<AbortController | undefined>(undefined)
  const getStatus = workbook?.getStatus
  const authorizationPending = Boolean(workbook?.authorizationPending?.())
  const statusLabel = status && (confirmed ? statuses[status.state] : ['狀態待確認','warning'] as const)
  const link = confirmed && status?.state !== 'missing' ? sheetLink(status?.sheetUrl) : undefined
  const blocked = downloading || busy !== undefined && busy !== 'getStatus'
  function dismiss() {
    if (blocked) return
    close()
    requestAnimationFrame(()=>{if(opener?.isConnected&&document.activeElement===document.body)opener.focus()})
  }

  async function download() {
    if (!workbook?.download || activeDownload.current) return
    const request = new AbortController()
    activeDownload.current = request
    setDownloading(true)
    setDownloadFailed(false)
    try { await workbook.download(request.signal) }
    catch { if (!request.signal.aborted) setDownloadFailed(true) }
    finally {
      if (activeDownload.current===request) { activeDownload.current=undefined;setDownloading(false) }
    }
  }

  async function run(action: Action) {
    if (!workbook?.[action] || active.current) return
    if (action !== 'getStatus' && (!confirmed || !status?.canManage)) return
    const request = new AbortController()
    active.current = request
    const signal = request.signal
    setBusy(action)
    setNotice('')
    try {
      let failed = ''
      if (action !== 'getStatus') {
        try { await workbook[action]!(signal) } catch(error) {
          failed = error instanceof AnnualWorkbookActionError ? {
            'popup-blocked':'瀏覽器封鎖 Google 授權視窗，請允許彈出視窗後重試。',
            'popup-closed':'Google 授權視窗已關閉，請重新授權。',
            cancelled:'已取消 Google 授權。',
            timeout:'Google 授權已逾時，請重新授權。',
            unavailable:'目前無法使用 Google 試算表同步。',
          }[error.reason] : '無法確認操作結果，請核對同步狀態後再操作。'
        }
      }
      if (signal.aborted) return
      // Re-read the binding even after an uncertain write; do not guess whether it took effect.
      if (getStatus) {
        try { const next = await getStatus(signal); if (!signal.aborted) {setStatus(next);setConfirmed(true)} }
        catch(error) {
          if (!signal.aborted) {
            setConfirmed(false)
            setNotice(error instanceof AnnualWorkbookActionError&&error.reason==='unavailable'?'目前無法使用 Google 試算表同步。':'無法取得同步狀態，請重新查詢。')
          }
          return
        }
      }
      if (!signal.aborted && failed) setNotice(failed)
    } finally {
      if (active.current === request) { active.current = undefined; setBusy(undefined) }
    }
  }

  const refresh = useEffectEvent(() => { void run('getStatus') })
  useEffect(() => {
    setStatus(undefined);setBusy(undefined);setConfirmed(false);setNotice('');confirm(undefined)
    setDownloading(false);setDownloadFailed(false)
    if (getStatus) refresh()
    return () => {
      active.current?.abort();active.current=undefined
      activeDownload.current?.abort();activeDownload.current=undefined
    }
  },[getStatus])
  useEffect(() => {
    if (busy || confirmation || (!authorizationPending && status?.state !== 'creating' && status?.state !== 'syncing')) return
    const timer = setTimeout(refresh, 3000)
    return () => clearTimeout(timer)
  },[busy,confirmation,status,authorizationPending])

  const date = (value?: string) => value && Number.isFinite(Date.parse(value))
    ? new Intl.DateTimeFormat(tr.locale,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Taipei'}).format(new Date(value)) : '—'
  const manageable = Boolean(getStatus && status?.canManage && confirmed && !authorizationPending)
  const state = status?.state
  const retryable = state === 'connected' || state === 'error'
  const canStop = !status?.stopPending&&(state === 'connected' || state === 'creating' || state === 'syncing' || state === 'authorization-required' || state === 'error')
  const action = (key: Confirmation) => manageable && workbook?.[key] &&
    <Button variant={key === 'stop' ? 'secondary' : 'primary'} isDisabled={!!busy} onPress={()=>confirm(key)}>{tr(actionLabels[key])}</Button>

  return <Modal isOpen onOpenChange={open=>{if(!open)dismiss()}}>
    <Modal.Backdrop className="modal-backdrop">
      <Modal.Container className="annual-workbook-modal sentry-block" data-sentry-block="">
        <Modal.Dialog>
          <Modal.Header>
            <Modal.Heading>{tr('匯出名單')}</Modal.Heading>
            <Button variant="ghost" aria-label={tr('關閉')} isDisabled={blocked} onPress={dismiss}><X size={18} aria-hidden/></Button>
          </Modal.Header>
          <Modal.Body className="annual-workbook-body">
            <section aria-busy={downloading}>
              <p>{tr(workbook?.membersOnly?'匯出會員及家屬的有效名冊，含取消待審，不受目前篩選影響。':'匯出完整有效名冊，含取消待審，不受目前篩選影響。')}</p>
              <Button isDisabled={!workbook?.download||downloading} onPress={()=>void download()}><Download size={16} aria-hidden/>{tr(downloading?'下載中…':'下載 Excel')}</Button>
              {downloadFailed && <p role="alert">{tr('無法下載工作名冊，請重試。')}</p>}
            </section>
            {!workbook?.membersOnly&&<section aria-busy={!!busy}>
              <div className="annual-workbook-title">
                <h3>Google Sheets</h3>
                {getStatus && statusLabel && <StatusBadge tone={statusLabel[1]}>{tr(statusLabel[0])}</StatusBadge>}
              </div>
              {getStatus ? <>
                {busy === 'getStatus' && <p role="status">{tr('讀取同步狀態中…')}</p>}
                {(authorizationPending || busy && busy !== 'getStatus') && <p role="status">{tr('正在處理同步設定…')}</p>}
                {status && state !== 'unlinked' && <>
                  <dl>
                    <div><dt>{tr('最後同步成功時間')}</dt><dd>{date(status.lastSyncedAt)}</dd></div>
                    <div><dt>{tr('已同步人數')}</dt><dd>{status.lastSyncedAt&&status.count!==undefined&&Number.isSafeInteger(status.count)&&status.count>=0 ? status.count : '—'}</dd></div>
                  </dl>
                </>}
                {status?.error && <p role="alert">{tr(status.error)}</p>}
                {notice && <p role="alert">{tr(notice)}</p>}
                <div className="annual-workbook-actions">
                  {link && <a href={link} target="_blank" rel="noopener noreferrer" className="hhc-button hhc-button--secondary">{tr('開啟試算表')}<ExternalLink size={15} aria-hidden/></a>}
                  {manageable && state === 'unlinked' && workbook?.beginCreate && <Button isDisabled={!!busy} onPress={()=>void run('beginCreate')}>{tr('建立 Google 試算表')}</Button>}
                  {authorizationPending && workbook?.cancelAuthorization && <Button variant="secondary" onPress={()=>{workbook.cancelAuthorization!();void run('getStatus')}}>{tr('取消 Google 授權')}</Button>}
                  {state === 'missing' && action('rebuild')}
                  {manageable && retryable && workbook?.syncNow && <Button isDisabled={!!busy} onPress={()=>void run('syncNow')}>{tr('立即同步')}</Button>}
                  {manageable && (state === 'authorization-required' || state === 'stopped') && workbook?.reauthorize && <Button isDisabled={!!busy} onPress={()=>void run('reauthorize')}>{tr('重新授權')}</Button>}
                  {canStop && action('stop')}
                  {(!confirmed || notice || state==='error') && <Button variant="ghost" isDisabled={!!busy} onPress={()=>void run('getStatus')}>{tr('重新查詢同步狀態')}</Button>}
                </div>
              </> : <p>{tr('目前無法使用 Google 試算表同步。')}</p>}
            </section>}
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
    {confirmation && <AlertDialog isOpen title={tr(actionLabels[confirmation])} description={tr(descriptions[confirmation])}
      confirmVariant={confirmation==='stop'?'danger':'primary'} confirmLabel={tr('確認')} cancelLabel={tr('取消')}
      onOpenChange={open=>{if(!open)confirm(undefined)}} onConfirm={()=>{const key=confirmation;confirm(undefined);void run(key)}}/>}
  </Modal>
}

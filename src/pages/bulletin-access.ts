import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { startBoundedPolling } from '../lib/bounded-polling'
import type { BulletinAccess } from '../lib/cms-api'

export function useBulletinAccess() {
  const { cmsApi } = useAuth()
  const [state, setState] = useState<BulletinAccess | null>(null)
  const [error, setError] = useState(false)
  const [revision, reload] = useState(0)
  const generation = useRef(0)
  const accept = useCallback((value: BulletinAccess) => {
    generation.current++
    setState(value)
    setError(false)
    reload(value => value + 1)
  }, [])
  const refresh = useCallback(() => reload(value => value + 1), [])
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible) }
  }, [refresh])
  useEffect(() => {
    const current = ++generation.current
    return startBoundedPolling({
      poll: async signal => {
        const value = await cmsApi.getAdminBulletinAccess(signal)
        if (signal.aborted || current !== generation.current) return false
        setState(value)
        setError(false)
        return value.status === 'enabling' || value.status === 'disabling'
      },
      onError: () => { if (current === generation.current) setError(true) },
      onTimeout: () => { if (current === generation.current) setError(true) },
    })
  }, [cmsApi, revision])
  return { state, error, accept, refresh, stable: !error && (state?.status === 'enabled' || state?.status === 'disabled') }
}

export const accessCopy = {
  'zh-Hant': { label: '開放週報下載', enabling: '開啟週報下載', disabling: '關閉週報下載', paused: '週報下載目前暫停開放，無法發布週報。', on: '開啟週報下載？', off: '關閉週報下載？', open: '恢復目前公開版本的 PDF 下載權限；完成後重新開放文字事工及 LINE 週報查詢，不重送通知。', close: '立即關閉文字事工及 LINE 週報查詢，並逐步撤回 PDF 下載權限。已下載或快取的檔案無法收回；週報發布紀錄保留。', confirm: '確認', cancel: '取消', retry: '重試', error: '無法讀取或更新週報開放狀態，請重試。', failed: '下載權限處理失敗，請重試原操作。', progress: '下載權限處理中', skipped: '關閉週報下載時已略過通知；重新開啟不會補送。' },
  'zh-Hans': { label: '开放周报下载', enabling: '开启周报下载', disabling: '关闭周报下载', paused: '周报下载目前暂停开放，无法发布周报。', on: '开启周报下载？', off: '关闭周报下载？', open: '恢复目前公开版本的 PDF 下载权限；完成后重新开放文字事工及 LINE 周报查询，不重发通知。', close: '立即关闭文字事工及 LINE 周报查询，并逐步撤回 PDF 下载权限。已下载或缓存的文件无法收回；周报发布记录保留。', confirm: '确认', cancel: '取消', retry: '重试', error: '无法读取或更新周报开放状态，请重试。', failed: '下载权限处理失败，请重试原操作。', progress: '下载权限处理中', skipped: '关闭周报下载时已略过通知；重新开启不会补发。' },
  en: { label: 'Allow bulletin downloads', enabling: 'Enable bulletin downloads', disabling: 'Disable bulletin downloads', paused: 'Bulletin downloads are paused. Publishing is unavailable.', on: 'Enable bulletin downloads?', off: 'Disable bulletin downloads?', open: 'Restore PDF access for currently public versions. Literature Ministry and LINE bulletin queries reopen after completion. Notifications are not resent.', close: 'Immediately close Literature Ministry and LINE bulletin queries, then withdraw PDF access. Downloaded or cached files cannot be recalled. Publication records are preserved.', confirm: 'Confirm', cancel: 'Cancel', retry: 'Retry', error: 'Unable to read or update bulletin access. Please retry.', failed: 'PDF access processing failed. Retry the same operation.', progress: 'Processing PDF access', skipped: 'Notification skipped when bulletin downloads were disabled. Reopening will not resend it.' },
}

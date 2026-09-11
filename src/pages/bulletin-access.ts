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
  'zh-Hant': { label: '公開週報下載', enabling: '切換為公開模式', disabling: '切換為會員模式', paused: '目前為會員模式，只有認證會員可查看、下載並接收通知。', on: '切換為公開模式？', off: '切換為會員模式？', open: '恢復所有訪客的文字事工、LINE 查詢及 PDF 下載；不重送既有通知。', close: '未登入或未認證者會立即看不到週報；系統逐步撤回公開 PDF 權限，認證會員仍可查看、下載並接收新週報通知。', confirm: '確認', cancel: '取消', retry: '重試', error: '無法讀取或更新週報開放狀態，請重試。', failed: '下載權限處理失敗，請重試原操作。', progress: '下載權限處理中', skipped: '通知會固定使用 Email 與 Web Push，會員模式只寄給當下仍有資格的會員。' },
  'zh-Hans': { label: '公开周报下载', enabling: '切换为公开模式', disabling: '切换为会员模式', paused: '目前为会员模式，只有认证会员可查看、下载并接收通知。', on: '切换为公开模式？', off: '切换为会员模式？', open: '恢复所有访客的文字事工、LINE 查询及 PDF 下载；不重发既有通知。', close: '未登录或未认证者会立即看不到周报；系统逐步撤回公开 PDF 权限，认证会员仍可查看、下载并接收新周报通知。', confirm: '确认', cancel: '取消', retry: '重试', error: '无法读取或更新周报开放状态，请重试。', failed: '下载权限处理失败，请重试原操作。', progress: '下载权限处理中', skipped: '通知固定使用 Email 与 Web Push，会员模式只发送给当下仍有资格的会员。' },
  en: { label: 'Public bulletin downloads', enabling: 'Switch to public mode', disabling: 'Switch to member mode', paused: 'Member mode is active. Only verified members can view, download, and receive notifications.', on: 'Switch to public mode?', off: 'Switch to member mode?', open: 'Restore Literature Ministry, LINE queries, and PDF downloads for all visitors. Existing notifications are not resent.', close: 'Signed-out and unverified users immediately lose bulletin visibility while public PDF grants are withdrawn. Verified members keep access and receive new bulletin notifications.', confirm: 'Confirm', cancel: 'Cancel', retry: 'Retry', error: 'Unable to read or update bulletin access. Please retry.', failed: 'PDF access processing failed. Retry the same operation.', progress: 'Processing PDF access', skipped: 'Notifications always use Email and Web Push; member mode targets only users who remain eligible at delivery time.' },
}

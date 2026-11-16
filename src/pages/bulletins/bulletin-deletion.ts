import type {BulletinIssue} from '@hallelujahhomechurch/hhc-web-client'
import {tw2s} from '../../lib/zh-hans'

type Deletion=BulletinIssue['deletion']
export function bulletinDeletionMessage(reason:NonNullable<Deletion>['reason'],locale:string):string {
 const en=reason==='published'?'This bulletin is still available to readers. Withdraw it to stop access; its publication history is retained.':reason==='cleanup_pending'?'Withdrawal is still finishing. Refresh to check its status.':reason==='retained_history'?'This bulletin has a published history and must be retained. It can remain withdrawn.':'Unable to delete this bulletin. Please refresh and retry.'
 const hant=reason==='published'?'這份週報仍開放閱讀；若不再提供，請下架，發布紀錄會保留。':reason==='cleanup_pending'?'正在完成下架，請稍後重新整理確認狀態。':reason==='retained_history'?'這份週報有已發布紀錄，需要保留；可維持下架。':'未能刪除週報，請重新整理後再試。'
 return locale==='en'?en:locale==='zh-Hans'?tw2s(hant):hant
}
export function bulletinDeleteError(error:unknown,locale:string):string {
 const code=typeof error==='object'&&error!==null&&'code' in error?error.code:''
 const reason=code==='bulletin_delete_published'?'published':code==='bulletin_delete_cleanup_pending'?'cleanup_pending':code==='bulletin_delete_retained_history'?'retained_history':undefined
 return bulletinDeletionMessage(reason,locale)
}

import {useLocale} from '../../preferences/locale-context'

const copy={
 en:{
  confirmOriginal:'Confirm previous operation result',
  originalHint:'This resends the original confirmed request with its original versions. If no receipt exists yet, it may complete that earlier confirmed operation. It does not apply that confirmation to a changed draft.',
  invalidRequest:'The saved operation metadata cannot be verified. Refresh status and contact support before starting another recovery.',
  originalReceipt:'Original operation receipt',refreshingCurrent:'Refreshing current draft status…',currentRefreshFailed:'Current draft status could not be refreshed. The original receipt remains confirmed; refresh status before starting a separate publication.',
 },
 'zh-Hant':{
  confirmOriginal:'確認上次操作結果',
  originalHint:'此操作會以原先版本重送當時已確認的請求。若尚未建立收據，可能完成上次已確認的操作；這項確認不會套用到已變更的草稿。',
  invalidRequest:'無法驗證已儲存的操作資料。開始另一次復原前，請更新狀態並聯絡維護人員。',
  originalReceipt:'原操作收據',refreshingCurrent:'正在更新目前草稿狀態…',currentRefreshFailed:'無法更新目前草稿狀態；原操作收據仍已確認。開始另一筆發布前，請先更新狀態。',
 },
 'zh-Hans':{
  confirmOriginal:'确认上次操作结果',
  originalHint:'此操作会以原先版本重发当时已确认的请求。若尚未建立收据，可能完成上次已确认的操作；这项确认不会套用到已变更的草稿。',
  invalidRequest:'无法验证已保存的操作资料。开始另一次恢复前，请更新状态并联系维护人员。',
  originalReceipt:'原操作收据',refreshingCurrent:'正在更新目前草稿状态…',currentRefreshFailed:'无法更新目前草稿状态；原操作收据仍已确认。开始另一笔发布前，请先更新状态。',
 },
}
export function useRecoveryQueryCopy(){const {locale}=useLocale();return copy[locale]??copy.en}

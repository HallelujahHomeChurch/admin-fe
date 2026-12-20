const zh = {
  today:'今日使用', urgent:'急件', changes:'改期待審', failed:'通知失敗', refresh:'更新', asOf:'最後更新',
  reviewIssues:'待審與車況異常', accessChanged:'預約內容或權限已變更，已隱藏舊資料並重新查詢。',
  search:'搜尋預約', back:'返回待辦', unavailable:'目前版本不支援待辦，請改用預約搜尋。',
  by:'最晚審核時間', soon:'即將交車', missing:'待確認歸還', affected:'受影響的預約', none:'目前沒有受影響的預約。',
  unreachable:'無法聯絡收件人', expired:'通知已過期', follow:'請另行聯絡', inspect:'查看車況', verify:'核對歸還',
  hold:'保留異常', held:'請確認車輛已停借。保留異常不會變更借用設定或取消既有預約。',
  confirm:'確認交接', verified:'已由同工確認', returned_verified:'已確認歸還', unused_verified:'已確認未使用',
  notify:'通知借用人', queued:'通知已排入佇列，尚未確認送達。',
  changed:'資料已變更，請核對最新內容。',  names:'無法查詢申請人，仍可搜尋資源和用途。',
}
export const attentionCopy = {
  'zh-Hant':zh,
  'zh-Hans':{
    today:'今日使用', urgent:'急件', changes:'改期待审', failed:'通知失败', refresh:'更新', asOf:'最后更新',
    reviewIssues:'待审与车况异常', accessChanged:'预约内容或权限已更改，已隐藏旧资料并重新查询。',
    search:'搜索预约', back:'返回待办', unavailable:'当前版本不支持待办，请改用预约搜索。',
    by:'最晚审核时间', soon:'即将交车', missing:'待确认归还', affected:'受影响的预约', none:'当前没有受影响的预约。',
    unreachable:'无法联系收件人', expired:'通知已过期', follow:'请另行联系', inspect:'查看车况', verify:'核对归还',
    hold:'保留异常', held:'请确认车辆已停借。保留异常不会更改借用设置或取消现有预约。',
    confirm:'确认交接', verified:'已由同工确认', returned_verified:'已确认归还', unused_verified:'已确认未使用',
    notify:'通知借用人', queued:'通知已排入队列，尚未确认送达。',
    changed:'资料已变更，请核对最新内容。',  names:'无法查询申请人，仍可搜索资源和用途。',
  },
  en:{
    today:'Today', urgent:'Urgent', changes:'Pending changes', failed:'Failed notifications', refresh:'Refresh', asOf:'Last updated',
    reviewIssues:'Reviews and vehicle issues', accessChanged:'Booking details or access changed. Outdated entries were hidden and the queue was rechecked.',
    search:'Search bookings', back:'Back to queue', unavailable:'Queue unavailable on this version. Open booking search instead.',
    by:'Review by', soon:'Handoff soon', missing:'Awaiting return confirmation', affected:'Affected bookings', none:'No bookings are currently affected.',
    unreachable:'No reachable recipient', expired:'Notification expired', follow:'Contact separately', inspect:'Check vehicle', verify:'Verify return',
    hold:'Keep issue open', held:'Check that new bookings are suspended. Keeping the issue open does not change booking settings or cancel existing bookings.',
    confirm:'Confirm handoff', verified:'Confirmed by staff', returned_verified:'Verified returned', unused_verified:'Verified unused',
    notify:'Notify', queued:'Queued. Delivery is unconfirmed.',
    changed:'The booking changed. Check the latest details.',  names:'Requester lookup failed. You can still search resources and purposes.',
  },
} satisfies Record<string,typeof zh>

export function queueTime(value: string, locale: string) {
  return new Date(value).toLocaleString(locale,{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
}

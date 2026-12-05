const zh = {unavailable:'目前無法取得接收狀態',occupied:'輸入使用中',prepared:'已準備接收',unassigned:'未指定接收直播',noScheduled:'尚無預排直播',more:'載入更多',rename:'重新命名',target:'接收直播',studio:'直播控制室',direct:'直接直播',scheduled:'預排直播',create:'建立',upload:'上傳錄影',createLive:'建立直播',settings:'設定',keys:'串流金鑰',manageKeys:'管理串流金鑰',close:'關閉',newKey:'新增金鑰',name:'名稱',key:'串流金鑰',selectKey:'選擇串流金鑰',save:'儲存',cancel:'取消',retry:'重新載入',loading:'載入中…',error:'無法完成操作，請重試。',conflict:'資料已變更或輸入正被使用，請重新載入。',empty:'尚無串流金鑰',copy:'複製',copied:'已複製',once:'將金鑰儲存至 OBS，即可持續沿用。',legacyKey:'此舊金鑰尚未安全留存。OBS 下次以原金鑰連線後，即可在這裡複製。',showKey:'顯示金鑰',hideKey:'隱藏金鑰',rotate:'重設金鑰',remove:'刪除',rotateConfirm:'重設後，使用這把金鑰的 OBS 都需要更新設定。',removeConfirm:'刪除這把金鑰？OBS 將無法再使用它傳送。',receiving:'接收中',idle:'未接收訊號',title:'標題',description:'說明',schedule:'預定時間',newSchedule:'預排直播',reuse:'沿用上一場設定',fresh:'使用新設定',autoCover:'自動擷取',customCover:'自訂上傳',cover:'縮圖',prepare:'準備直播',waiting:'等待訊號',retention:'保留天數',all:'所有直播',back:'返回影音管理'}
export const studioLabels={
 'zh-Hant':zh,
 'zh-Hans':{...zh,unavailable:'目前无法取得接收状态',occupied:'输入使用中',prepared:'已准备接收',unassigned:'未指定接收直播',noScheduled:'暂无预排直播',more:'加载更多',rename:'重命名',target:'接收直播',studio:'直播控制室',direct:'直接直播',scheduled:'预排直播',create:'创建',upload:'上传录像',createLive:'创建直播',settings:'设置',keys:'串流密钥',manageKeys:'管理串流密钥',close:'关闭',newKey:'新增密钥',save:'保存',cancel:'取消',loading:'加载中…',title:'标题',description:'说明',schedule:'预定时间',newSchedule:'预排直播',reuse:'沿用上一场设置',fresh:'使用新设置',autoCover:'自动截取',customCover:'自定义上传',cover:'缩略图'},
 en:{unavailable:'Receiving status unavailable',occupied:'Input in use',prepared:'Prepared to receive',unassigned:'No receiving stream assigned',noScheduled:'No scheduled streams',more:'Load more',rename:'Rename',target:'Receiving stream',studio:'Live control room',direct:'Stream now',scheduled:'Scheduled',create:'Create',upload:'Upload recording',createLive:'Go live',settings:'Settings',keys:'Stream keys',manageKeys:'Manage stream keys',close:'Close',newKey:'New stream key',name:'Name',key:'Stream key',selectKey:'Select stream key',save:'Save',cancel:'Cancel',retry:'Reload',loading:'Loading…',error:'Unable to complete this action. Try again.',conflict:'The data changed or the input is in use. Reload to continue.',empty:'No stream keys yet',copy:'Copy',copied:'Copied',once:'Save this key in OBS to reuse it.',legacyKey:'This older key has not been retained yet. Connect OBS with the existing key to make it available for copying.',showKey:'Show key',hideKey:'Hide key',rotate:'Reset key',remove:'Delete',rotateConfirm:'After resetting, update the key in every OBS using it.',removeConfirm:'Delete this key? OBS will no longer be able to send using it.',receiving:'Receiving',idle:'No signal',title:'Title',description:'Description',schedule:'Scheduled time',newSchedule:'Schedule stream',reuse:'Reuse previous settings',fresh:'Start with new settings',autoCover:'Capture automatically',customCover:'Upload image',cover:'Thumbnail',prepare:'Prepare stream',waiting:'Waiting for signal',retention:'Retention',all:'All streams',back:'Back to videos'},
}

export const studioRoomLabels = {
 en: {
  actions:'Broadcast actions', direct:'Direct stream', scheduled:'Scheduled stream', legacy:'Earlier broadcast',
  monitoring:'Stream monitoring', broadcastTitle:'Broadcast title', information:'Stream information', metrics:'Analytics', edit:'Edit',
  source:'OBS source', memberPlayback:'Member playback', memberWaiting:'Waiting page open',
  memberPrivate:'Private', memberLive:'Live', memberCheck:'Check stream health', memberEnded:'Broadcast ended',
  technicalDetails:'Technical details', replayDuration:'Replay duration', readOnly:'No current direct stream to view.',
 },
 'zh-Hant': {
  actions:'場次操作', direct:'直接直播', scheduled:'預排直播', legacy:'舊版直播',
  monitoring:'直播監控', broadcastTitle:'直播標題', information:'資訊', metrics:'數據分析', edit:'編輯',
  source:'OBS 來源', memberPlayback:'會員播放', memberWaiting:'等候頁已開放',
  memberPrivate:'未對會員開放', memberLive:'直播中', memberCheck:'請查看串流狀況', memberEnded:'直播已結束',
  technicalDetails:'技術詳細資料', replayDuration:'回放長度', readOnly:'目前沒有可查看的直接直播場次。',
 },
 'zh-Hans': {
  actions:'场次操作', direct:'直接直播', scheduled:'预排直播', legacy:'旧版直播',
  monitoring:'直播监控', broadcastTitle:'直播标题', information:'信息', metrics:'数据分析', edit:'编辑',
  source:'OBS 来源', memberPlayback:'会员播放', memberWaiting:'等候页已开放',
  memberPrivate:'未对会员开放', memberLive:'直播中', memberCheck:'请查看串流状况', memberEnded:'直播已结束',
  technicalDetails:'技术详细信息', replayDuration:'回放长度', readOnly:'目前没有可查看的直接直播场次。',
 },
}

export const broadcastSourceLabels = {
  en: {
    existingConnection: 'This broadcast already has an OBS connection. Keep its existing settings.', refreshFailed: 'OBS is prepared. Reload this broadcast to update its status.', openCurrent: 'Open current broadcast', prepareRetry: 'Could not confirm that OBS is prepared. Try again.', prepareAgain: 'Retry preparing broadcast', title: 'OBS stream key', settings: 'OBS connection', instruction: 'Save this key once in the HHC panel in OBS. Use it for every broadcast; update OBS only when you reset the key.',
    loading: 'Loading OBS connection…', saving: 'Saving stream key…', configured: 'OBS key configured', empty: 'Create a key and save it in the HHC panel in OBS.', create: 'Create stream key', reset: 'Reset stream key',
    resetConfirm: 'The previous key will stop working. Update the HHC panel in OBS with the new key before your next broadcast.', copy: 'Copy stream key', reveal: 'Show key', hide: 'Hide key', copied: 'Stream key copied', copyFailed: 'Could not copy. Select the key above and copy it manually.',
    once: 'Copy this key before closing. The full key is only available here once.', unavailable: 'If OBS already has the key, no action is needed. Reset it only if you need a new copy.', locked: 'Wait for the current broadcast connection to finish before resetting the key.',
    retry: 'Retry saving key', retryHint: 'Saving was not confirmed. Retry to save the same key.', conflict: 'The connection changed. Reload its status before trying again.', reload: 'Reload connection', loadError: 'Could not load the OBS connection. Try again.',
    prepare: 'Prepare broadcast', preparing: 'Preparing broadcast…', prepared: 'OBS will send to this broadcast.', idle: 'No broadcast is selected for OBS.', target: 'Currently receiving', busy: 'Another broadcast is using OBS. Finish its connection before preparing this one.',
    prepareHint: 'Choose this broadcast for OBS. Previewing the stream does not start a manual broadcast.', missingKey: 'Set up the OBS stream key before preparing a broadcast.', legacy: 'This broadcast uses an older event key. Continue with its existing OBS connection; new broadcasts use the reusable OBS key.',
  },
  'zh-Hant': {
    existingConnection: '這場直播已有 OBS 連線，請沿用原有連線設定。', refreshFailed: 'OBS 已準備完成，請重新載入場次狀態。', openCurrent: '開啟目前場次', prepareRetry: '尚未確認準備完成，請再試一次。', prepareAgain: '重試準備直播', title: 'OBS 串流金鑰', settings: 'OBS 連線設定', instruction: '在 OBS 的 HHC 面板儲存一次，之後每場直播沿用。只有重設金鑰後才需更新 OBS。',
    loading: '正在載入 OBS 連線…', saving: '正在儲存串流金鑰…', configured: '已設定 OBS 金鑰', empty: '建立金鑰，並儲存到 OBS 的 HHC 面板。', create: '建立串流金鑰', reset: '重設串流金鑰',
    resetConfirm: '舊金鑰將失效。請在下一場直播前，將新金鑰更新到 OBS 的 HHC 面板。', copy: '複製串流金鑰', reveal: '顯示金鑰', hide: '隱藏金鑰', copied: '已複製串流金鑰', copyFailed: '無法複製，請選取上方金鑰手動複製。',
    once: '關閉前請先複製；完整金鑰只會在這裡顯示一次。', unavailable: '如果 OBS 已儲存金鑰，不需任何操作。需要重新取得金鑰時才重設。', locked: '請等目前直播的連線結束，再重設金鑰。',
    retry: '重試儲存金鑰', retryHint: '尚未確認儲存成功，請重試儲存同一把金鑰。', conflict: '連線設定已變更，請重新載入狀態後再操作。', reload: '重新載入連線', loadError: '無法載入 OBS 連線，請重試。',
    prepare: '準備直播', preparing: '正在準備直播…', prepared: 'OBS 將傳送到這場直播。', idle: '尚未選定 OBS 接收場次。', target: '目前接收場次', busy: '其他場次正在使用 OBS，請先結束其連線，再準備這場直播。',
    prepareHint: '讓 OBS 傳送到這場直播。預覽訊號不會開始手動直播。', missingKey: '請先設定 OBS 串流金鑰，再準備直播。', legacy: '這場直播使用舊的場次金鑰，請沿用原有 OBS 連線；新場次會使用可重複使用的 OBS 金鑰。',
  },
  'zh-Hans': {
    existingConnection: '这场直播已有 OBS 连接，请沿用原有连接设置。', refreshFailed: 'OBS 已准备完成，请重新加载场次状态。', openCurrent: '打开当前场次', prepareRetry: '尚未确认准备完成，请再试一次。', prepareAgain: '重试准备直播', title: 'OBS 串流密钥', settings: 'OBS 连接设置', instruction: '在 OBS 的 HHC 面板保存一次，之后每场直播沿用。只有重置密钥后才需更新 OBS。',
    loading: '正在加载 OBS 连接…', saving: '正在保存串流密钥…', configured: '已设置 OBS 密钥', empty: '创建密钥，并保存到 OBS 的 HHC 面板。', create: '创建串流密钥', reset: '重置串流密钥',
    resetConfirm: '旧密钥将失效。请在下一场直播前，将新密钥更新到 OBS 的 HHC 面板。', copy: '复制串流密钥', reveal: '显示密钥', hide: '隐藏密钥', copied: '已复制串流密钥', copyFailed: '无法复制，请选择上方密钥手动复制。',
    once: '关闭前请先复制；完整密钥只会在这里显示一次。', unavailable: '如果 OBS 已保存密钥，无需任何操作。需要重新获取密钥时才重置。', locked: '请等目前直播的连接结束，再重置密钥。',
    retry: '重试保存密钥', retryHint: '尚未确认保存成功，请重试保存同一把密钥。', conflict: '连接设置已变更，请重新加载状态后再操作。', reload: '重新加载连接', loadError: '无法加载 OBS 连接，请重试。',
    prepare: '准备直播', preparing: '正在准备直播…', prepared: 'OBS 将传送到这场直播。', idle: '尚未选定 OBS 接收场次。', target: '目前接收场次', busy: '其他场次正在使用 OBS，请先结束其连接，再准备这场直播。',
    prepareHint: '让 OBS 传送到这场直播。预览信号不会开始手动直播。', missingKey: '请先设置 OBS 串流密钥，再准备直播。', legacy: '这场直播使用旧的场次密钥，请沿用原有 OBS 连接；新场次会使用可重复使用的 OBS 密钥。',
  },
}

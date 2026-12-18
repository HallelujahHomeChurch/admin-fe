export function pilotRetention(days: number) {
  if (!import.meta.env.DEV || import.meta.env.MODE !== 'registration-pilot') return 'off'
  return days === 180 ? 'ready' : 'blocked'
}

export const pilotRetentionWarning =
  '隔離試辦的保存上限必須為 180 天。目前無法建立草稿，請聯絡管理員確認設定後重新載入。'

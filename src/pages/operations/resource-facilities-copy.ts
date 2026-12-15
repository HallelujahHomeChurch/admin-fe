export const facilitiesCopy = {
  'zh-Hant': {
    title: '借用資訊', edit: '編輯借用資訊', save: '儲存借用資訊', missing: '未填寫',
    capacity: '容納人數', equipment: '可用設備', location: '公開位置', notes: '公開使用須知',
    projector: '投影機', microphone: '麥克風', display: '顯示器', whiteboard: '白板', audio: '音響',
    hint: '未填人數或設備時，指定該條件的搜尋不會列出此場地。',
    review: '位置和使用須知可供借用人查看。儲存前請逐項檢查，勿填寫鑰匙位置或門禁資料。',
    checked: '我已確認公開內容不含鑰匙位置或門禁資料。',
    invalid: '請輸入 1 到 2147483647 的整數，或留白。', limit: (max: number) => `最多 ${max} 字。`,
  },
  'zh-Hans': {
    title: '借用信息', edit: '编辑借用信息', save: '保存借用信息', missing: '未填写',
    capacity: '容纳人数', equipment: '可用设备', location: '公开位置', notes: '公开使用须知',
    projector: '投影仪', microphone: '麦克风', display: '显示器', whiteboard: '白板', audio: '音响',
    hint: '未填人数或设备时，指定该条件的搜索不会列出此场地。',
    review: '位置和使用须知可供借用人查看。保存前请逐项检查，勿填写钥匙位置或门禁信息。',
    checked: '我已确认公开内容不含钥匙位置或门禁信息。',
    invalid: '请输入 1 到 2147483647 的整数，或留空。', limit: (max: number) => `最多 ${max} 字。`,
  },
  en: {
    title: 'Booking information', edit: 'Edit booking information', save: 'Save booking information', missing: 'Not provided',
    capacity: 'Capacity', equipment: 'Available equipment', location: 'Public location', notes: 'Public usage notes',
    projector: 'Projector', microphone: 'Microphone', display: 'Display', whiteboard: 'Whiteboard', audio: 'Sound system',
    hint: 'If capacity or equipment is missing, the venue will not appear in searches using that filter.',
    review: 'Borrowers can see the location and usage notes. Check both before saving. Do not include key locations or access details.',
    checked: 'I checked that the public text contains no key locations or access details.',
    invalid: 'Enter a whole number from 1 to 2147483647 or leave blank.', limit: (max: number) => `Up to ${max} characters.`,
  },
}

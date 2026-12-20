const zh = { listView: '清單', weekView: '週曆', churchSummary: '所屬教會',
  additional: '一併使用的場地', search: '搜尋場地', primary: '主場地', viewConflict: '查看衝突', occupied: '此時段已被使用', schedule: '使用時段', settings: '借用設定',
  church: '所屬教會（選填）', noChurch: '未指定', membersOf: (name: string) => `${name}的有效會員`,
  changeChurch: '所屬教會已變更，請確認新的可申請對象。', timeUsed: '此時段已被使用，請調整場地或時間。',
  before: '調整前', after: '調整後', end: '結束時間', period: '套用時段', none: '此日沒有占用時段。', date: '日期',
  meeting: '聚會', reservation: '借用', maintenance: '禁借', attention: '還車異常', resolved: '已處理', resolve: '標記已處理',
  normal: '車況正常', returned: '實際還車時間', photo: '查看還車照片', confirmation: '僅套用這一次',
  confirm: '確認', impact: '封存影響', clear: '目前沒有未來聚會或預約。', release: '釋出剩餘時段', invalid: '請確認日期及起訖時間。', close: '關閉',
}
const en: typeof zh = { listView: 'List', weekView: 'Week', churchSummary: 'Church',
  additional: 'Additional venues', search: 'Search venues', primary: 'Primary venue', viewConflict:'View conflict', occupied: 'Occupied', schedule: 'Schedule', settings: 'Booking settings',
  church: 'Church (optional)', noChurch: 'None', membersOf: name => `Active members of ${name}`, changeChurch: 'The church has changed. Choose the new eligible audience.',
  timeUsed: 'This time slot is unavailable. Choose another venue or time.', before: 'Before', after: 'After', end: 'End time', period: 'Schedule applies to',
  none: 'No times are blocked on this date.', date: 'Date', meeting: 'Meeting', reservation: 'Booking', maintenance: 'Blocked',
  attention: 'Vehicle return issue', resolved: 'Resolved', resolve: 'Mark as resolved', normal: 'Vehicle in normal condition', returned: 'Returned at',
  photo: 'View return photo', confirmation: 'This occurrence only', confirm: 'Confirm', impact: 'Review archive impact', clear: 'No upcoming meetings or bookings.', release: 'Release remaining time', invalid: 'Check the date and the start and end times.', close: 'Close',
}
export const bookingDetailCopy = {
  'zh-Hant': zh,
  'zh-Hans': {...zh, listView: '清单', weekView: '周历', churchSummary: '所属教会', additional: '一并使用的场地', search: '搜索场地', primary: '主场地', viewConflict:'查看冲突', occupied: '此时段已被使用', schedule: '使用时段', settings: '借用设置', church: '所属教会（选填）', membersOf: (name: string) => `${name}的有效会员`, changeChurch: '所属教会已变更，请确认新的可申请对象。', timeUsed: '此时段已被使用，请调整场地或时间。', before: '调整前', after: '调整后', end: '结束时间', period: '应用时段', none: '此日没有占用时段。', reservation: '借用', maintenance: '禁借', attention: '还车异常', resolved: '已处理', resolve: '标记已处理', normal: '车况正常', returned: '实际还车时间', photo: '查看还车照片', confirmation: '仅应用这一次', confirm: '确认', impact:'封存影响', clear:'目前没有未来聚会或预约。', release: '释放剩余时段', invalid: '请确认日期及起止时间。', close: '关闭'},
  en,
  ja: { ...en, listView: 'リスト', weekView: '週間', churchSummary: '所属教会', additional: '併用する会場', search: '会場を検索', primary: '主会場', viewConflict:'競合を確認', occupied:'使用中', schedule: '利用予定', settings: '予約設定', church: '所属教会（任意）', noChurch: '指定なし', membersOf: (name: string) => `${name}の有効会員`, changeChurch: '所属教会を変更しました。申込対象を選んでください。', timeUsed: 'この時間帯は使用中です。会場か時間を変更してください。', before: '変更前', after: '変更後', end: '終了時刻', period: '適用日時', none: 'この日の利用予定はありません。', date: '日付', meeting: '集会', reservation: '予約', maintenance: '予約不可', attention: '返却時の異常', resolved: '対応済み', resolve: '対応済みにする', normal: '車両は正常', returned: '返却日時', photo: '返却写真を見る', confirmation: '今回のみに適用', confirm:'確認', impact:'アーカイブの影響', clear:'今後の集会・予約はありません。', release: '残りの時間帯を開放', invalid: '日付と開始・終了時刻を確認してください。', close: '閉じる'},
  ko: { ...en, listView: '목록', weekView: '주간', churchSummary: '소속 교회', additional: '함께 사용할 장소', search: '장소 검색', primary: '주 장소', viewConflict:'충돌 보기', occupied:'이미 사용 중인 시간', schedule: '사용 일정', settings: '예약 설정', church: '소속 교회 (선택)', noChurch: '지정 안 함', membersOf: (name: string) => `${name}의 유효 회원`, changeChurch: '교회가 변경되었습니다. 새로운 신청 대상을 선택하세요.', timeUsed: '이 시간은 사용 중입니다. 장소나 시간을 변경하세요.', before: '변경 전', after: '변경 후', end: '종료 시간', period: '적용 일정', none: '이 날짜에는 사용 일정이 없습니다.', date: '날짜', meeting: '모임', reservation: '예약', maintenance: '예약 불가', attention: '반납 이상', resolved: '처리 완료', resolve: '처리 완료로 표시', normal: '차량 정상', returned: '실제 반납 시간', photo: '반납 사진 보기', confirmation: '이번 일정에만 적용', confirm:'확인', impact:'보관 영향 검토', clear:'예정된 모임과 예약이 없습니다.', release: '남은 시간 개방', invalid: '날짜와 시작 및 종료 시간을 확인하세요.', close: '닫기'},
}

export const photoReadCopy = {
  'zh-Hant': {pending:'照片掃描中，請稍後再開啟。', failed:'無法載入還車照片，請再試一次。'},
  'zh-Hans': {pending:'照片扫描中，请稍后再打开。', failed:'无法加载还车照片，请重试。'},
  en: {pending:'The photo is being scanned. Try again shortly.', failed:'Could not load the return photo. Try again.'},
  ja: {pending:'写真をスキャン中です。しばらくしてから開いてください。', failed:'返却写真を読み込めません。もう一度お試しください。'},
  ko: {pending:'사진 검사 중입니다. 잠시 후 다시 여세요.', failed:'반납 사진을 불러오지 못했습니다. 다시 시도하세요.'},
}

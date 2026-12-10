export const resourceScheduleLabels = {
  'zh-Hant': { change: '改期待審', review: '審核', count: (n: number) => `${n} 筆時段`, today: '今天', previousWeek: '上一週', nextWeek: '下一週', previousDay: '前一天', nextDay: '後一天', empty: '無使用時段', failed: '無法載入使用時段。' },
  'zh-Hans': { change: '改期待审', review: '审核', count: (n: number) => `${n} 个时段`, today: '今天', previousWeek: '上一周', nextWeek: '下一周', previousDay: '前一天', nextDay: '后一天', empty: '无使用时段', failed: '无法加载使用时段。' },
  en: { change: 'Time change requested', review: 'Review', count: (n: number) => n === 1 ? '1 entry' : `${n} entries`, today: 'Today', previousWeek: 'Previous week', nextWeek: 'Next week', previousDay: 'Previous day', nextDay: 'Next day', empty: 'No scheduled use', failed: 'Could not load this schedule.' },
  ja: { change: '変更申請中', review: '審査', count: (n: number) => `${n} 件`, today: '今日', previousWeek: '前の週', nextWeek: '次の週', previousDay: '前の日', nextDay: '次の日', empty: '利用予定なし', failed: '利用予定を読み込めませんでした。' },
  ko: { change: '변경 검토 대기', review: '검토', count: (n: number) => `${n}건`, today: '오늘', previousWeek: '이전 주', nextWeek: '다음 주', previousDay: '이전 날', nextDay: '다음 날', empty: '사용 일정 없음', failed: '사용 일정을 불러올 수 없습니다.' },
}

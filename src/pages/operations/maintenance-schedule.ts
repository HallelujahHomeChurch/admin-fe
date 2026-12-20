import { wallTimeToISOString } from '../../lib/schedule-time'
import type { ResourceMaintenanceBlock, ResourceMaintenanceInput } from '../../lib/operations-api'
import type { AdminUiLocale } from '../../preferences/preferences'

export const emptyMaintenance = { reason: '', startDate: '', startTime: '', endDate: '', endTime: '', weekly: false }

const timeZone = 'Asia/Taipei'
export const maintenanceLabels = {
  'zh-Hant': {
    frequency: '重複方式', once: '單次', weekly: '每週', zone: '台北時間（Asia/Taipei）',
    hint: '填寫第一次的起訖時間，之後每週同時段不開放借用，直到取消。',
    firstStart: '第一次開始', firstEnd: '第一次結束', from: '首次日期',
    cancelSeries: '解除整個每週禁借規則', cancelled: '已取消',
  },
  'zh-Hans': {
    frequency: '重复方式', once: '单次', weekly: '每周', zone: '台北时间（Asia/Taipei）',
    hint: '填写第一次的起止时间，之后每周同时段不开放借用，直到取消。',
    firstStart: '第一次开始', firstEnd: '第一次结束', from: '首次日期',
    cancelSeries: '解除整个每周禁借规则', cancelled: '已取消',
  },
  en: {
    frequency: 'Frequency', once: 'One time', weekly: 'Weekly', zone: 'Taipei time (Asia/Taipei)',
    hint: 'Enter the first occurrence. Bookings are blocked at this time every week until cancelled.',
    firstStart: 'First occurrence starts', firstEnd: 'First occurrence ends', from: 'First occurrence',
    cancelSeries: 'Cancel weekly series', cancelled: 'Cancelled',
  },
  ja: {
    frequency: '繰り返し', once: '1回のみ', weekly: '毎週', zone: '台北時間（Asia/Taipei）',
    hint: '初回の開始・終了日時を入力してください。解除するまで毎週同じ時間帯は予約できません。',
    firstStart: '初回の開始', firstEnd: '初回の終了', from: '初回の日付',
    cancelSeries: '毎週の設定をすべて解除', cancelled: '解除済み',
  },
  ko: {
    frequency: '반복 주기', once: '한 번', weekly: '매주', zone: '타이베이 시간(Asia/Taipei)',
    hint: '첫 시작과 종료 시각을 입력하세요. 취소할 때까지 매주 같은 시간에 예약할 수 없습니다.',
    firstStart: '첫 시작 시각', firstEnd: '첫 종료 시각', from: '첫 날짜',
    cancelSeries: '매주 반복 일정 전체 취소', cancelled: '취소됨',
  },
}

function maintenanceInstant(local: string) {
  const [date, time] = local.split('T')
  return wallTimeToISOString(date, time, timeZone)
}

export function maintenanceInterval(start: string, end: string, weekly: boolean): Pick<ResourceMaintenanceInput, 'startsAt' | 'endsAt' | 'recurrence'> | null {
  try {
    const startsAt = maintenanceInstant(start)
    const endsAt = maintenanceInstant(end)
    const day = 24 * 60 * 60 * 1000
    const duration = Date.parse(endsAt) - Date.parse(startsAt)
    if (duration <= 0 || (weekly ? duration >= day : duration > 366 * day)) return null
    return weekly ? { startsAt, endsAt, recurrence: 'weekly' } : { startsAt, endsAt }
  } catch {
    // Civil times that fall in a time-zone transition can be invalid or ambiguous.
    return null
  }
}

export function formatMaintenance(block: Pick<ResourceMaintenanceBlock, 'startsAt' | 'endsAt' | 'recurrence'>, locale: AdminUiLocale) {
  const labels = maintenanceLabels[locale]
  const start = new Date(block.startsAt)
  const end = new Date(block.endsAt)
  if (block.recurrence === 'weekly') {
    const clock: Intl.DateTimeFormatOptions = { timeZone, weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
    const date = start.toLocaleDateString(locale, { timeZone, dateStyle: 'medium' })
    const endClock = start.toLocaleDateString(locale, { timeZone }) === end.toLocaleDateString(locale, { timeZone })
      ? { ...clock, weekday: undefined } : clock
    return `${labels.weekly} · ${start.toLocaleString(locale, clock)} – ${end.toLocaleString(locale, endClock)} · ${labels.from} ${date}`
  }
  const stamp: Intl.DateTimeFormatOptions = { timeZone, dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' }
  return `${labels.once} · ${start.toLocaleString(locale, stamp)} – ${end.toLocaleString(locale, stamp)}`
}

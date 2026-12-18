import { terms, suggestion } from './terms'
import type { Answer, AssistantContext, AssistantModule, Reply } from '../contract'
import { identify, isIntent, tasks as t, type Intent, type Task } from './intents'

const pages: Record<string, [string, ...Task[]]> = {
  dash: ['活動總覽', t.outstanding, t.review, t.direction, t.absent, t.checkIn],
  people: ['報名名冊', t.audience, t.outstanding, t.settled, t.absent, t.pending],
  pay: ['繳費管理', t.outstanding, t.settled, t.audience],
  review: ['申請審核', t.review],
  assign: ['分組管理', t.inbound, t.outbound],
  scan: ['現場報到', t.checkIn],
  notify: ['通知中心', t.audience, t.invite, t.pending],
  templates: ['範本與複製', t.annual],
  tickets: ['訂票交付', t.pending],
  absent: ['未報名清單', t.absent, t.invite],
}

const summary = {
  outstanding: ['報名費未繳清', '已確認報名，部分繳費只計剩餘金額。', '查看未繳清名單'],
  settled: ['報名費已繳清', '只計已確認報名且繳清的人。', '查看已繳清名單'],
  not_registered: ['尚未報名', '只計符合資格、尚未報名的會員。', '查看未報名名單'],
  passport_pending: ['護照待補件', '只統計需要補件的人，不顯示證件。', '查看待補件名單'],
  shuttle_out: ['去程接駁', '統計去程搭乘意願，尚未代表分車結果。', '查看去程分組'],
  shuttle_back: ['回程接駁', '統計回程搭乘意願，尚未代表分車結果。', '查看回程分組'],
}
const missing = { title: '無法核對資料', detail: '請回原頁重新查詢。', stop: true }
const noAudience = {
  title: '目前沒有符合條件的對象',
  detail: '這一位可能已繳清。請回名冊核對繳費狀態與篩選條件。',
  stop: true,
}
const validTotal = (n?: number): n is number => Number.isSafeInteger(n) && n !== undefined && n >= 0

function source(answer: Answer) {
  const stamp = answer.asOf
  if (!stamp || !/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(stamp) || !Number.isFinite(Date.parse(stamp))) {
    return '資料來自報名系統，未提供查詢時間'
  }
  return (
    '報名系統 · 台灣時間 ' +
    new Date(stamp).toLocaleString('zh-TW', {
      timeZone: 'Asia/Taipei',
      dateStyle: 'short',
      timeStyle: 'short',
    })
  )
}

export function registration(context: AssistantContext): AssistantModule<Intent> | undefined {
  if (!Object.hasOwn(pages, context.page)) return
  const [page, ...priority] = pages[context.page]
  const has = (key: string) => context.allowedKeys.includes(key)
  const directions = [t.outbound, t.inbound].filter((option) => has(option.intent.key))
  const canChoose = (prior?: Reply<Intent>) =>
    !!prior?.choices?.some((choice) => choice.intent === t.current.intent)
  function allowed(i: Intent, prior?: Reply<Intent>) {
    if (!isIntent(i)) return false
    if (i.action === 'deny') return true
    if (i.key === 'direction') return directions.length > 0
    if (!has(i.key)) return false
    if (i.key === 'audience' || i.scope === 'current') {
      return (
        context.hasFilter && has('audience') && has('outstanding') && (i.scope !== 'current' || canChoose(prior))
      )
    }
    return i.action !== 'notice_draft' || !context.hasFilter
  }
  const suggestions = [
    ...new Set([
      ...priority,
      t.outstanding,
      t.direction,
      t.invite,
      t.review,
      t.checkIn,
      t.annual,
      t.pending,
      t.absent,
      t.settled,
    ]),
  ].filter((option) => allowed(option.intent))
  if (!suggestions.length) return

  return {
    page: '活動報名 · ' + page,
    suggestions,
    allowed,
    terms,
    suggestion,
    identify: (input, prior) => identify(input, canChoose(prior)),
    local(i) {
      if (!i)
        return {
          title: '請選擇要做的工作',
          detail: '提醒前請先確認用途。繳費請先在名冊篩選一人，補件請到通知中心核對。',
          choices: suggestions,
        }
      if (i.key === 'audience' && !context.hasFilter && has('audience')) {
        return { title: '請先在名冊篩選一人', detail: '確認對象後再開啟助理，避免提醒到其他人。' }
      }
      if (i.key === 'sensitive')
        return { title: '助理不顯示個人資料', detail: '如需核對證件，請回原頁依權限驗證身分。' }
      if (i.key === 'mutation') return { title: '請在原頁核對並操作', detail: '助理只能提供查詢、說明與草稿。' }
      if (i.key === 'direction' && directions.length) return { title: '想查哪一段接駁？', choices: directions }
      if (i.action === 'notice_draft' && context.hasFilter && i.scope === 'event') {
        return { title: '請回名冊核對邀請對象', detail: '已套用篩選，無法直接改為全活動。' }
      }
    },
    answer(i, result) {
      const { count, balance, currency, currentCount, eventCount } = result
      const data = { source: source(result) }
      const open = (label: string) => ({ label, intent: i })
      if (result.status === 'empty') {
        return i.action === 'summary'
          ? { title: summary[i.key][0] + ' 0 人', ...data, stop: true }
          : i.key === 'audience' || i.scope === 'current'
            ? noAudience
            : { title: '沒有符合條件的資料', stop: true }
      }
      switch (i.action) {
        case 'summary': {
          if (!validTotal(count)) return missing
          const [label, detail, button] = summary[i.key]
          let title = label + ' ' + count.toLocaleString('zh-TW') + ' 人'
          if (i.key === 'outstanding' && count > 0) {
            if (!validTotal(balance) || balance === 0 || currency !== 'TWD') return missing
            title += '，尚欠 NT$ ' + balance.toLocaleString('zh-TW')
          }
          return {
            title,
            detail: '全活動 · ' + detail,
            ...data,
            open: count ? open(button) : undefined,
            stop: !count,
          }
        }
        case 'clarify':
          if (
            i.key !== 'audience' ||
            !validTotal(currentCount) ||
            !validTotal(eventCount) ||
            currentCount > eventCount
          )
            return missing
          if (!currentCount) return noAudience
          if (currentCount !== 1) return { title: '請先在名冊縮小到一人', stop: true }
          return {
            title: '目前 1 人未繳清，全活動 ' + eventCount + ' 人未繳清',
            detail: '只提醒這一位嗎？要更改對象，請回名冊重新選擇。',
            ...data,
            choices: [t.current],
          }
        case 'notice_draft': {
          if (!validTotal(count)) return missing
          const single = i.scope === 'current'
          if (single && count !== 1) return count ? { title: '收件人已變更，請重新查詢', stop: true } : noAudience
          if (!count) return { title: '沒有需要邀請的會員', stop: true }
          return {
            title: (single ? '目前名單 · 繳費提醒' : '全活動 · 未報名邀請') + '草稿（' + count + ' 人）',
            detail: single
              ? '「您好，提醒您完成剩餘報名費的繳款，謝謝！」只限這一位，排除已繳清者。'
              : '「您好，誠摯邀請您參加本次活動，歡迎前往活動頁報名！」只限符合資格且尚未報名的會員。',
            source: data.source + '。尚未發送，請在通知中心核對收件人、管道與時間。',
            open: open('編輯並核對'),
          }
        }
        case 'guide':
          return i.key === 'check_in'
            ? {
                title: '先掃描個人報到碼',
                detail: '沒有相機時可人工查找。若顯示已報到，請勿重複登記。',
                open: open('前往現場報到'),
              }
            : {
                title: '到待審申請逐件核對',
                detail: '一件可能包含多人。逾期或超額請先核對資格與可用名額，再填寫決定理由。',
                open: open('查看待審申請'),
              }
        case 'copy_proposal':
          return {
            title: '沿用年度活動設定',
            detail:
              '請在範本與複製選擇來源，核對表單與模組。排除名冊和收款紀錄，重新設定日期、費用、名額、網址與保存期限。尚未建立草稿。',
            open: open('選擇來源與設定'),
          }
        default:
          return missing
      }
    },
  }
}

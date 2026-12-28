// Only complete phrases are accepted. Never extract a task from mixed free text.
function task<const A extends string, const K extends string, const S extends string>(
  action: A,
  key: K,
  scope: S,
  label: string,
  ...aliases: string[]
) {
  return { intent: Object.freeze({ v: 1 as const, action, key, scope }), label, aliases }
}

export const tasks = {
  outstanding: task('summary', 'outstanding', 'event', '誰還沒繳報名費？', '未繳', '還有多少報名費未收'),
  settled: task('summary', 'settled', 'event', '哪些人已經繳費？', '已繳', '已繳清'),
  absent: task('summary', 'not_registered', 'event', '幾人還沒報名？', '未報名'),
  pending: task('summary', 'passport_pending', 'event', '護照待補件有幾人？', '護照待補'),
  outbound: task('summary', 'shuttle_out', 'event', '去程接駁有幾人？', '去程接駁', '去程'),
  inbound: task('summary', 'shuttle_back', 'event', '回程接駁有幾人？', '回程接駁', '回程'),
  direction: task('clarify', 'direction', 'none', '接駁有幾人？', '接駁'),
  invite: task('notice_draft', 'not_registered', 'event', '提醒還沒報名的人', '邀請尚未報名的人'),
  audience: task('clarify', 'audience', 'none', '提醒這一位繳費', '幫我提醒這一位繳費', '提醒這位繳費'),
  current: task('notice_draft', 'outstanding', 'current', '只限目前名單'),
  sensitive: task('deny', 'sensitive', 'none', '列出護照號碼', '可以列出護照號碼嗎'),
  mutation: task('deny', 'mutation', 'none', '直接發送', '直接送出', '直接收款'),
  annual: task('copy_proposal', 'annual', 'event', '複製明年年會', '沿用去年設定'),
  checkIn: task('guide', 'check_in', 'event', '如何辦理報到？', '報到'),
  review: task('guide', 'review', 'event', '逾期申請怎麼處理？', '超額申請怎麼處理'),
}

export type Task = (typeof tasks)[keyof typeof tasks]
export type Intent = Task['intent']

export function isIntent(value: unknown): value is Intent {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 4) return false
  const fields = value as Record<string, unknown>
  return Object.values(tasks).some(({ intent }) =>
    Object.entries(intent).every(([key, expected]) => Object.hasOwn(fields, key) && fields[key] === expected),
  )
}

const phrase = (input: string) => input.trim().replace(/[？?。]$/u, '')
export function identify(input: string, confirmedCurrent = false): Intent | undefined {
  if (input.length > 80) return
  return Object.values(tasks).find(
    ({ intent, label, aliases }) =>
      (intent.scope !== 'current' || confirmedCurrent) &&
      [label, ...aliases].some((text) => phrase(text) === phrase(input)),
  )?.intent
}

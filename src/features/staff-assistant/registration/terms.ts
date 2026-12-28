import { isIntent, tasks as t, type Task } from './intents'

// Every character must be accounted for. Never forward an unmatched suffix,
// number, identifier or a user-provided string, even as part of a known task.
const phrases = {
  '': [
    '請問',
    '目前',
    '可以',
    '能否',
    '麻煩',
    '幫我',
    '想知道',
    '我想',
    '查一下',
    '查',
    '有',
    '的',
    '人',
    '嗎',
    '呢',
    '了',
    '還有',
  ],
  count: ['幾人', '多少人', '幾位', '人數', '多少位'],
  who: ['誰', '哪些人'],
  balance: ['尚欠多少', '還欠多少'],
  fee: ['報名費', '費用'],
  pay: ['繳費', '繳款', '付款', '繳'],
  paid: ['繳清', '付清'],
  partial: ['只繳了一部分', '部分繳費', '只付一半', '只繳一半'],
  not: ['尚未', '還沒', '未', '沒有'],
  already: ['已經', '已'],
  register: ['報名'],
  passport: ['護照'],
  missing: ['待補件', '待補', '要補件', '需要補件'],
  out: ['去程', '去的時候'],
  back: ['回程', '回來', '返程'],
  shuttle: ['接駁車', '接駁', '搭車'],
  how: ['如何', '怎麼辦', '怎麼處理', '怎麼', '辦理'],
  checkin: ['報到', '簽到'],
  late: ['逾期', '過期'],
  review: ['審核', '審查', '申請'],
  capacity: ['額滿', '超額'],
}
const dictionary = Object.entries(phrases)
  .flatMap(([code, words]) => words.map((word) => ({ code, word })))
  .sort((a, b) => b.word.length - a.word.length)

function candidates(codes: readonly string[]): Task[] {
  const has = (code: string) => codes.includes(code)
  const groups: Task[][] = []
  if (has('shuttle')) groups.push([has('out') === has('back') ? t.direction : has('out') ? t.outbound : t.inbound])
  if (['fee', 'pay', 'paid', 'partial', 'balance'].some(has)) {
    if (has('partial') || has('balance') || has('not')) groups.push([t.outstanding])
    else if (has('paid') || has('already')) groups.push([t.settled])
    else groups.push([t.outstanding, t.settled])
  } else if (has('register') && has('not')) groups.push([t.absent])
  if (has('passport') && has('missing')) groups.push([t.pending])
  if (has('checkin')) groups.push([t.checkIn])
  if (has('late') || has('review') || has('capacity')) groups.push([t.review])
  return groups.length === 1 ? groups[0] : []
}

export function terms(input: string) {
  if (input.length > 80) return
  let rest = input.normalize('NFKC').replace(/[\s,、?。]/gu, '')
  const codes: string[] = []
  while (rest) {
    const entry = dictionary.find(({ word }) => rest.startsWith(word))
    if (!entry) return
    if (entry.code) codes.push(entry.code)
    if (codes.length > 16) return
    rest = rest.slice(entry.word.length)
  }
  if (candidates(codes).length) return codes
}

export function suggestion(codes: readonly string[], value: unknown) {
  if (!isIntent(value)) return
  return candidates(codes).find(
    ({ intent }) => intent.action === value.action && intent.key === value.key && intent.scope === value.scope,
  )
}

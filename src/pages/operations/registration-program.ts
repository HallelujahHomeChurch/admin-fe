import type { Client } from './registration-finance'

export type Program = Awaited<ReturnType<Client['manageRegistrationProgram']>>
export type Command = Parameters<Client['manageRegistrationProgram']>[1]
export type Draft = NonNullable<Program['draft']>
export type Page = NonNullable<Draft['form']>['Pages'][number]
export type Question = Page['Questions'][number]
export type Module = Draft['modules'][number]
export { labels as modules } from '../../features/registration/template-labels'
export const kinds = { short: '短答', long: '長答', single: '單選', multi: '複選', dropdown: '下拉選單', date: '日期', number: '數字', member: '會員資料' }
export const fields = { name: '姓名', phone: '電話', birthday: '生日', nationality: '國籍' }
export const choice = (kind: Question['Kind']) => ['single', 'multi', 'dropdown'].includes(kind)
export const question = (): Question => ({ ID: crypto.randomUUID(), Label: '', Kind: 'short' })
export const page = (): Page => ({ ID: crypto.randomUUID(), Title: '', Questions: [question()] })

export function formIssue(pages: Page[]) {
  return formProblem(pages)?.message
}

export function formProblem(pages: Page[]): { message: string; position?: string; target?: Page | Question } | undefined {
  const seen = new Map<string, Question>()
  for (const [pageIndex, p] of pages.entries()) {
    const position = `第 ${pageIndex + 1} 頁`
    if (!p.Title.trim() || !p.Questions.length) return {message: '請填寫每頁標題並加入題目。', position, target: p}
    for (const [questionIndex, q] of p.Questions.entries()) {
      const problem = (message: string) => ({message, target: q, position: `${position}第 ${questionIndex + 1} 題`})
      if (!q.Label.trim()) return problem('請填寫題目。')
      const options = (q.Options ?? []).map(o => o.Label.trim())
      if (choice(q.Kind) && (!options.length || options.includes('') || new Set(options).size !== options.length))
        return problem('選項不可空白或重複。')
      for (const c of q.When ?? []) {
        const parent = seen.get(c.Parent)
        if (!parent?.Options?.some(o => o.ID === c.Option) || (parent.Individual && !q.Individual))
          return problem('「' + q.Label + '」的顯示條件不完整，請核對前題、選項與逐人設定。')
      }
      seen.set(q.ID, q)
    }
  }
  if (seen.size > 500 || pages.length > 100) return { message: '表單最多 100 頁、500 題。' }
}

export const layouts = { heading: '標題', paragraph: '說明', schedule: '日程', location: '地點' }
export const groupTypes = { group: '活動小組', shuttle_out: '去程接駁', shuttle_back: '回程接駁', flight_out: '去程航班', flight_back: '回程航班' }
export const formats = { roster: '報名名冊', rooms: '分房', transport: '接駁', payments: '繳費', checkin: '報到' }
export const charts = { overview: '總覽', trend: '趨勢', fees: '費用', checkin: '報到', answers: '回答' }
export const typeLabel = (list: Record<string, string>, key: string) => list[key] ?? key
export const reference = (id?: string) => id && id !== '00000000-0000-0000-0000-000000000000' ? id : ''

export function settingsIssue(s: Draft['settings'], pages: Page[]) {
  const questions = pages.flatMap(p => p.Questions)
  const missing = (id?: string) => !!reference(id) && !questions.some(q => q.ID === id)
  if (s.Layout?.some(b => !b.Text.trim())) return '請填寫頁面內容。'
  if (s.Fees?.some(f => !f.Label.trim() || !/^[A-Z]{3}$/.test(f.Currency) ||
      (f.Amount != null && (!Number.isSafeInteger(f.Amount) || f.Amount < 0)))) return '請核對費項名稱、三碼幣別與非負整數金額。'
  if (s.Rooms?.some(r => !r.Label.trim() || !Number.isSafeInteger(r.Beds) || r.Beds < 1)) return '請填寫房型名稱與床數。'
  if (s.Groups?.some(g => !g.Label.trim())) return '請填寫分組名稱。'
  if (s.Notices?.some(n => !n.Body.trim())) return '請填寫通知內容。'
  if (s.Fees?.some(f => missing(f.Question) || (reference(f.Option) &&
      !questions.find(q => q.ID === f.Question)?.Options?.some(o => o.ID === f.Option))) ||
      s.Groups?.some(g => missing(g.Question)) || s.Exports?.some(e => e.Questions?.some(missing)) ||
      s.Charts?.some(c => missing(c.Question) || (c.Kind === 'answers' && !reference(c.Question))))
    return '請確認已包含設定引用的表單、題目及選項。'
  if (s.Notices?.some(n => reference(n.Group) && !s.Groups?.some(g => g.ID === n.Group))) return '通知引用了未選取的分組。'
  if (s.Charts?.some(c => reference(c.Fee) && !s.Fees?.some(f => f.ID === c.Fee))) return '統計引用了未選取的費項。'
}

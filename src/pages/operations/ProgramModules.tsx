import { Button } from '@hallelujahhomechurch/ui'
import type { ReactNode } from 'react'
import { AdminSectionCard } from '../../components/patterns'
import { charts, formats, groupTypes, layouts, reference, type Draft } from './registration-program'

const sections = { Layout: 'page', Fees: 'fees', Rooms: 'rooms', Groups: 'groups', Notices: 'notices', Exports: 'exports', Charts: 'dashboard' } as const
type Settings = Draft['settings']
type Key = keyof typeof sections
type Row<K extends Key> = NonNullable<Settings[K]>[number]

function dropdown(title: string, current: string | undefined, choices: Record<string, string>, update: (value: string) => void, optional = false) {
  const value = reference(current)
  return <label className="operations-field">{title}<select value={value} onChange={e => update(e.target.value)}>
    {optional && <option value="">不指定</option>}
    {value && !Object.hasOwn(choices, value) && <option value={value}>請重新選擇</option>}
    {Object.entries(choices).map(([id, text]) => <option value={id} key={id}>{text}</option>)}
  </select></label>
}

export function ProgramModules({ draft, edit }: { draft: Draft; edit: (value: Draft) => void }) {
  const s = draft.settings
  const questions = draft.form?.Pages.flatMap(p => p.Questions) ?? []
  const labels = (items?: { ID: string; Label: string }[]) => Object.fromEntries((items ?? []).map(i => [i.ID, i.Label]))
  function section<K extends Key>(key: K, title: string, initial: Omit<Row<K>, 'ID'>,
      render: (row: Row<K>, change: (patch: Partial<Row<K>>) => void) => ReactNode) {
    const module = sections[key]
    const rows = (s[key] ?? []) as Row<K>[]
    function save(items: Row<K>[]) {
      const enabled = draft.modules.includes(module)
      const modules = items.length ? enabled ? draft.modules : [...draft.modules, module] : draft.modules.filter(m => m !== module)
      edit({ ...draft, modules, settings: { ...s, [key]: items.length ? items : undefined } })
    }
    return <section>
      {rows.map((row, index) => <fieldset className="operations-form-grid" key={row.ID}>
        <legend>{title} {index + 1}</legend>
        {render(row, patch => save(rows.map(r => r === row ? { ...r, ...patch } : r)))}
        <Button variant="ghost" onPress={() => save(rows.filter(item => item !== row))}>移除{title} {index + 1}</Button>
      </fieldset>)}
      <Button variant="secondary" onPress={() => save([...rows, { ID: crypto.randomUUID(), ...initial } as Row<K>])}>新增{title}</Button>
    </section>
  }
  return <AdminSectionCard title="可複製的設定" description="這些設定僅供活動草稿使用，不會入帳、分房、寄送通知或匯出名冊。">
    <div className="page-stack">
      {section('Layout', '頁面區塊', { Kind: 'paragraph', Text: '' }, (r, update) => <>
        {dropdown('區塊類型', r.Kind, layouts, Kind => update({ Kind }))}
        <label className="operations-field">頁面內容<textarea value={r.Text} onChange={e => update({ Text: e.target.value })} /></label>
      </>)}
      {section('Fees', '費項', { Label: '', Amount: null, Currency: 'TWD' }, (r, update) => <>
        <label className="operations-field">費項名稱<input value={r.Label} onChange={e => update({ Label: e.target.value })} /></label>
        <label className="operations-field">幣別<input maxLength={3} value={r.Currency} onChange={e => update({ Currency: e.target.value.toUpperCase() })} /></label>
        <label className="operations-field">應收金額<input type="number" min="0" placeholder="留空表示待定" value={r.Amount ?? ''}
          onChange={e => update({ Amount: e.target.value === '' ? null : Number(e.target.value) })} /></label>
        {dropdown('關聯題目', r.Question, labels(questions), Question => update({ Question: Question || undefined, Option: undefined }), true)}
        {reference(r.Question) && dropdown('關聯選項', r.Option, labels(questions.find(q => q.ID === r.Question)?.Options),
          Option => update({ Option: Option || undefined }), true)}
      </>)}
      {section('Rooms', '房型', { Label: '', Beds: 1 }, (r, update) => <>
        <label className="operations-field">房型名稱<input value={r.Label} onChange={e => update({ Label: e.target.value })} /></label>
        <label className="operations-field">床數<input type="number" min="1" value={r.Beds || ''} onChange={e => update({ Beds: Number(e.target.value) })} /></label>
      </>)}
      {section('Groups', '分組', { Kind: 'group', Label: '' }, (r, update) => <>
        <label className="operations-field">分組名稱<input value={r.Label} onChange={e => update({ Label: e.target.value })} /></label>
        {dropdown('分組類型', r.Kind, groupTypes, Kind => update({ Kind }))}
        {dropdown('分組依據', r.Question, labels(questions), Question => update({ Question: Question || undefined }), true)}
      </>)}
      {section('Notices', '通知', { Body: '' }, (r, update) => <>
        <label className="operations-field">通知內容<textarea value={r.Body} onChange={e => update({ Body: e.target.value })} /></label>
        {dropdown('關聯分組', r.Group, labels(s.Groups), Group => update({ Group: Group || undefined }), true)}
      </>)}
      {section('Exports', '匯出格式', { Kind: 'roster' }, (r, update) => <>
        {dropdown('匯出類型', r.Kind, formats, Kind => update({ Kind }))}
        {questions.map(q => <label key={q.ID}><input type="checkbox" checked={r.Questions?.includes(q.ID) ?? false}
          onChange={e => update({ Questions: e.target.checked ? [...(r.Questions ?? []), q.ID] : r.Questions?.filter(id => id !== q.ID) })} />{q.Label}</label>)}
      </>)}
      {section('Charts', '統計圖表', { Kind: 'overview' }, (r, update) => <>
        {dropdown('統計類型', r.Kind, charts, Kind => update({ Kind }))}
        {dropdown('統計題目', r.Question, labels(questions), Question => update({ Question: Question || undefined }), true)}
        {dropdown('統計費項', r.Fee, labels(s.Fees), Fee => update({ Fee: Fee || undefined }), true)}
      </>)}
    </div>
  </AdminSectionCard>
}

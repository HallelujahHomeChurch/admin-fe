import { useState } from 'react'
import { AdminSectionCard } from '../../components/patterns'
import type { Form } from './StudioForms'

export function StudioPreview({ form }: { form: Form }) {
  const [answers, setAnswers] = useState<Record<string, string[]>>({})
  const visible = new Set<string>()
  return <>
    <p>模擬一位參加者。切換選項可檢查顯示條件，預覽內容不會送出。</p>
    {form.Pages.map(p => <AdminSectionCard key={p.ID} title={p.Title}>
      {p.Questions.map(q => {
        if (q.When?.some(c => !visible.has(c.Parent) || !answers[c.Parent]?.includes(c.Option))) return null
        visible.add(q.ID)
        const selected = answers[q.ID] ?? []
        const update = (values: string[]) => setAnswers({ ...answers, [q.ID]: values })
        const label = q.Label + (q.Required ? '（必填）' : '') + (q.Individual ? ' · 逐人' : ' · 每單')
        if (q.Kind === 'single' || q.Kind === 'multi') return <fieldset className="operations-editor-card" key={q.ID}>
          <legend>{label}</legend>
          {q.Options?.map(o => <label key={o.ID}><input type={q.Kind === 'single' ? 'radio' : 'checkbox'}
            name={q.ID} checked={selected.includes(o.ID)} onChange={e => update(q.Kind === 'single' ? [o.ID]
              : e.target.checked ? [...selected, o.ID] : selected.filter(id => id !== o.ID))}/> {o.Label}</label>)}
        </fieldset>
        return <label className="operations-field" key={q.ID}>{label}
          {q.Kind === 'dropdown' ? <select value={selected[0] ?? ''} onChange={e => update([e.target.value])}>
            <option value="">請選擇</option>
            {q.Options?.map(o => <option key={o.ID} value={o.ID}>{o.Label}</option>)}
          </select> : q.Kind === 'long' ? <textarea/> : <input type={q.Kind === 'short' ? 'text' : q.Kind}/>}
        </label>
      })}
    </AdminSectionCard>)}
  </>
}

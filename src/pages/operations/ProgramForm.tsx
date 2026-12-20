import { useStaffCopy } from '../../preferences/staff-copy'
import { useId } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { AdminSectionCard } from '../../components/patterns'
import { choice, fields, type formProblem, kinds, page, question, type Page, type Question } from './registration-program'

export function ProgramForm({ pages, edit, problem, supplemental }: { supplemental?: boolean; problem: ReturnType<typeof formProblem>; pages: Page[]; edit: (pages: Page[]) => void }) {
  const tr = useStaffCopy()

  const description = useId()
  const all = pages.flatMap(p => p.Questions)
  return <>
    {pages.map((p, index) => {
      const update = (patch: Partial<Page>) => edit(pages.map(row => row === p ? { ...row, ...patch } : row))
      return <AdminSectionCard id={supplemental ? "studio-page-" + p.ID : undefined} key={p.ID} title={tr("第") + ' ' + (index + 1) + ' ' + tr("頁")}>
        <label className="operations-field">{tr("頁面標題")}<input id={problem?.target === p ? 'program-form-problem' : undefined}
          aria-describedby={problem?.target === p ? description : undefined} value={p.Title} maxLength={160} onChange={e => update({ Title: e.target.value })} /></label>
        {problem?.target === p && <p className="error-notice" id={description}>{tr(problem.message)}</p>}
        {p.Questions.map((q, i) => {
          const change = (patch: Partial<Question>) => update({ Questions: p.Questions.map(item => item === q ? { ...item, ...patch } : item) })
          const parents = all.slice(0, all.indexOf(q)).filter(item => item.Options?.length && (!item.Individual || q.Individual))
          const options = q.Options ?? []
          const conditions = q.When ?? []
          const used = new Set(conditions.map(c => c.Parent))
          const next = parents.find(item => !used.has(item.ID))
          function move(offset: number) {
            const Questions = [...p.Questions]
            Questions.splice(i, 1)
            Questions.splice(i + offset, 0, q)
            update({ Questions })
          }
          return <fieldset key={q.ID} id={problem?.target === q ? 'program-form-problem' : undefined}
            aria-describedby={problem?.target === q ? description : undefined} tabIndex={-1} className="operations-form-grid">
            <legend>{tr("第 {0} 題", i + 1)}</legend>
            {problem?.target === q && <p className="error-notice col-span-full" id={description}>{tr(problem.message)}</p>}
            <label className="operations-field">{tr("題目")}<input maxLength={500} value={q.Label} onChange={e => change({ Label: e.target.value })} /></label>
            <label className="operations-field">{tr("題型")}<select value={q.Kind} onChange={e => {
              const Kind = e.target.value as Question['Kind']
              change({ Kind, Options: choice(Kind) ? options : [], Field: Kind === 'member' ? 'name' : '',
                Individual: Kind === 'member' || !!q.Individual })
            }}>{Object.entries(kinds).filter(([id]) => !supplemental || id !== 'member').map(([id, label]) => <option key={id} value={id}>{tr(label)}</option>)}</select></label>
            <label><input type="checkbox" checked={!!q.Required} onChange={e => change({ Required: e.target.checked })} />{tr("必填")}</label>
            <label><input type="checkbox" disabled={q.Kind === 'member'} checked={!!q.Individual}
              onChange={e => change({ Individual: e.target.checked })} />{tr("逐人填寫")}</label>
            {q.Kind === 'member' && <label className="operations-field">{tr("會員欄位")}<select value={q.Field} onChange={e => change({ Field: e.target.value })}>
              {Object.entries(fields).map(([id, label]) => <option key={id} value={id}>{tr(label)}</option>)}
            </select></label>}
            {choice(q.Kind) && <>
              {options.map((option, n) => <div key={option.ID}>
                <label className="operations-field">{tr("選項")} {n + 1}<input value={option.Label} maxLength={200}
                  onChange={e => change({ Options: options.map(o => o === option ? { ...o, Label: e.target.value } : o) })} /></label>
                <Button variant="ghost" onPress={() => change({ Options: options.filter(o => o !== option) })}>{tr("移除選項 {0}", n + 1)}</Button>
              </div>)}
              <Button variant="secondary" isDisabled={options.length >= 100} onPress={() => change({ Options: [...options, { ID: crypto.randomUUID(), Label: '' }] })}>{tr("新增選項")}</Button>
            </>}
            {conditions.map(cond => <div key={cond.Parent}>
              <label className="operations-field">{tr("符合時顯示")}<select value={cond.Parent + '/' + cond.Option}
                onChange={e => {
                  const [Parent, Option] = e.target.value.split('/')
                  change({ When: conditions.map(c => c === cond ? { Parent, Option } : c) })
                }}>
                <option disabled value="">{tr("請選擇前題")}</option>
                {parents.filter(parent => parent.ID === cond.Parent || !used.has(parent.ID)).flatMap(parent =>
                  parent.Options?.map(o => <option key={o.ID} value={parent.ID + '/' + o.ID}>{parent.Label} · {o.Label}</option>))}
              </select></label>
              <Button variant="ghost" onPress={() => change({ When: conditions.filter(c => c !== cond) })}>{tr("移除條件")}</Button>
            </div>)}
            {next && conditions.length < 20 && <Button variant="secondary" onPress={() => change({
              When: [...conditions, { Parent: next.ID, Option: next.Options![0].ID }],
            })}>{tr("新增顯示條件")}</Button>}
            {supplemental && p.Questions.length > 1 && <div className="toolbar-actions">
              <Button variant="ghost" isDisabled={i === 0} onPress={() => move(-1)}>{tr("上移")}</Button>
              <Button variant="ghost" isDisabled={i === p.Questions.length - 1} onPress={() => move(1)}>{tr("下移")}</Button>
            </div>}
            {p.Questions.length > 1 && <Button variant="ghost" onPress={() => update({ Questions: p.Questions.filter(item => item !== q) })}>{tr("移除本題")}</Button>}
          </fieldset>
        })}
        <div className="toolbar-actions">
          <Button variant="secondary" onPress={() => update({ Questions: [...p.Questions, question()] })}>{tr("新增題目")}</Button>
          {pages.length > 1 && <Button variant="ghost" onPress={() => edit(pages.filter(row => row !== p))}>{tr("移除此頁")}</Button>}
        </div>
      </AdminSectionCard>
    })}
    <Button variant="secondary" isDisabled={pages.length >= 100} onPress={() => edit([...pages, page()])}>{tr("新增頁面")}</Button>
  </>
}

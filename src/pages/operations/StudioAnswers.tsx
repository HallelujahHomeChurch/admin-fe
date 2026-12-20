import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { AdminSectionCard } from '../../components/patterns'
import type { Result, Row } from './StudioApi'

function Submitted({ row }: { row: Row }) {
  const questions = row.form.Pages.flatMap(p => p.Questions)
  const list = (items: Row['common']) => <dl>
    {items.map(a => {
      const q = questions.find(q => q.ID === a.Question)!
      return <div key={a.Question}>
        <dt>{q.Label}</dt>
        <dd>{a.Values.map(v => q.Options?.find(o => o.ID === v)?.Label ?? v).join('、')}</dd>
      </div>
    })}
  </dl>
  return <details>
    <summary>報名單 {row.entryId.slice(0,8).toUpperCase()} · 版本 {row.version.slice(0,8)}</summary>
    {list(row.common)}
    {row.people.map((items, i) => items.length > 0 && <div key={i}>
      <h4>參加者 {row.positions[i]}</h4>
      {list(items)}
    </div>)}
  </details>
}

export function StudioAnswers({ result, page, go, close }: {
  result: Result; page: number; go: (page: number) => void; close: () => void
}) {
  return <AdminSectionCard title="附加題目答卷">
    <Button variant="secondary" onPress={close}>隱藏答卷</Button>
    {!result.total && <p>尚無答卷。</p>}
    {result.answers?.map(row => <Submitted key={row.entryId + row.version} row={row}/>)}
    {result.total! > 20 && <PaginationBar page={page} totalPages={Math.ceil(result.total! / 20)}
      countLabel={result.total + ' 筆'} labels={{ previous:'上一頁', next:'下一頁' }} onPageChange={go}/>}
  </AdminSectionCard>
}

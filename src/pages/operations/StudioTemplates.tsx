import { useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { AdminSectionCard } from '../../components/patterns'
import { eligible, scope, validate, type StudioApi } from './StudioApi'
import { builtin, copyForm, type Form } from './StudioForms'
import { StudioPreview } from './StudioPreview'

type Source = Parameters<typeof scope>[0]

export function StudioTemplates({ api, eventId, use }: {
  api: StudioApi; eventId: string; use: (form: Form) => void
}) {
  const [sources, setSources] = useState<Source[]>()
  const [sample, choose] = useState<Form>()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  async function query(source?: Source) {
    if (busy) return
    wait(true)
    choose(undefined)
    fail('')
    try {
      if (!source) {
        const { rows } = await api.query({})
        setSources(rows.filter(eligible).filter(row => row.eventId !== eventId))
      } else {
        const result = await api.manageRegistrationWindowFormStudio({ ...scope(source), action: 'query' })
        validate(result, source)
        if (!result.published || !result.version) fail('此場次尚無已發布的附加題目。')
        else choose(copyForm(result.published))
      }
    } catch {
      fail('無法讀取來源，請確認場次與管理權限。')
    } finally {
      wait(false)
    }
  }
  return <details>
    <summary>套用範本或複製其他場次</summary>
    <AdminSectionCard title="選擇來源">
      <div className="toolbar-actions">
        {(['餐食', '交通'] as const).map(name => <Button key={name} isDisabled={busy} variant="secondary"
          onPress={() => { choose(builtin(name)); fail('') }}>{name}範本</Button>)}
        <Button isDisabled={busy} variant="secondary" onPress={() => query()}>其他場次</Button>
      </div>
      {sources?.length === 0 && <p>沒有其他可複製的場次。</p>}
      {sources?.map(row => <Button variant="ghost" key={row.eventId} isDisabled={busy}
        onPress={() => query(row)}>讀取 {row.title} · {row.eventId.slice(0, 8)}</Button>)}
      {busy && <p role="status">正在讀取來源…</p>}
      {error && <p role="alert">{error}</p>}
      {sample && <>
        <StudioPreview key={sample.ID} form={sample}/>
        <p>將取代目前編輯中的題目，不複製答卷。儲存前不影響伺服器草稿。</p>
        <Button onPress={() => { use(sample); choose(undefined) }}>取代編輯中的題目</Button>
        <Button variant="ghost" onPress={() => choose(undefined)}>取消</Button>
      </>}
    </AdminSectionCard>
  </details>
}

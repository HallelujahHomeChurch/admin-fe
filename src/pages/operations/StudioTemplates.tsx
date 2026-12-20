import { useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { AdminSectionCard } from '../../components/patterns'
import { eligible, scope, validate, type StudioApi } from './StudioApi'
import { builtin, copyForm, type Form } from './StudioForms'
import { encodeTemplate, decodeTemplate, generalForm, downloadTemplate } from './StudioTransfer'
import { formProblem } from './registration-program'
import { StudioPreview } from './StudioPreview'

type Source = Parameters<typeof scope>[0]

export function StudioTemplates({ api, eventId, use, draft }: { draft: Form;
  api: StudioApi; eventId: string; use: (form: Form) => void
}) {
  const [sources, setSources] = useState<Source[]>()
  const [sample, choose] = useState<Form>()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  async function load(file: File) {
    wait(true)
    choose(undefined)
    fail('')
    try {
      if (file.size > 131072) throw Error()
      choose(decodeTemplate(await file.text()))
    } catch {
      fail('無法讀取範本。請使用此編輯器產生的 JSON，檔案上限 128 KB。')
    } finally {
      wait(false)
    }
  }
  async function query(source?: Source, original = false) {
    if (busy) return
    wait(true)
    choose(undefined)
    fail('')
    try {
      if (!source) {
        const { rows } = await api.query({})
        setSources(rows.filter(eligible).filter(row => row.eventId !== eventId))
      } else if (original) {
        choose(await generalForm(api, source))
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
      <p>範本僅包含題目、選項及顯示條件，請勿在文字中加入個人資料。</p>
      <label className="operations-field">匯入題目範本
        <input type="file" accept=".json" disabled={busy} onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void load(file)
        }}/>
      </label>
      <div className="toolbar-actions">
        <Button variant="secondary" isDisabled={busy || !!formProblem(draft.Pages)} onPress={() => {
          try { downloadTemplate(encodeTemplate(draft)) } catch { fail('無法下載，請核對題目與範本大小。') }
        }}>下載題目範本</Button>
        {(['餐食', '交通'] as const).map(name => <Button key={name} isDisabled={busy} variant="secondary"
          onPress={() => { choose(builtin(name)); fail('') }}>{name}範本</Button>)}
        <Button isDisabled={busy} variant="secondary" onPress={() => query()}>其他場次</Button>
      </div>
      {sources?.length === 0 && <p>沒有其他可複製的場次。</p>}
      {sources?.map(row => <div className="toolbar-actions" key={row.eventId}>
        <Button variant="ghost" isDisabled={busy}
        onPress={() => query(row)}>讀取 {row.title} · {row.eventId.slice(0, 8)}</Button>
        {'annual' in row && row.annual === false && <Button variant="secondary" isDisabled={busy}
          onPress={() => query(row, true)}>複製一般活動題目（不含會員資料）</Button>}
      </div>)}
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

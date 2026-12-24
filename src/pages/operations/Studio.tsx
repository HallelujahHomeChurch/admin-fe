import './Studio.css'
import {useReleaseHold} from '../../lib/use-release-hold'
import { AnnualLoading } from './AnnualControls'
import { useEffectEvent, useImperativeHandle, type Ref, useEffect, useRef, useState } from 'react'
import { Button, Dialog } from '@hallelujahhomechurch/ui'
import type { RegistrationWindowSummary as Summary } from '@hallelujahhomechurch/operations-client'
import { AdminSectionCard } from '../../components/patterns'
import { ProgramForm } from './ProgramForm'
import { formProblem, page } from './registration-program'
import { registrationId } from './registration-receipts'
import { useDeskAccess } from './useOfficeAccess'
import { hasStudio, eligible, scope, validate, checkAnswers, checkPreview, type Result, type StudioApi } from './StudioApi'
import { differences, matches, type Form } from './StudioForms'
import type { WindowProps } from './RegistrationWindows'
import { StudioPreview } from './StudioPreview'
import { StudioTemplates } from './StudioTemplates'
import { StudioAnswers } from './StudioAnswers'

export type StudioGuard = { leave:(next:()=>void)=>void }
export function Studio({ api, event, guard }: { guard?:Ref<StudioGuard>; api: WindowProps['api']; event: Summary }) {
  if (!hasStudio(api) || !eligible(event)) return null
  return <Editor guard={guard} key={[event.eventId, event.eventVersion, event.authorityId].join('/')} api={api} event={event}/>
}

function Editor({ api, event, guard }: { guard?:Ref<StudioGuard>; api: StudioApi; event: Parameters<typeof scope>[0] }) {
  const [current, update] = useState<Result>()
  const [draft, setDraft] = useState<Form>()
  const [preview, confirm] = useState<Result>()
  const [reviewed, approve] = useState(false)
  const [existing, include] = useState(false)
  const [simulate, show] = useState(false)
  const [answers, display] = useState<{ result: Result; page: number }>()
  const [notice, notify] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const request = useRef<AbortController | null>(null)
  const invalid = draft && formProblem(draft.Pages)
  const diff = draft && differences(current?.published, draft)
  const [baseline, setBaseline] = useState<Form>()
  const dirty = !!draft && draft !== baseline
  const [destination,leave]=useState<()=>void>()
  useImperativeHandle(guard,()=>({leave(next){
    if(request.current || busy || destination)return
    if(dirty)leave(()=>next)
    else next()
  }}),[dirty,busy,destination])
  useReleaseHold(dirty || busy)
  useEffect(()=>{
    if(!dirty&&!busy)return
    function protect(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',protect)
    return ()=>window.removeEventListener('beforeunload',protect)
  },[dirty,busy])
  const read = useEffectEvent(()=>void run('query'))
  useEffect(()=>{
    const timer=setTimeout(read,0)
    return ()=>{clearTimeout(timer);request.current?.abort()}
  },[])
  useDeskAccess(api, current || busy ? event : undefined, hidden => {
    if (hidden && !busy && !answers) {
      confirm(undefined)
      return
    }
    request.current?.abort()
    request.current = null
    wait(false)
    clear()
    fail('已隱藏表單，請重新讀取並核對權限。')
  })
  function clear() {
    leave(undefined)
    update(undefined)
    setBaseline(undefined)
    setDraft(undefined)
    confirm(undefined)
    display(undefined)
    include(false)
    show(false)
    notify('')
  }
  function edit(form: Form) {
    setDraft(form)
    fail('')
    confirm(undefined)
    notify('')
  }
  async function run(action: 'query' | 'save' | 'preview' | 'publish' | 'answers', number = 1) {
    if (action === 'publish' && (!preview || !reviewed)) return
    if (request.current || document.hidden || (current?.publishLocked && (action === 'preview' || action === 'publish'))) return
    if (action === 'save' && new TextEncoder().encode(JSON.stringify({ ...scope(event), action, expectedRevision:current?.revision, form:draft })).length > 131072) {
      fail('表單超過 128 KB，請縮短文字或減少題目。')
      return
    }
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    wait(true)
    fail('')
    notify('')
    display(undefined)
    confirm(undefined)
    try {
      const base = scope(event)
      const expectedRevision = current?.revision
      const result = await api.manageRegistrationWindowFormStudio({
        ...base, action,
        ...action === 'save' ? { form: draft, expectedRevision } :
          action === 'preview' ? { expectedRevision, includeExisting: existing } :
          action === 'publish' ? { expectedRevision, includeExisting: existing, previewId: preview?.previewId } :
          action === 'answers' ? { page: number } : {},
      }, signal)
      if (signal.aborted) return
      validate(result, event)
      if (action === 'answers') {
        checkAnswers(result, number)
        display({ result, page: number })
      } else if (action === 'preview') {
        if (result.publishLocked || !matches(draft, result.draft)) throw Error()
        checkPreview(result, expectedRevision!, existing)
        approve(false)
        confirm(result)
      } else {
        if (action === 'save' && (!result.draft || result.revision === expectedRevision || !matches(draft, result.draft))) throw Error()
        if (action === 'publish' && (!registrationId(result.version) || result.version === current?.version ||
          result.revision === expectedRevision || !matches(draft, result.published) || result.includeExisting !== existing)) throw Error()
        update(result)
        const initial=result.draft ?? result.published ?? { ID: crypto.randomUUID(), Pages: [page()] }
        setBaseline(initial)
        setDraft(initial)
        include(false)
        show(false)
        if (action === 'save') {
          notify('已儲存草稿，尚未發布。')
          if(destination){leave(undefined);destination()}
        }
        if (action === 'publish') notify('新版已發布，原報名資料與先前答卷均已保留。')
      }
    } catch {
      if (signal.aborted) return
      clear()
      fail(action === 'save' || action === 'publish' ?
        '無法確認操作結果。請先重新讀取，核對最新版本與草稿。' : '無法核對表單，請確認管理權限、場次與版本。')
    } finally {
      if (!signal.aborted) {
        request.current = null
        wait(false)
      }
    }
  }
  return <>
    {destination&&<Dialog isOpen title="尚未儲存草稿" closeLabel="繼續編輯並關閉提醒" isDismissable={false}
      onOpenChange={open=>{if(!open&&!busy)leave(undefined)}}>
      {invalid&&<p>請先修正題目再儲存。</p>}
      {error&&<p role="alert">{error}</p>}
      <div className="toolbar-actions">
        <Button isDisabled={busy||!!invalid} onPress={()=>run('save')}>儲存後離開</Button>
        <Button variant="secondary" isDisabled={busy} onPress={()=>{leave(undefined);destination()}}>捨棄變更</Button>
        <Button variant="ghost" isDisabled={busy} onPress={()=>leave(undefined)}>繼續編輯</Button>
      </div>
    </Dialog>}
    <section className="studio-top" aria-label="附加題目">
    <div className="studio-toolbar">
      <strong>附加題目</strong>
      {!busy&&current&&draft&&!answers&&<div className="toolbar-actions studio-controls">
        <Button variant="secondary" isDisabled={!!invalid} onPress={() => show(!simulate)}>{simulate ? '回到編輯' : '預覽填寫'}</Button>
        <Button variant={dirty?'primary':'secondary'} isDisabled={!!invalid || !dirty} onPress={() => run('save')}>儲存草稿</Button>
        {current.version && <Button variant="secondary" onPress={() => run('answers')}>查看答卷</Button>}
      </div>}
    </div>
      {current?.publishLocked && <p role="status">本場報名受保護，僅可編輯草稿</p>}
      {error && <p role="alert">{error}</p>}
      {busy && (!current?<AnnualLoading/>:<p role="status">正在核對表單…</p>)}
      {notice && <p role="status">{notice}</p>}
      {!current && !busy && error && <Button onPress={() => run('query')}>讀取附加題目</Button>}
      <div className="studio-meta">
      {current && <div className="studio-state" aria-live="polite">
        <strong>{answers?'歷版答卷':simulate?'填寫預覽':'編輯附加題目'}</strong>
        <span>{current.version ? '發布版本 ' + current.version.slice(0, 8) : '尚未發布'}</span>
        {draft&&!answers&&<>
          <span data-dirty={dirty}>{dirty?'離開前請儲存草稿':current.draft?'草稿已儲存':'尚無草稿'}</span>
          <span>{draft.Pages.length} 區段 · {draft.Pages.reduce((n,page)=>n+page.Questions.length,0)} 題</span>
        </>}
      </div>}
      <details><summary>填寫規則</summary>基本資料、訂票、護照與住宿依原場次規則辦理。附加題目於報名後填寫，不影響名額或核准狀態。</details>
      </div>
      {!simulate&&!answers&&<small>請勿要求填寫證件號碼或其他敏感資料。</small>}
    </section>
    {!busy && answers && <StudioAnswers {...answers} go={n => run('answers', n)} close={() => display(undefined)}/>}
    {!busy && current && draft && !answers && <>
      <div className="studio-editor">

      <div className="studio-columns" data-preview={simulate}>
        {!simulate && <nav aria-label="表單區段">
          <AdminSectionCard title="表單區段">
            <p>基本資料 · 已鎖定</p>
            <StudioTemplates draft={draft} api={api} eventId={event.eventId} use={edit}/>
            {draft.Pages.map((section, i) => <a key={section.ID} href={'#studio-page-' + section.ID}>
              {i + 1}. {section.Title || '未命名'} · {section.Questions.length} 題
            </a>)}
          </AdminSectionCard>
        </nav>}
        <div className="studio-canvas">
      {invalid && <p role="alert">{invalid.position} {invalid.message}</p>}
      {simulate ? <StudioPreview form={draft}/> :
        <ProgramForm supplemental pages={draft.Pages} edit={Pages => edit({ ...draft, Pages })} problem={invalid}/>}
        </div>
        <aside hidden={simulate}>
          {current.publishLocked ? <AdminSectionCard title="版本保護">
            <p>草稿不會套用至本場次，現有報名與答卷維持原狀。</p>
          </AdminSectionCard> : <AdminSectionCard title="發布新版">
        {diff && <p>與已發布版本相比，新增 {diff.added} 題、調整 {diff.changed} 題、移除 {diff.removed} 題。</p>}
        <label><input type="checkbox" checked={existing} onChange={e => { include(e.target.checked); confirm(undefined) }}/>
          請已報名者也填寫新版</label>
        <p>{existing ? '原答卷會保留，既有報名者需另填新版。' : '僅套用於發布後的新報名。'}</p>
        {dirty && <p>請先儲存草稿，再預覽發布影響。</p>}
        {preview ? <>
          <p role="status">影響既有報名 {preview.affectedEntries} 單，共 {preview.affectedPeople} 人。</p>
          <Button variant="ghost" onPress={() => confirm(undefined)}>取消發布</Button>
          <label className="studio-confirm"><input type="checkbox" checked={reviewed} onChange={e => approve(e.target.checked)}/>
            我已核對所有題目與選項，確認未要求提供證件號碼等敏感資料</label>
          <Button isDisabled={!reviewed} onPress={() => run('publish')}>確認發布新版</Button>
        </> : !dirty && matches(current.published, draft) && !!current.includeExisting === existing ?
          <p>題目與適用範圍均與已發布版本相同。</p> :
          <Button isDisabled={dirty || !!invalid} onPress={() => run('preview')}>預覽發布影響</Button>}
          </AdminSectionCard>}
        </aside>
      </div>
      </div>
    </>}
  </>
}

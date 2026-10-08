import { Button } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import type { DSRChecklistItemInput, DSRRequest } from '../lib/api'
import { dsrText, dsrChecklistText, dsrReviewCoverage, dsrReviewOutcomes, validDSRReviewDraft, type DSRReviewDraft } from './dsr-guidance'

function readDrafts(request: DSRRequest, owner: string): DSRReviewDraft[] {
 return (request.review_requirements ?? []).filter(r => r.execution_owner === owner).map(requirement => {
  const item = request.review_items?.find(i => i.execution_owner === owner && i.key === requirement.key)
  return { key: requirement.key, coverage_state: dsrReviewCoverage.find(v => v === item?.coverage_state), outcome: dsrReviewOutcomes.find(v => v === item?.outcome), evidence_ref: item?.evidence_ref ?? '', reason: item?.reason ?? '', public_response: item?.public_response ?? '', ...(item?.observed_at ? { observed_at: item.observed_at } : {}) }
 })
}


export function DSRReviewChecklist({ request, owner, locale, canManage, onSave, onDirtyChange }: {
 request: DSRRequest; owner: 'account' | 'website_manual'; locale: string; canManage: boolean
 onSave: (version: number, items: DSRChecklistItemInput[]) => Promise<boolean>; onDirtyChange?: (dirty: boolean) => void
}) {
 const listener = useRef(onDirtyChange)
 useEffect(() => { listener.current = onDirtyChange }, [onDirtyChange])
 useEffect(() => () => listener.current?.(false), [])
 const t = dsrChecklistText(locale), common = dsrText(locale)
 const requirements = request.review_requirements?.filter(r => r.execution_owner === owner) ?? []
 const scope = JSON.stringify([request.id, requirements])
 const [draftScope, setDraftScope] = useState(scope)
 const [drafts, setDrafts] = useState(() => readDrafts(request, owner))
 const [baseline, setBaseline] = useState(() => readDrafts(request, owner))
 const [dirty, setDirty] = useState(false), [version, setVersion] = useState(request.version), [saving, setSaving] = useState(false)
 useEffect(() => { if (!dirty) { setDrafts(readDrafts(request, owner)); setBaseline(readDrafts(request, owner)); setVersion(request.version); setDraftScope(scope) } }, [dirty, owner, request, scope])
 const stale = version !== request.version || draftScope !== scope
 const editable = canManage && request.status === 'processing' && request.executions?.some(e => e.owner === owner && e.status === 'manual')
 const touched = drafts.filter(d => d.coverage_state || d.outcome || d.evidence_ref || d.reason || d.public_response)
 const ready = touched.length > 0 && touched.every(validDSRReviewDraft)
 function update(index: number, value: Partial<DSRReviewDraft>) {
  const next = drafts.map((item, i) => i === index ? { ...item, ...value, ...((!("observed_at" in value) && ("evidence_ref" in value || "coverage_state" in value || "outcome" in value)) ? { observed_at: undefined } : {}) } : item)
  setDrafts(next)
  if (!dirty) { setVersion(request.version); setDraftScope(scope) }
  const changed = JSON.stringify(next) !== JSON.stringify(baseline)
  setDirty(changed); onDirtyChange?.(changed)
 }
 if (!requirements.length && !dirty) return null
 if (requirements.some(r => !Object.hasOwn(t.scopes, r.key))) return <p role="alert">{t.unsupported}</p>
 return <section className="page-stack" aria-label={`${t.title}: ${common.owners[owner]}`}>
  <h3>{t.title} · {common.owners[owner]}</h3><p>{t.help}</p>
  <form className="form-stack" onSubmit={async e => {
   e.preventDefault()
   if (!ready || !editable || saving || stale || !touched.every(validDSRReviewDraft)) return
   setSaving(true)
   try { if (await onSave(version, touched)) { setDirty(false); onDirtyChange?.(false) } } finally { setSaving(false) }
  }}>
   {requirements.map((requirement, index) => {
    const item = drafts[index] ?? { key: requirement.key }, scope = t.scopes[requirement.key as keyof typeof t.scopes]
    const observations = request.review_source_observations?.filter(source => source.key === requirement.key) ?? []
    const source = observations.length === 1 ? observations[0] : undefined
    const observed = Date.parse(source?.observed_at ?? '')
    const checked = source?.state === 'checked' && source.case_version === request.version && Number.isFinite(observed) && observed <= Date.now()
      && Number.isSafeInteger(source.profile_count) && source.profile_count! >= 0 && Number.isSafeInteger(source.additional_payload_count) && source.additional_payload_count! >= 0 && source.additional_payload_count! <= source.profile_count!
    const recorded = request.review_items?.find(i => i.key === requirement.key && i.execution_owner === owner)
    return <fieldset className="form-stack" key={requirement.key} disabled={!editable || saving || stale}>
     <legend>{scope[0]}</legend><p>{scope[1]}</p>
     {observations.length ? <div role="status"><p>{t.sourceHelp}</p>{checked ? <><p>{t.sourceProfiles}: {source!.profile_count} · {t.sourcePayloads}: {source!.additional_payload_count}</p><time dateTime={source!.observed_at}>{new Date(observed).toLocaleString(locale)}</time>{editable ? <Button variant="secondary" isDisabled={Boolean(item.evidence_ref?.trim())} onPress={() => update(index, { evidence_ref: `account.identities profile observation; case=${request.id}; version=${source!.case_version}; profiles=${source!.profile_count}; additional_payloads=${source!.additional_payload_count}; observed_at=${source!.observed_at}`, observed_at: source!.observed_at })}>{t.adoptSource}</Button> : null}</> : <p>{t.sourceUnavailable}</p>}</div> : null}

     <label>{t.coverage}<select value={item.coverage_state ?? ''} onChange={e => update(index, { coverage_state: dsrReviewCoverage.find(v => v === e.target.value) })}><option value="">{t.choose}</option>{dsrReviewCoverage.map((v,i) => <option key={v} value={v}>{t.coverageLabels[i]}</option>)}</select></label>
     <label>{t.outcome}<select value={item.outcome ?? ''} onChange={e => update(index, { outcome: dsrReviewOutcomes.find(v => v === e.target.value) })}><option value="">{t.choose}</option>{dsrReviewOutcomes.map((v,i) => <option key={v} value={v}>{t.outcomeLabels[i]}</option>)}</select></label>
     <label>{t.evidence}<textarea maxLength={4000} value={item.evidence_ref ?? ''} onChange={e => update(index, { evidence_ref: e.target.value })} /></label>
     <label>{t.reason}<textarea maxLength={4000} value={item.reason ?? ''} onChange={e => update(index, { reason: e.target.value })} /></label>
     <label>{t.response}<textarea maxLength={4000} value={item.public_response ?? ''} onChange={e => update(index, { public_response: e.target.value })} /></label>
     {recorded ? <p>{common.reviewer}: {request.reviewers?.find(r => r.id === recorded.reviewed_by)?.name?.trim() || common.unavailable} · <time dateTime={recorded.recorded_at}>{new Date(recorded.recorded_at).toLocaleString(locale)}</time></p> : null}
     <details><summary>{common.diagnostics}</summary><p>{requirement.source_boundary}</p><code>{requirement.dataset_keys?.join(', ')}</code></details>
    </fieldset>
   })}
   {dirty && stale ? <div><p role="status">{common.draftChanged}</p><Button variant="secondary" onPress={() => { setDrafts(readDrafts(request, owner)); setBaseline(readDrafts(request, owner)); setVersion(request.version); setDraftScope(scope); setDirty(false); onDirtyChange?.(false) }}>{common.reloadDraft}</Button></div> : null}
   {editable ? <Button type="submit" isPending={saving} isDisabled={!dirty || !ready || stale}>{t.save}</Button> : null}
  </form>
 </section>
}


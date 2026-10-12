import { Button, Dialog, Field, PaginationBar, Select } from '@hallelujahhomechurch/ui'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import type { EntitlementBatch, EntitlementBatchCode, EntitlementBatchOptions, EntitlementBatchPreviewInput, MemberView } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { grantCopy } from './member-feature-grant-copy'

const codes: EntitlementBatchCode[] = ['bulletin.general.zh-Hant.access', 'bulletin.general.zh-Hans.access', 'bulletin.general.en.access', 'bulletin.children.zh-Hant.access', 'bulletin.children.en.access', 'video.meeting-recordings.access']
type Props = { options: EntitlementBatchOptions; churchId?: string; submitting: boolean; submissionError: string; onClose: () => void; onDenied: () => void; onConfirm: (snapshot: EntitlementBatch) => void }

export function MemberFeatureGrantDialog({ options, churchId, submitting, submissionError, onClose, onDenied, onConfirm }: Props) {
  const { operationsApi } = useAuth(); const { locale } = useLocale(); const labels = grantCopy[locale]
  const [code, setCode] = useState<EntitlementBatchCode | ''>('')
  const [kind, setKind] = useState<EntitlementBatchPreviewInput['audience']['kind'] | ''>(churchId ? 'church' : '')
  const [unitId, setUnitId] = useState(churchId ?? '')
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [query, setQuery] = useState(''); const [page, setPage] = useState(1)
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]); const [nextCursor, setNextCursor] = useState<string>()
  const [candidates, setCandidates] = useState<MemberView[]>([]); const [searching, setSearching] = useState(false)
  const [snapshot, setSnapshot] = useState<{ criteria: string; value: EntitlementBatch } | null>(null)
  const [error, setError] = useState(''); const [clock, setClock] = useState(Date.now())
  const epoch = useRef(0); const denied = useRef(false)
  const scope = options.units.find(unit => unit.id === unitId)
  const availableCodes = useMemo(() => scope && (kind === 'church' || !options.global) ? options.entitlementCodes.filter(value => scope.entitlementCodes.includes(value)) : options.entitlementCodes, [scope, kind, options])
  const valid = Boolean(code && availableCodes.includes(code) && kind && options.audienceKinds.includes(kind) && (kind !== 'church' || scope?.kind === 'church') && (options.global || scope) && (kind !== 'members' || Object.keys(selected).length > 0 && Object.keys(selected).length <= 500))
  const criteria = JSON.stringify([code, kind, unitId, Object.keys(selected)])
  const current = snapshot?.criteria === criteria ? snapshot.value : null
  const ready = valid && current?.status === 'preview' && current.counts.pending > 0 && Date.parse(current.expiresAt) > clock
  function failure(cause: unknown) {
    if (cause instanceof OperationsApiError && cause.status === 403) { denied.current = true; epoch.current++; setCandidates([]); setSelected({}); setSnapshot(null); onDenied(); return }
    setError(cause instanceof OperationsApiError && cause.status === 413 ? labels.capacity : labels.error)
  }
  const failureRef = useRef(failure); failureRef.current = failure
  function resetSearch() { setQuery(''); setCandidates([]); setPage(1); setCursors([undefined]); setNextCursor(undefined) }
  function changeCriteria() { epoch.current++; setSnapshot(null); setError('') }
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  useEffect(() => {
    if (!valid || submitting || denied.current) return
    let cancelled = false; const generation = epoch.current; const key = crypto.randomUUID()
    const audience: EntitlementBatchPreviewInput['audience'] = kind === 'all' ? { kind } : kind === 'church' ? { kind, churchOrgUnitId: unitId } : { kind: 'members', memberIds: Object.keys(selected), ...(!options.global ? { unitId } : {}) }
    if (!code) return
    const timer = window.setTimeout(() => {
      void operationsApi.previewEntitlementBatch({ entitlementCode: code, audience, excludedMemberIds: [] }, key).then(value => {
        if (!cancelled && !denied.current && epoch.current === generation) { setSnapshot({ criteria, value }); setError('') }
      }).catch(cause => { if (!cancelled && epoch.current === generation) failureRef.current(cause) })
    }, 250)
    return () => { cancelled = true; window.clearTimeout(timer) }
    // The serialized criteria are the snapshot identity; search text does not change the audience.
  }, [operationsApi, criteria, valid, submitting, kind, unitId, selected, options.global, code])
  const searchScope = options.global ? undefined : unitId
  useEffect(() => {
    const length = Array.from(query.trim()).length
    if (kind !== 'members' || !code || !availableCodes.includes(code) || !options.global && !scope || length < 2 || length > 200 || denied.current || submitting) { setCandidates([]); setSearching(false); return }
    const controller = new AbortController(); setCandidates([]); setSearching(true)
    const timer = window.setTimeout(() => {
      void operationsApi.listEntitlementBatchCandidates({ entitlementCode: code, audienceKind: 'members', q: query.trim(), cursor: cursors[page - 1], limit: 50, ...(searchScope ? { unitId: searchScope } : {}), signal: controller.signal }).then(value => {
        if (!controller.signal.aborted && !denied.current) { setCandidates(value.items); setNextCursor(value.nextCursor) }
      }).catch(cause => { if (!controller.signal.aborted) failureRef.current(cause) }).finally(() => { if (!controller.signal.aborted) setSearching(false) })
    }, 200)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [operationsApi, code, kind, query, page, cursors, searchScope, submitting, options, scope, availableCodes])
  return <Dialog isOpen isDismissable={!submitting} onOpenChange={open => { if (!open && !submitting) onClose() }} title={labels.title} closeLabel={labels.cancel}>
    <div className="member-feature-grant-dialog">
      {error || submissionError ? <p role="alert" className="error-notice">{submissionError || error}</p> : null}
      <div className="grant-fields">
      <Select placeholder={labels.chooseFeature} label={labels.code} isDisabled={submitting} selectedKey={code} items={availableCodes.map(id => ({ id, label: labels.codes[codes.indexOf(id)] }))} onSelectionChange={key => { changeCriteria(); setCode(codes.find(value => value === key) ?? ''); setSelected({}); resetSearch() }} />
      <Select placeholder={labels.chooseScope} label={labels.scope} isDisabled={submitting} selectedKey={kind} items={options.audienceKinds.map(id => ({ id, label: labels[id] }))} onSelectionChange={key => { changeCriteria(); setKind(options.audienceKinds.find(value => value === key) ?? ''); setSelected({}); resetSearch() }} />
      {kind === 'church' || kind === 'members' && !options.global ? <Select placeholder={labels.chooseUnit} label={kind === 'church' ? labels.churchUnit : labels.unit} isDisabled={submitting} selectedKey={unitId} items={options.units.filter(unit => kind !== 'church' || unit.kind === 'church').map(unit => ({ id: unit.id, label: unit.name }))} onSelectionChange={key => { changeCriteria(); setUnitId(String(key)); setSelected({}); resetSearch() }} /> : null}
      {kind === 'members' ? <div className="grant-member-picker">
        <div className="responsibility-chips">{Object.entries(selected).map(([id, name]) => <Button key={id} variant="outline" size="sm" isDisabled={submitting} aria-label={`${labels.remove} ${name}`} onPress={() => { changeCriteria(); setSelected(value => Object.fromEntries(Object.entries(value).filter(([key]) => key !== id))) }}>{name} · {labels.remove}</Button>)}</div>
        <Field label={labels.search} description={labels.threshold} isDisabled={submitting || !code || !options.global && !scope} maxLength={400} value={query} onChange={value => { setQuery(Array.from(value).slice(0, 200).join('')); setPage(1); setCursors([undefined]); setCandidates([]); setNextCursor(undefined) }} />
        {Array.from(query.trim()).length >= 2 ? <div className="grant-candidates" aria-busy={searching}>
          {searching ? <p role="status">{labels.calculating}</p> : !candidates.length ? <p>{labels.empty}</p> : null}
          <ul className="grant-member-list">{candidates.map(member => <li key={member.id}><div className="grant-member-identity"><strong>{member.account?.displayName || labels.unavailable}</strong><span className="muted-copy">{member.account?.email || labels.emailUnavailable}</span></div><Button size="sm" variant="outline" isDisabled={submitting || searching || Boolean(selected[member.id]) || Object.keys(selected).length >= 500} onPress={() => { changeCriteria(); setSelected(value => ({ ...value, [member.id]: `${member.account?.displayName || labels.unavailable} · ${member.account?.email || labels.emailUnavailable}` })) }}>{labels.select}</Button></li>)}</ul>
          {page > 1 || nextCursor ? <PaginationBar countLabel="" page={page} totalPages={page + Number(Boolean(nextCursor))} labels={{ previous: labels.previous, next: labels.next }} onPageChange={next => { if (searching || submitting) return; const cursor = next > page ? nextCursor : cursors[next - 1]; if (next > page && !cursor) return; setCursors(values => { const result = [...values]; result[next - 1] = cursor; return result }); setPage(next) }} /> : null}
        </div> : null}
      </div> : null}
      </div>
      <p className="grant-count" aria-live="polite">{labels.count}: {current ? current.counts.pending : valid && !error ? labels.calculating : '—'}</p>
      {current?.counts.pending === 0 ? <p className="muted-copy">{labels.zero}</p> : null}
      <div className="modal-actions"><Button variant="outline" isDisabled={submitting} onPress={onClose}>{labels.cancel}</Button><Button isDisabled={submitting || !ready} onPress={() => { if (ready && current) onConfirm(current) }}>{labels.confirm}</Button></div>
    </div>
  </Dialog>
}

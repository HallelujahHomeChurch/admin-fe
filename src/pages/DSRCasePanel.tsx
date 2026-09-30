import { AlertDialog, Button } from '@hallelujahhomechurch/ui'
import { useEffect, useState } from 'react'
import type { DSRAssignee, DSRExternalVerificationInput, DSRRequest } from '../lib/api'
import { dsrText, hasDSRExceptions, hasUnverifiedDSRCoverage, nextDSRAction } from './dsr-guidance'

export function DSRCasePanel({ request, locale, canManage, assignees, onAssign, onSave, onVerify, onReload }: { request: DSRRequest; locale: string; canManage: boolean; assignees: DSRAssignee[]; onReload: () => Promise<boolean>; onVerify: (input: DSRExternalVerificationInput) => Promise<boolean>; onAssign: (version: number, assignedTo: string | null) => Promise<boolean>; onSave: (input: { version: number; internal_note: string; information_requested: string; claim: boolean }) => Promise<boolean> }) {
 const t = dsrText(locale)
 const [assignment, setAssignment] = useState(request.assigned_to ?? '')
 const [assignmentDirty, setAssignmentDirty] = useState(false)
 const [assignmentVersion, setAssignmentVersion] = useState(request.version)
 const [assigning, setAssigning] = useState(false)
 useEffect(() => { if (!assignmentDirty) { setAssignment(request.assigned_to ?? ''); setAssignmentVersion(request.version) } }, [assignmentDirty, request.assigned_to, request.version])
 const [note,setNote] = useState(request.internal_note ?? '')
 const [information,setInformation] = useState(request.information_requested ?? '')
 const [noteDirty,setNoteDirty] = useState(false)
 const [informationDirty,setInformationDirty] = useState(false)
 useEffect(() => { if (!noteDirty) setNote(request.internal_note ?? '') }, [noteDirty, request.internal_note])
 useEffect(() => { if (!informationDirty) setInformation(request.information_requested ?? '') }, [informationDirty, request.information_requested])
 const [draftVersion,setDraftVersion] = useState<number | null>(null)
 const [saving,setSaving] = useState(false)
 const canAsk = request.request_type !== 'erasure' || ['submitted','in_review'].includes(request.status)
 const guide = request.external_intake ? t.externalReview : request.request_type === 'access_export' ? t.export : request.request_type === 'correction' ? t.correction : request.request_type === 'erasure' ? t.erasure : t.restriction
 return <div className="page-stack">
  <div role="status"><strong>{t.next}</strong><p>{nextDSRAction(request,locale)}</p></div>
  {hasDSRExceptions(request) ? <p className="dsr-exceptions" role="status">{t.exceptions}</p> : null}
  {hasUnverifiedDSRCoverage(request) ? <p className="dsr-exceptions" role="status">{t.coverageNeedsReview}</p> : null}
  <dl className="data-request-facts">
   <div><dt>{t.assignee}</dt><dd>{request.assignee?.name ?? (request.assigned_to ? t.unavailable : t.unassigned)}</dd></div>
   <div><dt>{t.received}</dt><dd>{request.received_at ? <time dateTime={request.received_at}>{new Date(request.received_at).toLocaleString(locale)}</time> : t.receiptPending}</dd></div>
   <div><dt>{t.due}</dt><dd>{request.deadline_state === 'confirmed' && request.received_at && request.policy_version && request.decision_due_at ? <time dateTime={request.decision_due_at}>{new Date(request.decision_due_at).toLocaleString(locale)}</time> : t.duePending}</dd></div>
   <div><dt>{t.decision}</dt><dd>{request.decision_at ? <><time dateTime={request.decision_at}>{new Date(request.decision_at).toLocaleString(locale)}</time><p>{t.notificationSeparate}</p></> : t.decisionPending}</dd></div>
   {request.completed_at ? <div><dt>{t.finished}</dt><dd><time dateTime={request.completed_at}>{new Date(request.completed_at).toLocaleString(locale)}</time></dd></div> : null}
   <div><dt>{t.identityChecked}</dt><dd>{request.identity_verified_at ? <time dateTime={request.identity_verified_at}>{new Date(request.identity_verified_at).toLocaleString(locale)}</time> : t.identityPending}</dd></div>
   <div><dt>{t.requester}</dt><dd>{request.requester ? `${request.requester.name} · ${request.requester.email}` : request.external_intake?.requester_label ?? t.unavailable}</dd></div>
   {request.external_intake ? <><div><dt>{t.externalSource}</dt><dd>{request.external_intake.evidence_ref}</dd></div>{request.external_intake.requester_kind === 'proxy' ? <div><dt>{t.authority}</dt><dd>{request.external_intake.authority_state === 'verified' ? t.authorityVerified : t.authorityPending}</dd></div> : null}</> : null}
   {request.request_type === 'restrict_processing' ? <div><dt>{t.confirmedScope}</dt><dd>{request.plan_version === 1 && request.scope_targets?.length ? <ul>{request.scope_targets.map(target => <li key={target}>{t.restrictionTargets[target as keyof typeof t.restrictionTargets] ?? `${t.otherReason}: ${target}`}</li>)}</ul> : t.legacyScope}</dd></div> : null}
   <div><dt>{t.description}</dt><dd>{request.description || t.absent}</dd></div>
   {request.request_type === 'correction' ? <><div><dt>{t.current}</dt><dd>{request.current_value || t.absent}</dd></div><div><dt>{t.requested}</dt><dd>{request.requested_value || t.absent}</dd></div></> : null}
  </dl>
  {canManage && request.external_intake?.identity_state === 'pending' && ['submitted','in_review'].includes(request.status) ? <ExternalVerification request={request} locale={locale} onVerify={onVerify} onReload={onReload} /> : null}
  {request.external_intake?.verification ? <dl className="data-request-facts"><div><dt>{t.identityProof}</dt><dd>{request.external_intake.verification.identity_evidence_ref}</dd></div><div><dt>{t.subjectProof}</dt><dd>{request.external_intake.verification.subject_evidence_ref}</dd></div>{request.external_intake.verification.authority_evidence_ref ? <div><dt>{t.authorityProof}</dt><dd>{request.external_intake.verification.authority_evidence_ref}</dd></div> : null}</dl> : null}
  {request.external_intake ? <p role="status">{t.externalContact}</p> : null}
  {canManage && !['completed','rejected','cancelled'].includes(request.status) ? <form className="form-stack" onSubmit={async e => { e.preventDefault(); setAssigning(true); try { if (await onAssign(assignmentVersion, assignment || null)) setAssignmentDirty(false) } finally { setAssigning(false) } }}>
   <label>{t.assign}<select value={assignment} onChange={e => { setAssignment(e.target.value); if (!assignmentDirty) setAssignmentVersion(request.version); setAssignmentDirty(true) }}><option value="">{t.unassigned}</option>{request.assigned_to && !assignees.some(staff => staff.id === request.assigned_to) ? <option value={request.assigned_to} disabled>{request.assignee?.name ?? t.unavailable}</option> : null}{assignees.map(staff => <option key={staff.id} value={staff.id}>{staff.name}</option>)}</select></label>
   {assignmentDirty && assignmentVersion !== request.version ? <div><p role="status">{t.draftChanged}</p><Button variant="secondary" onPress={() => setAssignmentDirty(false)}>{t.reloadDraft}</Button></div> : null}
   <Button type="submit" isPending={assigning} isDisabled={assignment === (request.assigned_to ?? '')}>{t.updateAssignment}</Button>
  </form> : null}
  <details open><summary>{t.guide}</summary><p>{guide}</p></details>
  {canManage && !['completed','rejected','cancelled'].includes(request.status) ? <form className="form-stack" onSubmit={async e => {e.preventDefault();setSaving(true);try {if (await onSave({version:draftVersion ?? request.version,internal_note:note,information_requested:information,claim:false})) { setNoteDirty(false); setInformationDirty(false); setDraftVersion(null) }} finally {setSaving(false)} }}>
   <label>{t.internal}<textarea value={note} maxLength={4000} onChange={e => { setDraftVersion(value => value ?? request.version); setNote(e.target.value); setNoteDirty(true) }} rows={3} /></label>
   {canAsk ? <label>{t.more}<textarea value={information} maxLength={4000} onChange={e => { setDraftVersion(value => value ?? request.version); setInformation(e.target.value); setInformationDirty(true) }} rows={2} /></label> : <p>{t.erasureSupport}</p>}
   {draftVersion !== null && draftVersion !== request.version ? <div><p role="status">{t.draftChanged}</p><Button variant="secondary" onPress={() => { setNote(request.internal_note ?? ''); setInformation(request.information_requested ?? ''); setNoteDirty(false); setInformationDirty(false); setDraftVersion(null) }}>{t.reloadDraft}</Button></div> : null}
   <Button type="submit" isPending={saving}>{t.claim}</Button>
  </form> : null}
 </div>
}

function ExternalVerification({ request, locale, onVerify, onReload }: { request: DSRRequest; locale: string; onReload: () => Promise<boolean>; onVerify: (input: DSRExternalVerificationInput) => Promise<boolean> }) {
 const t = dsrText(locale)
 const empty = () => ({ version: request.version, identity_evidence_ref: '', subject_evidence_ref: '', authority_evidence_ref: '' })
 const [proof, setProof] = useState(empty)
 const [saving, setSaving] = useState(false)
 const [blocked, setBlocked] = useState(false)
 const dirty = Boolean(proof.identity_evidence_ref || proof.subject_evidence_ref || proof.authority_evidence_ref)
 useEffect(() => { if (!dirty) setProof(previous => ({ ...previous, version: request.version })) }, [dirty, request.version])
 const proxy = request.external_intake?.requester_kind === 'proxy'
 const fields: ['identity_evidence_ref' | 'subject_evidence_ref' | 'authority_evidence_ref', string][] = [['identity_evidence_ref', t.identityProof], ['subject_evidence_ref', t.subjectProof]]
 if (proxy) fields.push(['authority_evidence_ref', t.authorityProof])
 const changed = blocked || proof.version !== request.version
 async function reload() {
  setSaving(true)
  try { if (await onReload()) { setProof(empty()); setBlocked(false) } } finally { setSaving(false) }
 }
 async function verify() {
  if (changed) return
  setSaving(true)
  try {
   const success = await onVerify({ version: proof.version, identity_evidence_ref: proof.identity_evidence_ref.trim(), subject_evidence_ref: proof.subject_evidence_ref.trim(), ...(proxy ? { authority_evidence_ref: proof.authority_evidence_ref.trim() } : {}) })
   if (success) setProof(empty())
   else setBlocked(true)
  } finally { setSaving(false) }
 }
 return <section className="form-stack"><h3>{t.verifyTitle}</h3><p>{t.verifyHelp}</p>
  {fields.map(([key, label]) => <label key={key}>{label}<input maxLength={500} value={proof[key]} onChange={e => setProof(previous => ({ ...previous, [key]: e.target.value }))} /></label>)}
  {changed ? <div><p role="status">{t.draftChanged}</p><Button variant="secondary" isPending={saving} onPress={reload}>{t.reloadDraft}</Button></div> : null}
  <AlertDialog trigger={<Button isDisabled={saving || changed || !proof.identity_evidence_ref.trim() || !proof.subject_evidence_ref.trim() || (proxy && !proof.authority_evidence_ref.trim())}>{t.verifyTitle}</Button>} title={t.verifyConfirmTitle} description={t.verifyHelp} confirmLabel={t.verifyConfirm} cancelLabel={t.cancel} onConfirm={verify} />
 </section>
}

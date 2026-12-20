import '../styles/directory-tables.css'
import { AlertDialog, Button, DataTableFrame, Dialog, Form, Input, Label, PaginationBar, StatusBadge, TextField } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import type { Profile, RecordingServicePermission, ServiceCredentialPage, ServicePrincipal, ServicePrincipalPage } from '../lib/api'
import { ApiError } from '../lib/api'
import { useUnsavedChanges } from '../lib/use-unsaved-changes'
import { useLocale } from '../preferences/locale-context'
import { servicePrincipalCopy } from './service-principal-copy'

type Labels = typeof servicePrincipalCopy[keyof typeof servicePrincipalCopy]
const permissions = ['cms:recordings:read', 'cms:recordings:write', 'cms:recordings:publish'] as const

function PermissionFields({ value, onChange, profile, disabled, labels }: { value: RecordingServicePermission[]; onChange: (value: RecordingServicePermission[]) => void; profile: Profile | null; disabled: boolean; labels: Labels }) {
  return <fieldset className="permission-group-card" disabled={disabled}><legend>{labels.permissions}</legend><p className="field-help">{labels.scopeHint}</p>{permissions.map((code, index) => <label className="member-checkbox" key={code}><input type="checkbox" checked={value.includes(code)} disabled={!value.includes(code) && !hasPermission(profile, code)} onChange={event => onChange(event.target.checked ? [...value, code] : value.filter(item => item !== code))} />{[labels.read, labels.write, labels.publish][index]}</label>)}</fieldset>
}

export function ServicePrincipalsPage() {
  const { api, profile } = useAuth()
  const { locale } = useLocale()
  const t = servicePrincipalCopy[locale]
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [reload, setReload] = useState(0)
  const [data, setData] = useState<ServicePrincipalPage | null>(null)
  const [error, setError] = useState(false)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [grants, setGrants] = useState<RecordingServicePermission[]>([])
  const [busy, setBusy] = useState(false)
  const { dialog, confirmDiscard, allowNavigation } = useUnsavedChanges(open && (name !== '' || grants.length > 0))
  const closeCreation = () => { if (!busy) confirmDiscard(() => { setOpen(false); setName(''); setGrants([]) }) }
  const canRead = hasPermission(profile, 'iam:service-principals:read')
  const canWrite = hasPermission(profile, 'iam:service-principals:write')
  useEffect(() => {
    if (!canRead) return
    const controller = new AbortController()
    setData(null); setError(false)
    void api.listServicePrincipals(page, controller.signal).then(value => { if (!controller.signal.aborted) setData(value) }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [api, page, reload, canRead])
  async function create(event: React.FormEvent) {
    event.preventDefault()
    if (!canWrite || busy || !name.trim()) return
    setBusy(true); setError(false)
    try { const result = await api.createServicePrincipal({ name: name.trim(), permissions: grants }); setOpen(false); setName(''); setGrants([]); allowNavigation(() => navigate(`/service-principals/${encodeURIComponent(result.id)}`)) }
    catch { setError(true) }
    finally { setBusy(false) }
  }
  if (!canRead) return <p role="alert">{t.noAccess}</p>
  return <section className="page-stack cms-list-page service-directory">
    <header className="page-header"><div><h1>{t.title}</h1></div>{canWrite ? <Button onPress={() => { setName(''); setGrants([]); setOpen(true) }}>{t.create}</Button> : null}</header>
    {error && !open ? <div className="error-notice" role="alert">{t.error}<Button onPress={() => setReload(value => value + 1)}>{t.retry}</Button></div> : null}
    <DataTableFrame className="cms-list-frame" footer={<PaginationBar countLabel="" page={page} totalPages={page + (data?.has_more ? 1 : 0)} onPageChange={setPage} labels={{ previous: t.previous, next: t.next }} />}>
      <table className="data-table" aria-busy={!data && !error}><thead><tr><th data-sort-excluded="configuration-matrix">{t.name}</th><th data-sort-excluded="configuration-matrix">{t.status}</th><th data-sort-excluded="configuration-matrix">{t.permissions}</th><th data-sort-excluded="action">{t.edit}</th></tr></thead><tbody>
        {data?.principals.map(item => <tr key={item.id}><td data-column-kind="primary"><strong>{item.name}</strong></td><td><StatusBadge tone={item.active ? 'success' : 'warning'}>{item.active ? t.active : t.inactive}</StatusBadge></td><td>{item.permissions.map(code => [t.read, t.write, t.publish][permissions.indexOf(code)]).join(' · ') || '—'}</td><td><Link to={`/service-principals/${encodeURIComponent(item.id)}`} aria-label={`${t.edit} ${item.name}`}>{t.edit}</Link></td></tr>)}
        {!data?.principals.length && !error ? <tr><td colSpan={4}>{data ? t.empty : t.loading}</td></tr> : null}
      </tbody></table>
    </DataTableFrame>
    <Dialog isOpen={open} onOpenChange={value => { if (!value) closeCreation() }} title={t.create} closeLabel={t.cancel}>
      <Form className="modal-form-grid" onSubmit={event => void create(event)}>{error ? <p className="error-notice" role="alert">{t.error}</p> : null}<TextField isRequired maxLength={120} value={name} onChange={setName}><Label>{t.name}</Label><Input autoFocus /></TextField><PermissionFields value={grants} onChange={setGrants} profile={profile} disabled={busy} labels={t} /><div className="modal-actions"><Button variant="ghost" isDisabled={busy} onPress={closeCreation}>{t.cancel}</Button><Button type="submit" isDisabled={busy || !name.trim()}>{t.created}</Button></div></Form>
    </Dialog>
    {dialog}
  </section>
}

export function ServicePrincipalDetailPage() {
  const { principalId = '' } = useParams()
  return <ServicePrincipalEditor key={principalId} id={principalId} />
}

function ServicePrincipalEditor({ id }: { id: string }) {
  const { api, profile } = useAuth()
  const { locale } = useLocale()
  const t = servicePrincipalCopy[locale]
  const errorText = useRef(t.error)
  errorText.current = t.error
  const [record, setRecord] = useState<ServicePrincipal | null>(null)
  const [name, setName] = useState('')
  const [active, setActive] = useState(true)
  const [grants, setGrants] = useState<RecordingServicePermission[]>([])
  const [credentials, setCredentials] = useState<ServiceCredentialPage | null>(null)
  const [page, setPage] = useState(1)
  const [reload, setReload] = useState(0)
  const [credentialReload, setCredentialReload] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [secret, setSecret] = useState<string | null>(null)
  const [uncertain, setUncertain] = useState(false)
  const canRead = hasPermission(profile, 'iam:service-principals:read')
  const canWrite = hasPermission(profile, 'iam:service-principals:write')
  const canIssue = hasPermission(profile, 'iam:service-principals:credentials')
  useEffect(() => {
    if (!canRead) return
    const controller = new AbortController()
    setRecord(null); setError(null)
    void api.getServicePrincipal(id, controller.signal).then(value => { if (!controller.signal.aborted) { setRecord(value); setName(value.name); setActive(value.active); setGrants(value.permissions) } }).catch(() => { if (!controller.signal.aborted) setError(errorText.current) })
    return () => controller.abort()
  }, [api, id, canRead, reload])
  useEffect(() => {
    if (!canRead) return
    const controller = new AbortController()
    setCredentials(null)
    void api.listServiceCredentials(id, page, controller.signal).then(value => { if (!controller.signal.aborted) setCredentials(value) }).catch(() => { if (!controller.signal.aborted) setError(errorText.current) })
    return () => controller.abort()
  }, [api, id, canRead, page, credentialReload])
  const dirty = record && (name.trim() !== record.name || active !== record.active || [...grants].sort().join() !== [...record.permissions].sort().join())
  const { dialog, confirmDiscard } = useUnsavedChanges(Boolean(secret || dirty))

  async function save() {
    if (!canWrite || !record || busy || !name.trim()) return
    setBusy(true); setError(null); setMessage(null)
    try { await api.updateServicePrincipal(id, { name: name.trim(), active, permissions: grants }); setReload(value => value + 1); setMessage(t.updated) }
    catch { setError(t.error) }
    finally { setBusy(false) }
  }
  async function issue() {
    if (!canIssue || busy || uncertain) return
    setBusy(true); setError(null)
    try { const value = await api.createServiceCredential(id); setSecret(value.client_secret) }
    catch (cause) {
      const rejected = cause instanceof ApiError && [400, 401, 403, 404, 409, 422, 429].includes(cause.status)
      setUncertain(!rejected); setError(rejected ? t.error : t.uncertain)
    }
    finally { setBusy(false); setCredentialReload(value => value + 1) }
  }
  async function revoke(credentialId: string) {
    if (!canIssue || busy) return
    setBusy(true); setError(null)
    try { await api.revokeServiceCredential(id, credentialId) }
    catch { setError(t.error) }
    finally { setBusy(false); setCredentialReload(value => value + 1) }
  }
  const date = (value?: string) => value ? new Date(value).toLocaleString(locale) : t.never
  if (!canRead) return <p role="alert">{t.noAccess}</p>
  return <section className="page-stack service-principal-page">
    <header className="editor-page-header"><Link className="hhc-button hhc-button--ghost hhc-button--md" to="/service-principals">{t.back}</Link><div className="editor-title-group"><h1>{record?.name ?? t.title}</h1></div>{canWrite ? <AlertDialog trigger={<Button isDisabled={busy || !dirty || !name.trim()}>{t.save}</Button>} title={t.confirmSave} description={t.saveHint} confirmLabel={t.save} cancelLabel={t.cancel} onConfirm={save} /> : null}</header>
    {error ? <div className="error-notice" role="alert">{error}<Button variant="outline" onPress={() => confirmDiscard(() => { setError(null); setCredentialReload(value => value + 1); setReload(value => value + 1) })}>{t.retry}</Button></div> : null}
    {message ? <p className="notice" role="status">{message}</p> : null}
    {!record ? <p>{error ? t.error : t.loading}</p> : <>
      <section className="permission-group-card"><h2>{t.title}</h2><TextField isRequired maxLength={120} isDisabled={!canWrite || busy} value={name} onChange={setName}><Label>{t.name}</Label><Input /></TextField><label className="member-checkbox"><input type="checkbox" checked={active} disabled={!canWrite || busy} onChange={event => setActive(event.target.checked)} />{t.active}</label><p className="field-help">{t.disableHint}</p><dl className="data-request-facts"><div><dt>Client ID</dt><dd className="audit-identifier">{record.client_id}</dd></div><div><dt>ID</dt><dd className="audit-identifier">{record.id}</dd></div></dl></section>
      <PermissionFields value={grants} onChange={setGrants} profile={profile} disabled={!canWrite || busy} labels={t} />
      <section className="permission-group-card"><div className="list-toolbar"><h2>{t.credentials}</h2>{canIssue ? <AlertDialog trigger={<Button isDisabled={busy || uncertain || !record.active}>{t.issue}</Button>} title={t.issue} description={t.issueHint} confirmLabel={t.confirmIssue} cancelLabel={t.cancel} onConfirm={issue} /> : null}</div><p>{t.rotateHint}</p>
        <DataTableFrame footer={<PaginationBar countLabel="" page={page} totalPages={page + (credentials?.has_more ? 1 : 0)} onPageChange={setPage} labels={{ previous: t.previous, next: t.next }} />}><table className="data-table" aria-busy={!credentials}><thead><tr><th data-sort-excluded="configuration-matrix">ID</th><th data-sort-excluded="configuration-matrix">{t.status}</th><th data-sort-excluded="configuration-matrix">{t.expires}</th><th data-sort-excluded="configuration-matrix">{t.used}</th><th data-sort-excluded="action">{t.revoke}</th></tr></thead><tbody>{credentials?.credentials.map(item => <tr key={item.id}><td className="audit-identifier">{item.id}</td><td>{item.revoked_at ? t.revoked : Date.parse(item.expires_at) <= Date.now() ? t.expired : t.active}</td><td>{date(item.expires_at)}</td><td>{date(item.last_used_at)}</td><td>{canIssue && !item.revoked_at ? <AlertDialog trigger={<Button size="sm" variant="outline" isDisabled={busy}>{t.revoke}</Button>} title={t.revoke} description={t.revokeHint} confirmLabel={t.confirmRevoke} cancelLabel={t.cancel} confirmVariant="danger" onConfirm={() => revoke(item.id)} /> : null}</td></tr>)}{!credentials?.credentials.length ? <tr><td colSpan={5}>{credentials ? t.emptyCredentials : t.loading}</td></tr> : null}</tbody></table></DataTableFrame>
      </section>
      <section className="permission-group-card"><h2>{t.login}</h2><p>{t.loginHint}</p><pre className="audit-identifier">{`hhc auth login --service-principal --client-id ${record.client_id} --profile church-uploader`}</pre><pre className="audit-identifier">hhc auth status --profile church-uploader --json --no-input</pre></section>
    </>}
    {dialog}
    <Dialog isOpen={secret !== null} onOpenChange={open => { if (!open) setSecret(null) }} title={t.secret} closeLabel={t.cancel}><div className="modal-form-grid"><p>{t.secretHint}</p><TextField isReadOnly value={secret ?? ''}><Label>{t.secret}</Label><Input autoComplete="off" spellCheck={false} data-sentry-mask /></TextField><Button onPress={() => setSecret(null)}>{t.saved}</Button></div></Dialog>
  </section>
}

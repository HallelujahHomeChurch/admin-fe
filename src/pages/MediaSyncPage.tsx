import { Button, DataTableFrame, Field, Form, Input, Label, Modal, Select, TextField, useToast } from '@hallelujahhomechurch/ui'
import { Link2Off, Pencil, Plus, ShieldPlus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAuth } from '../auth/auth-context'
import { readRuntimeConfig } from '../auth/runtime-config'
import { MediaSyncApi, MediaSyncApiError, type MediaSyncAclSubjectPage, type MediaSyncManagedCollection, type MediaSyncSubjectType } from '../lib/media-sync-api'
import { useLocale, type AdminMessages } from '../preferences/locale-context'

type DialogState = { kind: 'create' } | { kind: 'rename' | 'delete' | 'unbind' | 'acl' | 'binding'; item: MediaSyncManagedCollection } | null

export function MediaSyncPage() {
  const { accessToken, api } = useAuth()
  const { messages } = useLocale()
  const toast = useToast()
  const mediaApi = useMemo(() => new MediaSyncApi({
    baseUrl: '/api',
    accountApiBaseUrl: readRuntimeConfig().accountApiBaseUrl,
    getAccessToken: () => accessToken,
    refreshAccessToken: () => api.refreshAccessToken(),
  }), [accessToken, api])
  const [collections, setCollections] = useState<MediaSyncManagedCollection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [name, setName] = useState('')
  const [subjectType, setSubjectType] = useState<MediaSyncSubjectType>('user')
  const [subjectQuery, setSubjectQuery] = useState('')
  const [subjects, setSubjects] = useState<MediaSyncAclSubjectPage['subjects']>([])
  const [bindingCode, setBindingCode] = useState<{ command: string; expiresAt: string } | null>(null)

  const load = useCallback(async (errorTarget: 'page' | 'dialog' = 'page') => {
    setLoading(true)
    if (errorTarget === 'page') setError(null)
    else setDialogError(null)
    try {
      const nextCollections: MediaSyncManagedCollection[] = []
      const cursors = new Set<string>()
      let cursor: string | undefined
      do {
        const result = await mediaApi.listCollections({ ...(cursor ? { cursor } : {}), limit: 100 })
        nextCollections.push(...result.collections)
        if (!result.hasMore) break
        if (!result.cursor || cursors.has(result.cursor)) throw new Error('invalid_collection_cursor')
        cursors.add(result.cursor)
        cursor = result.cursor
      } while (cursor)
      setCollections(nextCollections)
      return true
    } catch {
      if (errorTarget === 'page') setError(messages.loadMediaSyncError)
      else setDialogError(messages.loadMediaSyncError)
      return false
    } finally {
      setLoading(false)
    }
  }, [mediaApi, messages.loadMediaSyncError])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (dialog?.kind !== 'acl') return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void mediaApi.searchAclSubjects({ subjectType, query: subjectQuery.trim(), page: 1, perPage: 20 }, controller.signal)
        .then((result) => setSubjects(result.subjects))
        .catch(() => setSubjects([]))
    }, 200)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [dialog?.kind, mediaApi, subjectQuery, subjectType])

  function newKey() { return crypto.randomUUID() }
  function closeDialog() { setDialog(null); setName(''); setSubjectQuery(''); setSubjects([]); setBindingCode(null); setDialogError(null) }
  async function mutate(operation: () => Promise<unknown>) {
    setDialogError(null)
    try {
      await operation()
      if (await load('dialog')) closeDialog()
    } catch (cause) {
      if (cause instanceof MediaSyncApiError && cause.code === 'binding_code_already_issued') {
        setDialogError(messages.bindingCodeAlreadyIssued)
      } else setDialogError(messages.saveMediaSyncError)
    }
  }
  async function issueCode(item: MediaSyncManagedCollection) {
    setDialogError(null)
    try {
      setBindingCode(await mediaApi.createBindingCode(item.collection.id, newKey()))
    } catch (cause) {
      if (cause instanceof MediaSyncApiError && cause.code === 'binding_code_already_issued') setDialogError(messages.bindingCodeAlreadyIssued)
      else setDialogError(messages.saveMediaSyncError)
    }
  }

  return <section className="page-stack cms-list-page">
    <h1>{messages.mediaSync}</h1>
    <div className="list-toolbar"><span /><Button onPress={() => setDialog({ kind: 'create' })}><Plus size={17} aria-hidden="true" />{messages.createMediaCollection}</Button></div>
    {error ? <div className="error-notice" role="alert"><span>{error}</span><Button variant="outline" size="sm" onPress={() => void load()}>{messages.retry}</Button></div> : null}
    <DataTableFrame className="cms-list-frame"><table className="data-table" aria-busy={loading}><thead><tr><th>{messages.mediaCollectionName}</th><th>{messages.mediaSyncBinding}</th><th className="data-table-actions"><span className="sr-only">{messages.mediaSyncActions}</span></th></tr></thead><tbody>
      {collections.map((item) => <tr key={item.collection.id}><td data-column-kind="primary"><strong>{item.collection.name}</strong><small>{item.acls.filter((acl) => !acl.revokedAt).length} {messages.mediaSyncAclEntries}</small></td><td>{item.binding ? item.binding.groupDisplayName : messages.mediaSyncUnbound}</td><td className="data-table-actions"><div className="page-actions">
        <Button aria-label={`${messages.rename} ${item.collection.name}`} size="sm" variant="ghost" onPress={() => { setName(item.collection.name); setDialog({ kind: 'rename', item }) }}><Pencil size={16} aria-hidden="true" /></Button>
        <Button aria-label={`${messages.manageMediaSyncAcl} ${item.collection.name}`} size="sm" variant="ghost" onPress={() => setDialog({ kind: 'acl', item })}><ShieldPlus size={16} aria-hidden="true" /></Button>
        <Button aria-label={`${messages.issueBindingCode} ${item.collection.name}`} size="sm" variant="ghost" onPress={() => setDialog({ kind: 'binding', item })}>{messages.issueBindingCode}</Button>
        {item.binding ? <Button aria-label={`${messages.unbindMediaSync} ${item.collection.name}`} size="sm" variant="ghost" onPress={() => setDialog({ kind: 'unbind', item })}><Link2Off size={16} aria-hidden="true" /></Button> : null}
        <Button aria-label={`${messages.delete} ${item.collection.name}`} size="sm" variant="ghost" onPress={() => setDialog({ kind: 'delete', item })}><Trash2 size={16} aria-hidden="true" /></Button>
      </div></td></tr>)}
    </tbody></table></DataTableFrame>
    <MediaSyncDialog dialog={dialog} dialogError={dialogError} name={name} setName={setName} close={closeDialog} messages={messages} subjectType={subjectType} setSubjectType={setSubjectType} subjectQuery={subjectQuery} setSubjectQuery={setSubjectQuery} subjects={subjects} bindingCode={bindingCode} onCreate={() => mutate(() => mediaApi.createCollection(name.trim(), newKey()))} onRename={(item) => mutate(() => mediaApi.renameCollection(item.collection.id, name.trim(), newKey()))} onDelete={(item) => mutate(() => mediaApi.deleteCollection(item.collection.id, newKey()))} onUnbind={(item) => mutate(() => mediaApi.unbind(item.collection.id, newKey()))} onAddAcl={(item, subject) => mutate(() => mediaApi.addAcl(item.collection.id, { subjectType: subject.type, subjectId: subject.id }, newKey()))} onRevokeAcl={(item, aclId) => mutate(() => mediaApi.revokeAcl(item.collection.id, aclId, newKey()))} onIssueCode={issueCode} onRefreshStatus={() => void load('dialog').then((loaded) => { if (loaded) closeDialog() })} onCopy={(value) => void navigator.clipboard?.writeText(value).then(() => toast.add({ message: messages.bindingCodeCopied, tone: 'success' }))} />
  </section>
}

type MediaSyncDialogProps = {
  dialog: DialogState
  dialogError: string | null
  name: string
  setName: (value: string) => void
  close: () => void
  messages: AdminMessages
  subjectType: MediaSyncSubjectType
  setSubjectType: (value: MediaSyncSubjectType) => void
  subjectQuery: string
  setSubjectQuery: (value: string) => void
  subjects: MediaSyncAclSubjectPage['subjects']
  bindingCode: { command: string; expiresAt: string } | null
  onCreate: () => void
  onRename: (item: MediaSyncManagedCollection) => void
  onDelete: (item: MediaSyncManagedCollection) => void
  onUnbind: (item: MediaSyncManagedCollection) => void
  onAddAcl: (item: MediaSyncManagedCollection, subject: MediaSyncAclSubjectPage['subjects'][number]) => void
  onRevokeAcl: (item: MediaSyncManagedCollection, aclId: string) => void
  onIssueCode: (item: MediaSyncManagedCollection) => void
  onRefreshStatus: () => void
  onCopy: (value: string) => void
}

function MediaSyncDialog({ dialog, dialogError, name, setName, close, messages, subjectType, setSubjectType, subjectQuery, setSubjectQuery, subjects, bindingCode, onCreate, onRename, onDelete, onUnbind, onAddAcl, onRevokeAcl, onIssueCode, onRefreshStatus, onCopy }: MediaSyncDialogProps) {
  if (!dialog) return null
  const item = dialog.kind === 'create' ? undefined : dialog.item
  const title = dialog.kind === 'create' ? messages.createMediaCollection : dialog.kind === 'rename' ? messages.renameMediaCollection : dialog.kind === 'acl' ? messages.manageMediaSyncAcl : dialog.kind === 'binding' ? messages.issueBindingCode : dialog.kind === 'unbind' ? messages.unbindMediaSync : messages.deleteMediaCollection
  return <Modal isOpen onOpenChange={(open) => { if (!open) close() }}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog"><Modal.Header><Modal.Heading>{title}</Modal.Heading></Modal.Header><Modal.Body className="modal-form-grid">
    {dialogError ? <p className="form-error" role="alert">{dialogError}</p> : null}
    {dialog.kind === 'create' || dialog.kind === 'rename' ? <Form onSubmit={(event) => { event.preventDefault(); if (!name.trim()) return; if (dialog.kind === 'create') onCreate(); else onRename(item!) }}><TextField isRequired value={name} onChange={setName}><Label>{messages.mediaCollectionName}</Label><Input autoFocus maxLength={120} /></TextField><Modal.Footer className="modal-actions"><Button variant="ghost" onPress={close}>{messages.cancel}</Button><Button type="submit">{messages.save}</Button></Modal.Footer></Form> : null}
    {dialog.kind === 'delete' || dialog.kind === 'unbind' ? <><p>{dialog.kind === 'delete' ? messages.deleteMediaCollection : messages.unbindMediaSyncDescription}</p><Modal.Footer className="modal-actions"><Button variant="ghost" onPress={close}>{messages.cancel}</Button><Button variant="danger" onPress={() => dialog.kind === 'delete' ? onDelete(item!) : onUnbind(item!)}>{dialog.kind === 'delete' ? messages.delete : messages.unbindMediaSync}</Button></Modal.Footer></> : null}
    {dialog.kind === 'acl' ? <><Select label={messages.mediaSyncSubjectType} items={[{ id: 'user', label: messages.mediaSyncUsers }, { id: 'role', label: messages.mediaSyncRoles }]} selectedKey={subjectType} onSelectionChange={(key) => setSubjectType(key as MediaSyncSubjectType)} /><Field label={messages.search} value={subjectQuery} onChange={setSubjectQuery} />{subjects.map((subject) => <Button key={`${subject.type}:${subject.id}`} variant="outline" onPress={() => onAddAcl(item!, subject)}>{subject.displayName}</Button>)}<section><h2>{messages.mediaSyncAcl}</h2>{item!.acls.filter((acl) => !acl.revokedAt).map((acl) => <div key={acl.id}><span>{acl.subjectType}: {acl.subjectId}</span><Button variant="ghost" onPress={() => onRevokeAcl(item!, acl.id)}>{messages.revoke}</Button></div>)}</section></> : null}
    {dialog.kind === 'binding' ? bindingCode ? <><Field isReadOnly label={messages.bindingCodeCommand} value={bindingCode.command} /><p>{messages.bindingCodeExpiresAt}: {bindingCode.expiresAt}</p><Button onPress={() => onCopy(bindingCode.command)}>{messages.copyBindingCode}</Button><Button variant="outline" onPress={onRefreshStatus}>{messages.refreshBindingStatus}</Button></> : <><p>{messages.bindingCodeDescription}</p><Button onPress={() => onIssueCode(item!)}>{messages.issueBindingCode}</Button></> : null}
  </Modal.Body></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
}

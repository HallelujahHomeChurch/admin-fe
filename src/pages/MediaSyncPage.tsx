import {
  AlertDialog,
  Button,
  DataTableFrame,
  Field,
  Form,
  Input,
  Label,
  Modal,
  Select,
  StatusBadge,
  TextField,
  useToast,
} from '@hallelujahhomechurch/ui'
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { readRuntimeConfig } from '../auth/runtime-config'
import {
  MediaSyncApi,
  MediaSyncApiError,
  type MediaSyncAclSubjectPage,
  type MediaSyncManagedCollection,
  type MediaSyncSubjectType,
} from '../lib/media-sync-api'
import { roleLabel } from '../lib/rbac-catalog'
import { useLocale, type AdminMessages } from '../preferences/locale-context'

type DialogState =
  | { kind: 'create' }
  | { kind: 'rename' | 'binding'; item: MediaSyncManagedCollection }
  | null

export function MediaSyncPage() {
  const { accessToken, api } = useAuth()
  const { messages } = useLocale()
  const { collectionId } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const toast = useToast()
  const mediaApi = useMemo(
    () =>
      new MediaSyncApi({
        baseUrl: '/api',
        accountApiBaseUrl: readRuntimeConfig().accountApiBaseUrl,
        getAccessToken: () => accessToken,
        refreshAccessToken: () => api.refreshAccessToken(),
      }),
    [accessToken, api],
  )
  const [collections, setCollections] = useState<MediaSyncManagedCollection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [name, setName] = useState('')
  const [subjectType, setSubjectType] = useState<MediaSyncSubjectType>('user')
  const [subjectQuery, setSubjectQuery] = useState('')
  const [subjects, setSubjects] = useState<MediaSyncAclSubjectPage['subjects']>([])
  const [bindingCode, setBindingCode] = useState<{ command: string; expiresAt: string } | null>(null)
  const [issuingCode, setIssuingCode] = useState(false)

  const load = useCallback(
    async (errorTarget: 'page' | 'action' = 'page') => {
      setLoading(true)
      if (errorTarget === 'page') setError(null)
      else setActionError(null)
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
        else setActionError(messages.loadMediaSyncError)
        return false
      } finally {
        setLoading(false)
      }
    },
    [mediaApi, messages.loadMediaSyncError],
  )

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!collectionId || !subjectQuery.trim()) {
      setSubjects([])
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void mediaApi
        .searchAclSubjects(
          { subjectType, query: subjectQuery.trim(), page: 1, perPage: 20 },
          controller.signal,
        )
        .then((result) => setSubjects(result.subjects))
        .catch(() => setSubjects([]))
    }, 200)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [collectionId, mediaApi, subjectQuery, subjectType])

  function newKey() {
    return crypto.randomUUID()
  }

  function closeDialog() {
    setDialog(null)
    setName('')
    setBindingCode(null)
    setActionError(null)
  }

  async function mutate(
    operation: () => Promise<unknown>,
    options: { closeDialog?: boolean; after?: () => void } = {},
  ) {
    setActionError(null)
    try {
      await operation()
      if (await load('action')) {
        if (options.closeDialog !== false) closeDialog()
        options.after?.()
      }
    } catch (cause) {
      if (cause instanceof MediaSyncApiError && cause.code === 'binding_code_already_issued') {
        setActionError(messages.bindingCodeAlreadyIssued)
      } else {
        setActionError(messages.saveMediaSyncError)
      }
    }
  }

  async function issueCode(item: MediaSyncManagedCollection) {
    if (issuingCode) return
    setActionError(null)
    setIssuingCode(true)
    try {
      setBindingCode(await mediaApi.createBindingCode(item.collection.id, newKey()))
      await load('action')
    } catch (cause) {
      if (cause instanceof MediaSyncApiError && cause.code === 'binding_code_already_issued') {
        setActionError(messages.bindingCodeAlreadyIssued)
      } else {
        setActionError(messages.saveMediaSyncError)
      }
    } finally {
      setIssuingCode(false)
    }
  }

  const selected = collectionId
    ? collections.find((item) => item.collection.id === collectionId) ?? null
    : null
  const query = searchParams.get('q')?.trim().toLocaleLowerCase() ?? ''
  const filteredCollections = query
    ? collections.filter((item) =>
        `${item.collection.name} ${item.binding?.groupDisplayName ?? ''}`
          .toLocaleLowerCase()
          .includes(query),
      )
    : collections

  useEffect(() => {
    if (!selected?.pendingBinding || selected.binding) return
    const timer = window.setInterval(() => void load('action'), 10_000)
    return () => window.clearInterval(timer)
  }, [load, selected])

  const content = collectionId ? (
    <MediaSyncDetail
      actionError={actionError}
      error={error}
      item={selected}
      loading={loading}
      messages={messages}
      subjectQuery={subjectQuery}
      subjectType={subjectType}
      subjects={subjects}
      onAddAcl={(item, subject) =>
        void mutate(
          () =>
            mediaApi.addAcl(
              item.collection.id,
              { subjectType: subject.type, subjectId: subject.id },
              newKey(),
            ),
          { closeDialog: false },
        )
      }
      onDelete={(item) =>
        void mutate(() => mediaApi.deleteCollection(item.collection.id, newKey()), {
          closeDialog: false,
          after: () => navigate('/media-sync'),
        })
      }
      onIssueCode={(item) => setDialog({ kind: 'binding', item })}
      onRename={(item) => {
        setName(item.collection.name)
        setDialog({ kind: 'rename', item })
      }}
      onRevokeAcl={(item, aclId) =>
        void mutate(() => mediaApi.revokeAcl(item.collection.id, aclId, newKey()), {
          closeDialog: false,
        })
      }
      onRetry={() => void load()}
      onSubjectQuery={setSubjectQuery}
      onSubjectType={setSubjectType}
      onUnbind={(item) =>
        void mutate(() => mediaApi.unbind(item.collection.id, newKey()), { closeDialog: false })
      }
    />
  ) : (
    <MediaSyncList
      collections={collections}
      error={error}
      filteredCollections={filteredCollections}
      loading={loading}
      messages={messages}
      onCreate={() => setDialog({ kind: 'create' })}
      onManage={(item) => navigate(`/media-sync/${encodeURIComponent(item.collection.id)}`)}
      onRetry={() => void load()}
    />
  )

  return (
    <>
      {content}
      <MediaSyncDialog
        actionError={actionError}
        bindingCode={bindingCode}
        dialog={dialog}
        issuingCode={issuingCode}
        messages={messages}
        name={name}
        onClose={closeDialog}
        onCopy={(value) =>
          void navigator.clipboard
            ?.writeText(value)
            .then(() => toast.add({ message: messages.bindingCodeCopied, tone: 'success' }))
        }
        onCreate={() => void mutate(() => mediaApi.createCollection(name.trim(), newKey()))}
        onIssueCode={(item) => void issueCode(item)}
        onRename={(item) =>
          void mutate(() => mediaApi.renameCollection(item.collection.id, name.trim(), newKey()))
        }
        onSetName={setName}
      />
    </>
  )
}

function MediaSyncList({
  collections,
  error,
  filteredCollections,
  loading,
  messages,
  onCreate,
  onManage,
  onRetry,
}: {
  collections: MediaSyncManagedCollection[]
  error: string | null
  filteredCollections: MediaSyncManagedCollection[]
  loading: boolean
  messages: AdminMessages
  onCreate: () => void
  onManage: (item: MediaSyncManagedCollection) => void
  onRetry: () => void
}) {
  return (
    <section className="page-stack cms-list-page">
      <h1 className="sr-only">{messages.mediaSync}</h1>
      <div className="list-toolbar">
        <p className="media-sync-intro">{messages.mediaSyncDescription}</p>
        {loading || collections.length ? (
          <Button onPress={onCreate}>
            <Plus size={17} aria-hidden="true" />
            {messages.createMediaCollection}
          </Button>
        ) : null}
      </div>
      {error ? (
        <div className="error-notice" role="alert">
          <span>{error}</span>
          <Button variant="outline" size="sm" onPress={onRetry}>
            {messages.retry}
          </Button>
        </div>
      ) : null}
      {error ? null : !loading && collections.length === 0 ? (
        <section className="media-sync-empty">
          <h2>{messages.noMediaCollections}</h2>
          <p>{messages.noMediaCollectionsDescription}</p>
          <Button onPress={onCreate}>
            <Plus size={17} aria-hidden="true" />
            {messages.createFirstMediaCollection}
          </Button>
        </section>
      ) : (
        <DataTableFrame
          className="cms-list-frame"
          footer={
            <div className="table-static-footer">
              {filteredCollections.length} {messages.mediaSyncCollections}
            </div>
          }
        >
          <table className="data-table" aria-busy={loading}>
            <thead>
              <tr>
                <th data-column-kind="primary">{messages.mediaCollectionName}</th>
                <th>{messages.mediaSyncStatus}</th>
                <th>{messages.mediaSyncGroupName}</th>
                <th>{messages.mediaSyncAcl}</th>
                <th>{messages.mediaSyncUpdated}</th>
                <th className="data-table-actions">
                  <span className="sr-only">{messages.mediaSyncActions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredCollections.map((item) => {
                const activeAclCount = item.acls.filter((acl) => !acl.revokedAt).length
                const pending = !item.binding && Boolean(item.pendingBinding)
                return (
                  <tr key={item.collection.id}>
                    <td data-column-kind="primary">
                      <strong>{item.collection.name}</strong>
                    </td>
                    <td>
                      <div className="media-sync-table-status">
                        <StatusBadge tone={item.binding ? 'success' : pending ? 'warning' : 'neutral'}>
                          {item.binding
                            ? messages.mediaSyncBound
                            : pending
                              ? messages.mediaSyncPending
                              : messages.mediaSyncUnbound}
                        </StatusBadge>
                      </div>
                    </td>
                    <td>{item.binding?.groupDisplayName ?? ''}</td>
                    <td>
                      {activeAclCount} {messages.mediaSyncAclEntries}
                    </td>
                    <td>{item.collection.updatedAt.slice(0, 10)}</td>
                    <td className="data-table-actions">
                      <Button
                        aria-label={`${messages.manageMediaCollection} ${item.collection.name}`}
                        size="sm"
                        variant="ghost"
                        onPress={() => onManage(item)}
                      >
                        {messages.manageMediaCollection}
                      </Button>
                    </td>
                  </tr>
                )
              })}
              {!loading && filteredCollections.length === 0 ? (
                <tr>
                  <td className="empty-table-cell" colSpan={6}>
                    {messages.noMatchingMediaCollections}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </DataTableFrame>
      )}
    </section>
  )
}

type MediaSyncDetailProps = {
  actionError: string | null
  error: string | null
  item: MediaSyncManagedCollection | null
  loading: boolean
  messages: AdminMessages
  subjectQuery: string
  subjectType: MediaSyncSubjectType
  subjects: MediaSyncAclSubjectPage['subjects']
  onAddAcl: (item: MediaSyncManagedCollection, subject: MediaSyncAclSubjectPage['subjects'][number]) => void
  onDelete: (item: MediaSyncManagedCollection) => void
  onIssueCode: (item: MediaSyncManagedCollection) => void
  onRename: (item: MediaSyncManagedCollection) => void
  onRevokeAcl: (item: MediaSyncManagedCollection, aclId: string) => void
  onRetry: () => void
  onSubjectQuery: (value: string) => void
  onSubjectType: (value: MediaSyncSubjectType) => void
  onUnbind: (item: MediaSyncManagedCollection) => void
}

function MediaSyncDetail({
  actionError,
  error,
  item,
  loading,
  messages,
  subjectQuery,
  subjectType,
  subjects,
  onAddAcl,
  onDelete,
  onIssueCode,
  onRename,
  onRevokeAcl,
  onRetry,
  onSubjectQuery,
  onSubjectType,
  onUnbind,
}: MediaSyncDetailProps) {
  if (loading && !item) return <section className="page-stack" aria-busy="true" />
  if (error && !item) {
    return (
      <section className="page-stack">
        <div className="error-notice" role="alert">
          <span>{error}</span>
          <Button size="sm" variant="outline" onPress={onRetry}>
            {messages.retry}
          </Button>
        </div>
      </section>
    )
  }
  if (!item) {
    return (
      <section className="page-stack">
        <div className="error-notice" role="alert">
          <span>{messages.mediaCollectionNotFound}</span>
          <Link className="hhc-button hhc-button--outline hhc-button--sm" to="/media-sync">
            {messages.back}
          </Link>
        </div>
      </section>
    )
  }

  const activeAcls = item.acls.filter((acl) => !acl.revokedAt)
  const pending = !item.binding && Boolean(item.pendingBinding)

  return (
    <section className="page-stack media-sync-detail">
      <header className="editor-page-header">
        <Link
          aria-label={messages.back}
          className="hhc-button hhc-button--ghost hhc-button--md mobile-icon-action"
          to="/media-sync"
        >
          <ArrowLeft size={17} aria-hidden="true" />
          <span className="mobile-action-label">{messages.back}</span>
        </Link>
        <div className="editor-title-group">
          <h1>{item.collection.name}</h1>
          <StatusBadge tone={item.binding ? 'success' : pending ? 'warning' : 'neutral'}>
            {item.binding
              ? messages.mediaSyncBound
              : pending
                ? messages.mediaSyncPending
                : messages.mediaSyncUnbound}
          </StatusBadge>
        </div>
        <Button className="mobile-icon-action" variant="outline" onPress={() => onRename(item)}>
          <Pencil size={16} aria-hidden="true" />
          <span className="mobile-action-label">{messages.rename}</span>
        </Button>
      </header>
      <p className="media-sync-intro">{messages.mediaSyncDescription}</p>
      {actionError ? (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      ) : null}
      <div className="media-sync-detail-grid">
        <section className="media-sync-card">
          <header>
            <div>
              <h2>{messages.mediaSyncBinding}</h2>
              <p>{messages.mediaSyncBindingHelp}</p>
            </div>
          </header>
          {item.binding ? (
            <>
              <dl className="detail-list">
                <div>
                  <dt>{messages.mediaSyncCurrentGroup}</dt>
                  <dd>{item.binding.groupDisplayName}</dd>
                </div>
                <div>
                  <dt>{messages.mediaSyncBoundAt}</dt>
                  <dd>{new Date(item.binding.boundAt).toLocaleString()}</dd>
                </div>
              </dl>
              <AlertDialog
                cancelLabel={messages.cancel}
                confirmLabel={messages.unbindMediaSync}
                confirmVariant="danger"
                description={messages.unbindMediaSyncDescription}
                title={messages.unbindMediaSync}
                trigger={<Button variant="outline">{messages.unbindMediaSync}</Button>}
                onConfirm={() => onUnbind(item)}
              />
            </>
          ) : item.pendingBinding ? (
            <div className="media-sync-empty-state media-sync-pending-state">
              <p>{messages.mediaSyncPendingDescription}</p>
              <dl className="detail-list">
                <div>
                  <dt>{messages.bindingCodeExpiresAt}</dt>
                  <dd>{item.pendingBinding.expiresAt}</dd>
                </div>
              </dl>
              <Button variant="outline" onPress={() => onIssueCode(item)}>
                {messages.reissueBindingCode}
              </Button>
            </div>
          ) : (
            <div className="media-sync-empty-state">
              <p>{messages.bindingCodeDescription}</p>
              <Button onPress={() => onIssueCode(item)}>{messages.issueBindingCode}</Button>
            </div>
          )}
        </section>

        <section className="media-sync-card">
          <header>
            <div>
              <h2>{messages.mediaSyncAcl}</h2>
              <p>{messages.mediaSyncAclHelp}</p>
            </div>
            <strong>{activeAcls.length}</strong>
          </header>
          <div className="media-sync-acl-search">
            <Select
              items={[
                { id: 'user', label: messages.mediaSyncUsers },
                { id: 'role', label: messages.mediaSyncRoles },
              ]}
              label={messages.mediaSyncSubjectType}
              selectedKey={subjectType}
              onSelectionChange={(key) => onSubjectType(key as MediaSyncSubjectType)}
            />
            <Field
              label={messages.mediaSyncSearchSubjects}
              value={subjectQuery}
              onChange={onSubjectQuery}
            />
          </div>
          {subjects.length ? (
            <div className="media-sync-subject-results">
              {subjects.map((subject) => {
                const exists = activeAcls.some(
                  (acl) => acl.subjectType === subject.type && acl.subjectId === subject.id,
                )
                return (
                  <Button
                    isDisabled={exists}
                    key={`${subject.type}:${subject.id}`}
                    variant="outline"
                    onPress={() => onAddAcl(item, subject)}
                  >
                    {subject.displayName}
                  </Button>
                )
              })}
            </div>
          ) : null}
          {activeAcls.length ? (
            <ul className="media-sync-acl-list">
              {activeAcls.map((acl) => (
                <li key={acl.id}>
                  <span>
                    <small>
                      {acl.subjectType === 'role' ? messages.mediaSyncRoles : messages.mediaSyncUsers}
                    </small>
                    <strong>
                      {acl.subjectType === 'role'
                        ? roleLabel(messages, acl.subjectId)
                        : acl.subjectId}
                    </strong>
                  </span>
                  <Button size="sm" variant="ghost" onPress={() => onRevokeAcl(item, acl.id)}>
                    {messages.revoke}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="media-sync-empty-state">{messages.mediaSyncNoAcl}</p>
          )}
        </section>
      </div>

      <section className="media-sync-danger">
        <div>
          <h2>{messages.dangerZone}</h2>
          <p>{messages.deleteMediaCollectionDescription}</p>
        </div>
        <AlertDialog
          cancelLabel={messages.cancel}
          confirmLabel={messages.delete}
          confirmVariant="danger"
          description={messages.deleteMediaCollectionDescription}
          title={messages.deleteMediaCollection}
          trigger={
            <Button variant="danger">
              <Trash2 size={16} aria-hidden="true" />
              {messages.deleteMediaCollection}
            </Button>
          }
          onConfirm={() => onDelete(item)}
        />
      </section>
    </section>
  )
}

type MediaSyncDialogProps = {
  actionError: string | null
  bindingCode: { command: string; expiresAt: string } | null
  dialog: DialogState
  issuingCode: boolean
  messages: AdminMessages
  name: string
  onClose: () => void
  onCopy: (value: string) => void
  onCreate: () => void
  onIssueCode: (item: MediaSyncManagedCollection) => void
  onRename: (item: MediaSyncManagedCollection) => void
  onSetName: (value: string) => void
}

function MediaSyncDialog({
  actionError,
  bindingCode,
  dialog,
  issuingCode,
  messages,
  name,
  onClose,
  onCopy,
  onCreate,
  onIssueCode,
  onRename,
  onSetName,
}: MediaSyncDialogProps) {
  if (!dialog) return null
  const item = dialog.kind === 'create' ? undefined : dialog.item
  const title =
    dialog.kind === 'create'
      ? messages.createMediaCollection
      : dialog.kind === 'rename'
        ? messages.renameMediaCollection
        : item?.pendingBinding
          ? messages.reissueBindingCode
          : messages.issueBindingCode

  return (
    <Modal isOpen onOpenChange={(open) => !open && onClose()}>
      <Modal.Backdrop className="modal-backdrop">
        <Modal.Container className="modal-container" placement="center">
          <Modal.Dialog className="modal-dialog">
            <Modal.Header>
              <Modal.Heading>{title}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="modal-form-grid">
              {actionError ? (
                <p className="form-error" role="alert">
                  {actionError}
                </p>
              ) : null}
              {dialog.kind === 'create' || dialog.kind === 'rename' ? (
                <Form
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (!name.trim()) return
                    if (dialog.kind === 'create') onCreate()
                    else onRename(item!)
                  }}
                >
                  <TextField isRequired value={name} onChange={onSetName}>
                    <Label>{messages.mediaCollectionName}</Label>
                    <Input autoFocus maxLength={120} />
                  </TextField>
                  <Modal.Footer className="modal-actions">
                    <Button variant="ghost" onPress={onClose}>
                      {messages.cancel}
                    </Button>
                    <Button type="submit">{messages.save}</Button>
                  </Modal.Footer>
                </Form>
              ) : bindingCode ? (
                <>
                  <Field isReadOnly label={messages.bindingCodeCommand} value={bindingCode.command} />
                  <p>
                    {messages.bindingCodeExpiresAt}: {bindingCode.expiresAt}
                  </p>
                  <p className="media-sync-code-warning">{messages.bindingCodeOneTimeWarning}</p>
                  <div className="modal-actions">
                    <Button onPress={() => onCopy(bindingCode.command)}>
                      {messages.copyBindingCode}
                    </Button>
                    <Button variant="outline" onPress={onClose}>
                      {messages.close}
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p>
                    {item?.pendingBinding
                      ? messages.reissueBindingCodeDescription
                      : messages.bindingCodeDescription}
                  </p>
                  <Button isDisabled={issuingCode} onPress={() => onIssueCode(item!)}>
                    {item?.pendingBinding ? messages.reissueBindingCode : messages.issueBindingCode}
                  </Button>
                </>
              )}
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}

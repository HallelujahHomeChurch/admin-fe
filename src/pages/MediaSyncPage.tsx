import {
  AlertDialog,
  Button,
  Card,
  DataTableFrame,
  Field,
  Form,
  Input,
  Label,
  Modal,
  SearchableSelect,
  SortableColumnHeader,
  StatusBadge,
  TextField,
  useToast,
  type SearchableSelectItem,
} from '@hallelujahhomechurch/ui'
import { ArrowLeft, Pencil, Plus, Save, ShieldCheck, Trash2, User, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { readRuntimeConfig } from '../auth/runtime-config'
import {
  MediaSyncApi,
  MediaSyncApiError,
  type MediaSyncAclSubjectPage,
  type MediaSyncManagedCollection,
  type ManagedMediaCollection,
} from '../lib/media-sync-api'
import { useUnsavedChanges } from '../lib/use-unsaved-changes'
import { roleLabel } from '../lib/rbac-catalog'
import { nextSort, sortTableRows, type SortDirection } from '../lib/table-sort'
import { useLocale, type AdminMessages } from '../preferences/locale-context'
import { MediaLibrarySection } from './media-sync/MediaLibrarySection'
import { SyncStatus } from './media-sync/SyncStatus'
import { resolveAclSubjectLabels, subjectKey, type SubjectLabel } from './media-sync/acl-subject-labels'
import { BindingControls } from './media-sync/BindingControls'
import { MeetingBindings } from './media-sync/MeetingBindings'

type DialogState =
  | { kind: 'create' }
  | { kind: 'rename' | 'binding'; item: MediaSyncManagedCollection }
  | null

export function MediaSyncPage() {
  const { getAccessToken, refreshAccessToken } = useAuth()
  const { locale, messages } = useLocale()
  const { collectionId } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const toast = useToast()
  const mediaApi = useMemo(
    () =>
      new MediaSyncApi({
        baseUrl: '/api',
        accountApiBaseUrl: readRuntimeConfig().accountApiBaseUrl,
        getAccessToken,
        refreshAccessToken,
      }),
    [getAccessToken, refreshAccessToken],
  )
  const [collections, setCollections] = useState<MediaSyncManagedCollection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [name, setName] = useState('')
  const [nestedDirty, setNestedDirty] = useState<Record<string, boolean>>({})
  const reportDirty = useCallback((key: string, dirty: boolean) => setNestedDirty(current => current[key] === dirty ? current : {...current, [key]: dirty}), [])
  const dialogDirty = Boolean(dialog && dialog.kind !== 'binding' && name !== (dialog.kind === 'rename' ? dialog.item.collection.name : ''))
  const unsaved = useUnsavedChanges(dialogDirty || Object.values(nestedDirty).some(Boolean))
  const [subjectQuery, setSubjectQuery] = useState('')
  const [subjectSuggestions, setSubjectSuggestions] = useState<MediaSyncAclSubjectPage['subjects']>([])
  const [subjectLabels, setSubjectLabels] = useState<Record<string, SubjectLabel>>({})
  const [subjectSearchState, setSubjectSearchState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [subjectSearchOpen, setSubjectSearchOpen] = useState(false)
  const [subjectSearchRetry, setSubjectSearchRetry] = useState(0)
  const [bindingCode, setBindingCode] = useState<{ command: string; expiresAt: string } | null>(null)
  const [issuingCode, setIssuingCode] = useState(false)
  const [collectionWritePending, setCollectionWritePending] = useState(false)
  const collectionWriting = useRef(false)
  const collectionWriteIntent = useRef<{ signature: string; key: string } | null>(null)
  const dialogRevision = useRef(0)
  useEffect(() => {
    dialogRevision.current++
    collectionWriteIntent.current = null
    setNestedDirty({}); setDialog(null); setName('')
  }, [collectionId, mediaApi])
  const active = useRef(true)

  useLayoutEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])

  const load = useCallback(
    async (errorTarget: 'page' | 'action' = 'page') => {
      if (!active.current) return false
      setLoading(true)
      if (errorTarget === 'page') setError(null)
      else setActionError(null)
      try {
        const nextCollections = await mediaApi.listAllCollections()
        if (!active.current) return false
        setCollections(nextCollections)
        return true
      } catch {
        if (active.current) {
          if (errorTarget === 'page') setError(messages.loadMediaSyncError)
          else setActionError(messages.loadMediaSyncError)
        }
        return false
      } finally {
        if (active.current) setLoading(false)
      }
    },
    [mediaApi, messages.loadMediaSyncError],
  )

  useEffect(() => {
    void load()
  }, [load])

  function newKey() {
    return crypto.randomUUID()
  }

  function closeDialog() {
    dialogRevision.current++
    collectionWriteIntent.current = null
    setDialog(null)
    setName('')
    setBindingCode(null)
    setActionError(null)
  }

  function openDialog(next: Exclude<DialogState, null>) {
    dialogRevision.current++
    collectionWriteIntent.current = null
    setDialog(next)
  }

  async function saveCollection() {
    if (!dialog || dialog.kind === 'binding' || collectionWriting.current || !name.trim()) return
    const target = dialog
    const submittedName = name.trim()
    const signature = JSON.stringify([target.kind, target.kind === 'rename' ? target.item.collection.id : null, submittedName])
    if (collectionWriteIntent.current?.signature !== signature) collectionWriteIntent.current = { signature, key: newKey() }
    const key = collectionWriteIntent.current.key
    const revision = dialogRevision.current
    collectionWriting.current = true
    setCollectionWritePending(true)
    setActionError(null)
    try {
      if (target.kind === 'create') await mediaApi.createCollection(submittedName, key)
      else await mediaApi.renameCollection(target.item.collection.id, submittedName, key)
      if (!active.current || revision !== dialogRevision.current) return
      if (await load('action') && active.current && revision === dialogRevision.current) closeDialog()
    } catch {
      if (active.current && revision === dialogRevision.current) setActionError(messages.saveMediaSyncError)
    } finally {
      collectionWriting.current = false
      if (active.current) setCollectionWritePending(false)
    }
  }

  async function mutate(
    operation: () => Promise<unknown>,
    options: { after?: () => void } = {},
  ) {
    setActionError(null)
    try {
      await operation()
      if (await load('action')) {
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

  const activeAcls = useMemo(
    () => selected?.acls.filter((acl) => !acl.revokedAt) ?? [],
    [selected],
  )
  const activeSubjectsKey = useMemo(
    () => [...new Set(activeAcls.map((acl) => subjectKey(acl.subjectType, acl.subjectId)))]
      .sort()
      .join('\0'),
    [activeAcls],
  )

  useEffect(() => {
    if (!collectionId || !subjectSearchOpen) return
    const controller = new AbortController()
    const query = subjectQuery.trim()
    setSubjectSuggestions([])
    setSubjectSearchState('loading')
    const timer = window.setTimeout(() => {
      void Promise.all([
        mediaApi.searchAclSubjects({ subjectType: 'user', query, page: 1, perPage: 6 }, controller.signal),
        mediaApi.searchAclSubjects({ subjectType: 'role', query, page: 1, perPage: 6 }, controller.signal),
      ])
        .then(([users, roles]) => {
          if (controller.signal.aborted) return
          setSubjectSuggestions([...users.subjects, ...roles.subjects])
          setSubjectSearchState('ready')
        })
        .catch(() => {
          if (!controller.signal.aborted) setSubjectSearchState('error')
        })
    }, query ? 200 : 0)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [collectionId, mediaApi, subjectQuery, subjectSearchOpen, subjectSearchRetry])

  useEffect(() => {
    setSubjectLabels({})
    if (!collectionId || !activeSubjectsKey) return
    const activeSubjects = activeSubjectsKey.split('\0').map((key) => {
      const separator = key.indexOf(':')
      return { type: key.slice(0, separator) as 'user' | 'role', id: key.slice(separator + 1) }
    })
    const controller = new AbortController()
    void resolveAclSubjectLabels(mediaApi, activeSubjects, controller.signal)
      .then(labels => { if (!controller.signal.aborted) setSubjectLabels(labels) })
      .catch(() => undefined)
    return () => controller.abort()
  }, [activeSubjectsKey, collectionId, mediaApi])

  const subjectItems = useMemo<SearchableSelectItem[]>(() => {
    const active = new Set(activeAcls.map((acl) => subjectKey(acl.subjectType, acl.subjectId)))
    return [
      ...activeAcls.map((acl) => {
        const subject = subjectLabels[subjectKey(acl.subjectType, acl.subjectId)]
        const role = acl.subjectType === 'role' ? roleLabel(messages, acl.subjectId) : ''
        return {
          id: subjectKey(acl.subjectType, acl.subjectId),
          label: subject?.displayName
            ?? (role && role !== acl.subjectId ? role : messages.mediaSyncUnavailableSubject),
          ...(subject?.email ? { description: subject.email } : {}),
          section: 'selected' as const,
          isDisabled: true,
        }
      }),
      ...subjectSuggestions
        .filter((subject) => !active.has(subjectKey(subject.type, subject.id)))
        .map((subject) => ({
          id: subjectKey(subject.type, subject.id),
          label: subject.displayName,
          ...(subject.type === 'user' && subject.email ? { description: subject.email } : {}),
          section: subject.type,
        })),
    ]
  }, [activeAcls, messages, subjectLabels, subjectSuggestions])
  const routeQuery = searchParams.get('q')?.trim() ?? ''
  const query = routeQuery.toLocaleLowerCase()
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
      onDirtyChange={reportDirty}
      confirmDiscard={unsaved.confirmDiscard}
      actionError={actionError}
      error={error}
      item={selected}
      loading={loading}
      messages={messages}
      subjectQuery={subjectQuery}
      subjectItems={subjectItems}
      subjectLabels={subjectLabels}
      subjectSearchState={subjectSearchState}
      onAddAcl={(item, subject) =>
        void mutate(
          () =>
            mediaApi.addAcl(
              item.collection.id,
              { subjectType: subject.type, subjectId: subject.id },
              newKey(),
            ),
          { after: () => setSubjectQuery('') },
        )
      }
      onDelete={(item) =>
        void mutate(() => mediaApi.deleteCollection(item.collection.id, newKey()), {
          after: () => navigate('/operations/media-sync'),
        })
      }
      onIssueCode={(item) => openDialog({ kind: 'binding', item })}
      onRename={(item) => {
        setName(item.collection.name)
        openDialog({ kind: 'rename', item })
      }}
      onRetentionChange={(saved) => {
        setCollections((current) => current.map((candidate) => candidate.collection.id === saved.id
          ? { ...candidate, collection: saved }
          : candidate))
      }}
      onRevokeAcl={(item, aclId) =>
        void mutate(() => mediaApi.revokeAcl(item.collection.id, aclId, newKey()))
      }
      onRetry={() => void load()}
      onRetrySubjectSearch={() => setSubjectSearchRetry((value) => value + 1)}
      onSubjectOpen={setSubjectSearchOpen}
      onSubjectQuery={setSubjectQuery}
      query={routeQuery}
      mediaApi={mediaApi}
    />
  ) : (
    <MediaSyncList
      collections={collections}
      error={error}
      filteredCollections={filteredCollections}
      locale={locale}
      loading={loading}
      messages={messages}
      onCreate={() => openDialog({ kind: 'create' })}
      onManage={(item) => {
        void load().then((loaded) => {
          if (active.current && loaded) navigate(`/operations/media-sync/${encodeURIComponent(item.collection.id)}`)
        })
      }}
      onRetry={() => void load()}
    />
  )

  return (
    <>
      {unsaved.dialog}
      {content}
      <MediaSyncDialog
        actionError={actionError}
        bindingCode={bindingCode}
        dialog={dialog}
        issuingCode={issuingCode}
        collectionWritePending={collectionWritePending}
        messages={messages}
        name={name}
        onClose={() => unsaved.confirmDiscard(closeDialog, dialogDirty)}
        onCopy={(value) =>
          void navigator.clipboard
            ?.writeText(value)
            .then(() => toast.add({ message: messages.bindingCodeCopied, tone: 'success' }))
        }
        onCreate={() => void saveCollection()}
        onIssueCode={(item) => void issueCode(item)}
        onRename={() => void saveCollection()}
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
  locale,
  messages,
  onCreate,
  onManage,
  onRetry,
}: {
  collections: MediaSyncManagedCollection[]
  error: string | null
  filteredCollections: MediaSyncManagedCollection[]
  loading: boolean
  locale: string
  messages: AdminMessages
  onCreate: () => void
  onManage: (item: MediaSyncManagedCollection) => void
  onRetry: () => void
}) {
  const [sort, setSort] = useState<{ key: 'name' | 'status' | 'group' | 'acl' | 'updated'; direction: SortDirection } | null>(null)
  const visibleCollections = sort ? sortTableRows(filteredCollections, (item) => ({ name: item.collection.name, status: item.binding ? 2 : item.pendingBinding ? 1 : 0, group: item.binding?.groupDisplayName ?? '', acl: item.acls.filter((acl) => !acl.revokedAt).length, updated: Date.parse(item.collection.updatedAt) })[sort.key], sort.direction, locale) : filteredCollections
  const header = (key: typeof sort extends { key: infer K } | null ? K : never, label: string, firstDirection: SortDirection = 'asc') => <SortableColumnHeader direction={sort?.key === key ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, key, firstDirection))}>{label}</SortableColumnHeader>
  return (
    <section className="page-stack cms-list-page">
      <h1 className="sr-only">{messages.mediaSync}</h1>
      <div className="list-toolbar">
        <span />
        {loading || collections.length ? (
          <Button aria-label={messages.createMediaCollection} className="mobile-icon-action" onPress={onCreate}>
            <Plus size={17} aria-hidden="true" />
            <span className="mobile-action-label">{messages.create}</span>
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
                {header('name', messages.mediaCollectionName)}
                {header('status', messages.mediaSyncStatus)}
                {header('group', messages.mediaSyncGroupName)}
                {header('acl', messages.mediaSyncAcl)}
                {header('updated', messages.mediaSyncUpdated, 'desc')}
                <th className="data-table-actions" data-sort-excluded="action">
                  <span className="sr-only">{messages.mediaSyncActions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleCollections.map((item) => {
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
  onDirtyChange: (key: string, dirty: boolean) => void
  confirmDiscard: (action: () => void, dirty?: boolean) => void
  actionError: string | null
  error: string | null
  item: MediaSyncManagedCollection | null
  loading: boolean
  messages: AdminMessages
  mediaApi: MediaSyncApi
  subjectQuery: string
  subjectItems: SearchableSelectItem[]
  subjectLabels: Record<string, SubjectLabel>
  subjectSearchState: 'idle' | 'loading' | 'ready' | 'error'
  onAddAcl: (item: MediaSyncManagedCollection, subject: MediaSyncAclSubjectPage['subjects'][number]) => void
  onDelete: (item: MediaSyncManagedCollection) => void
  onIssueCode: (item: MediaSyncManagedCollection) => void
  onRename: (item: MediaSyncManagedCollection) => void
  onRetentionChange: (collection: ManagedMediaCollection) => void
  onRevokeAcl: (item: MediaSyncManagedCollection, aclId: string) => void
  onRetry: () => void
  onRetrySubjectSearch: () => void
  onSubjectOpen: (open: boolean) => void
  onSubjectQuery: (value: string) => void
  query: string
}

function MediaSyncDetail({
  onDirtyChange,
  confirmDiscard,
  actionError,
  error,
  item,
  loading,
  messages,
  mediaApi,
  subjectQuery,
  subjectItems,
  subjectLabels,
  subjectSearchState,
  onAddAcl,
  onDelete,
  onIssueCode,
  onRename,
  onRetentionChange,
  onRevokeAcl,
  onRetry,
  onRetrySubjectSearch,
  onSubjectOpen,
  onSubjectQuery,
  query,
}: MediaSyncDetailProps) {
  const [controlsEnabled, setControlsEnabled] = useState(false)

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
          <Link className="hhc-button hhc-button--outline hhc-button--sm" to="/operations/media-sync">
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
          to="/operations/media-sync"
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
        <div className="editor-header-actions">
          <Button className="mobile-icon-action" variant="outline" onPress={() => onRename(item)}>
            <Pencil size={16} aria-hidden="true" />
            <span className="mobile-action-label">{messages.rename}</span>
          </Button>
        </div>
      </header>
      {actionError ? (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      ) : null}
      <div className="media-sync-editor-body">
        <div className="media-sync-config-grid">
        <Card className="media-sync-card media-sync-binding-card">
          <Card.Header>
            <div>
              <Card.Title>{messages.mediaSyncBinding}</Card.Title>
              <Card.Description>{messages.mediaSyncBindingHelp}</Card.Description>
            </div>
          </Card.Header>
          <Card.Content className="media-sync-card-content">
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
          <BindingControls key={item.collection.id} collectionId={item.collection.id} api={mediaApi} onChanged={onRetry} onControlsEnabled={setControlsEnabled} />
          <div className={`media-sync-retention-section${item.binding ? ' media-sync-retention-section--bound' : ''}`}>
            <CollectionRetention
              key={item.collection.id}
              collection={item.collection}
              mediaApi={mediaApi}
              messages={messages}
              onDirtyChange={dirty => onDirtyChange('retention', dirty)}
              onChange={onRetentionChange}
            />
            <p className="media-sync-retention-notice">{messages.retentionCleanupPolicy}</p>
          </div>
          </Card.Content>
        </Card>

        <Card className="media-sync-card media-sync-acl-card">
          <Card.Header>
            <div>
              <Card.Title>{messages.mediaSyncAcl}</Card.Title>
              <Card.Description>{messages.mediaSyncAclHelp}</Card.Description>
            </div>
            <strong>{activeAcls.length}</strong>
          </Card.Header>
          <Card.Content className="media-sync-card-content">
          <div className="media-sync-subject-picker">
            <SearchableSelect
              emptyText={messages.mediaSyncNoSubjectResults}
              inputValue={subjectQuery}
              isLoading={subjectSearchState === 'loading'}
              items={subjectItems}
              label={messages.mediaSyncSearchSubjects}
              loadingText={messages.loading}
              placeholder={messages.mediaSyncSelectSubject}
              sectionLabels={{
                selected: messages.mediaSyncSelectedSubjects,
                user: messages.mediaSyncUsers,
                role: messages.mediaSyncRoles,
              }}
              onInputChange={onSubjectQuery}
              onOpenChange={onSubjectOpen}
              onSelectionChange={(key) => {
                const subject = subjectItems.find((candidate) => candidate.id === key)
                if (!subject || subject.isDisabled) return
                const separator = key.indexOf(':')
                onAddAcl(item, {
                  id: key.slice(separator + 1),
                  type: key.slice(0, separator) as 'user' | 'role',
                  displayName: subject.label,
                })
              }}
            />
          </div>
          {subjectSearchState === 'error' ? (
            <div className="error-notice" role="alert">
              <span>{messages.mediaSyncSearchError}</span>
              <Button size="sm" variant="outline" onPress={onRetrySubjectSearch}>
                {messages.retry}
              </Button>
            </div>
          ) : null}
          {activeAcls.length ? (
            <ul className="media-sync-acl-chips" aria-label={messages.mediaSyncAcl}>
              {activeAcls.map((acl) => {
                const subject = subjectLabels[subjectKey(acl.subjectType, acl.subjectId)]
                const role = acl.subjectType === 'role' ? roleLabel(messages, acl.subjectId) : ''
                const subjectLabel = subject?.displayName
                  ?? (role && role !== acl.subjectId ? role : messages.mediaSyncUnavailableSubject)
                const subjectTypeLabel = acl.subjectType === 'role'
                  ? messages.mediaSyncRoles
                  : messages.mediaSyncUsers
                return (
                  <li aria-label={`${subjectTypeLabel} ${subjectLabel}`} key={acl.id}>
                    {acl.subjectType === 'role'
                      ? <ShieldCheck aria-hidden="true" size={15} />
                      : <User aria-hidden="true" size={15} />}
                    <span className="media-sync-acl-chip-label">
                      <span className="media-sync-acl-chip-name" title={subjectLabel}>{subjectLabel}</span>
                    </span>
                    <AlertDialog
                      cancelLabel={messages.cancel}
                      confirmLabel={messages.revoke}
                      confirmVariant="danger"
                      description={subjectLabel}
                      title={messages.revoke}
                      trigger={<Button aria-label={`${messages.revoke} ${subjectLabel}`} className="media-sync-chip-remove" size="sm" variant="ghost"><X size={14} aria-hidden="true" /></Button>}
                      onConfirm={() => onRevokeAcl(item, acl.id)}
                    />
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="media-sync-empty-state">{messages.mediaSyncNoAcl}</p>
          )}
          </Card.Content>
        </Card>
        <SyncStatus key={`status:${item.collection.id}`} collectionId={item.collection.id} api={mediaApi} allowRetry={controlsEnabled} />
        <MeetingBindings key={item.collection.id} collectionId={item.collection.id} />
        </div>
        <MediaLibrarySection
          onDirtyChange={dirty => onDirtyChange('rename', dirty)}
          confirmDiscard={confirmDiscard}
          api={mediaApi}
          collectionId={item.collection.id}
          query={query}
          retentionDays={item.collection.retentionDays}
        />
      </div>
      <section className="user-settings-danger">
        <div><h2>{messages.deleteMediaCollection}</h2><p>{messages.deleteMediaCollectionDescription}</p></div>
        <AlertDialog
          cancelLabel={messages.cancel}
          confirmLabel={messages.delete}
          confirmVariant="danger"
          description={messages.deleteMediaCollectionDescription}
          title={messages.deleteMediaCollection}
          trigger={<Button aria-label={messages.deleteMediaCollection} variant="danger"><Trash2 size={16} aria-hidden="true" />{messages.delete}</Button>}
          onConfirm={() => onDelete(item)}
        />
      </section>
    </section>
  )
}

function CollectionRetention({
  collection,
  mediaApi,
  messages,
  onChange,
  onDirtyChange,
}: {
  collection: MediaSyncManagedCollection['collection']
  mediaApi: MediaSyncApi
  messages: AdminMessages
  onDirtyChange: (dirty: boolean) => void
  onChange: (collection: ManagedMediaCollection) => void
}) {
  const toast = useToast()
  const [value, setValue] = useState(String(collection.retentionDays))
  const baseline = useRef(String(collection.retentionDays))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const dirty = value !== String(collection.retentionDays)
  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])
  const days = Number(value)
  const valid = Number.isSafeInteger(days) && days >= 1 && days <= 365
  const isReduction = valid && days < collection.retentionDays

  useEffect(() => {
    const previous = baseline.current
    const latest = String(collection.retentionDays)
    baseline.current = latest
    setValue(current => current === previous ? latest : current)
  }, [collection.retentionDays])

  async function save() {
    if (!valid || saving) return
    setSaving(true)
    setError(false)
    try {
      const saved = await mediaApi.updateCollectionRetention(collection.id, days, crypto.randomUUID())
      setValue(String(saved.retentionDays))
      onChange(saved)
      toast.add({ message: messages.retentionSaved, tone: 'success' })
    } catch {
      setError(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Form className="media-sync-retention" onSubmit={(event) => {
      event.preventDefault()
      void save()
    }}>
      <TextField isDisabled={saving} value={value} onChange={setValue}>
        <Label>{messages.retentionDays}</Label>
        <Input inputMode="numeric" max={365} min={1} type="number" />
      </TextField>
      <Button type="submit" isDisabled={!valid} isPending={saving}><Save size={16} aria-hidden="true" />{messages.save}</Button>
      {!valid ? <p className="form-error">{messages.retentionDaysInvalid}</p> : null}
      {isReduction ? <p className="media-sync-code-warning">{messages.retentionReductionWarning}</p> : null}
      {error ? <p className="form-error" role="alert">{messages.saveMediaSyncError}</p> : null}
    </Form>
  )
}

type MediaSyncDialogProps = {
  actionError: string | null
  bindingCode: { command: string; expiresAt: string } | null
  dialog: DialogState
  issuingCode: boolean
  collectionWritePending: boolean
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
  collectionWritePending,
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
                  <TextField isRequired isDisabled={collectionWritePending} value={name} onChange={onSetName}>
                    <Label>{messages.mediaCollectionName}</Label>
                    <Input autoFocus maxLength={120} />
                  </TextField>
                  <Modal.Footer className="modal-actions">
                    <Button variant="ghost" onPress={onClose}>
                      {messages.cancel}
                    </Button>
                    <Button type="submit" isPending={collectionWritePending} isDisabled={collectionWritePending}><Save size={16} aria-hidden="true" />{messages.save}</Button>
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

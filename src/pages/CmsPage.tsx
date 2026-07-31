import { AlertDialog, Button, Card, Form, Input, Label, Modal, ProgressBar, TextField } from '@hallelujahhomechurch/ui'
import { Pagination as SharedPagination, Select as SharedSelect } from '@hallelujahhomechurch/ui'
import { FileText, Plus, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { StatusBadge } from '../components/StatusBadge'
import { hasPermission } from '../lib/access-control'
import type { BulletinIssue, BulletinLocale, BulletinStatus } from '../lib/cms-api'
import { useLocale } from '../preferences/locale-context'

const DEFAULT_PAGE_SIZE = 20
const PAGE_SIZES = [20, 50, 100]
const MAX_PDF_SIZE = 20 << 20
const locales: BulletinLocale[] = ['zh-Hant', 'zh-Hans', 'en']

type UploadDialog = { issue: BulletinIssue; locale: BulletinLocale } | null
type PublicationDialog = { issue: BulletinIssue; locale: BulletinLocale; action: 'publish' | 'unpublish' } | null

export function CmsPage() {
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const canWrite = hasPermission(profile, 'cms:write')
  const canUpload = canWrite && hasPermission(profile, 'assets:write')
  const canPublish = hasPermission(profile, 'cms:publish')
  const [searchParams, setSearchParams] = useSearchParams()
  const page = positiveInteger(searchParams.get('page'), 1)
  const requestedPageSize = positiveInteger(searchParams.get('page_size'), DEFAULT_PAGE_SIZE)
  const pageSize = PAGE_SIZES.includes(requestedPageSize) ? requestedPageSize : DEFAULT_PAGE_SIZE
  const requestedStatus = searchParams.get('status')
  const status = isBulletinStatus(requestedStatus) ? requestedStatus : undefined
  const [issues, setIssues] = useState<BulletinIssue[]>([])
  const [selectedID, setSelectedID] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [isCreateOpen, setCreateOpen] = useState(false)
  const [issueDate, setIssueDate] = useState('')
  const [uploadDialog, setUploadDialog] = useState<UploadDialog>(null)
  const [publicationDialog, setPublicationDialog] = useState<PublicationDialog>(null)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [isSaving, setSaving] = useState(false)
  const requestSequence = useRef(0)

  const selected = useMemo(
    () => issues.find((issue) => issue.id === selectedID) ?? issues[0] ?? null,
    [issues, selectedID],
  )
  const pollingIssueID = selected?.id
  const pollingIssueStatus = selected?.status

  useEffect(() => {
    const controller = new AbortController()
    const sequence = ++requestSequence.current
    async function load() {
      setIsLoading(true)
      setError(null)
      try {
        const response = await cmsApi.listBulletins({ page, pageSize, status, signal: controller.signal })
        if (sequence !== requestSequence.current) return
        setIssues(response.data)
        setTotal(response.meta.total)
        const lastPage = Math.max(1, Math.ceil(response.meta.total / pageSize))
        if (page > lastPage) {
          const next = new URLSearchParams(searchParams)
          setOptionalParam(next, 'page', lastPage === 1 ? '' : String(lastPage))
          setSearchParams(next, { replace: true })
        }
        setSelectedID((current) => response.data.some((issue) => issue.id === current) ? current : response.data[0]?.id ?? null)
      } catch (nextError) {
        if (sequence === requestSequence.current && !isAbortError(nextError)) setError(messages.loadBulletinsError)
      } finally {
        if (sequence === requestSequence.current && !controller.signal.aborted) setIsLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [cmsApi, messages.loadBulletinsError, page, pageSize, reloadKey, searchParams, setSearchParams, status])

  function updateSearchParams(updates: { page?: number; pageSize?: number; status?: string }) {
    const next = new URLSearchParams(searchParams)
    if (updates.page !== undefined) setOptionalParam(next, 'page', updates.page === 1 ? '' : String(updates.page))
    if (updates.pageSize !== undefined) setOptionalParam(next, 'page_size', updates.pageSize === DEFAULT_PAGE_SIZE ? '' : String(updates.pageSize))
    if (updates.status !== undefined) setOptionalParam(next, 'status', updates.status)
    setSearchParams(next, { replace: true })
  }

  useEffect(() => {
    if (!pollingIssueID || !pollingIssueStatus || !isPublicationPending(pollingIssueStatus)) return
    const controller = new AbortController()
    let timer: number | undefined
    const poll = async () => {
      try {
        const next = await cmsApi.getBulletin(pollingIssueID, controller.signal)
        replaceIssue(next)
        setError((current) => current === messages.refreshPublicationError ? null : current)
        if (isPublicationPending(next.status)) timer = window.setTimeout(() => void poll(), 2000)
      } catch {
        if (!controller.signal.aborted) {
          setError(messages.refreshPublicationError)
          timer = window.setTimeout(() => void poll(), 3000)
        }
      }
    }
    timer = window.setTimeout(() => void poll(), 2000)
    return () => {
      controller.abort()
      if (timer) window.clearTimeout(timer)
    }
  }, [cmsApi, messages.refreshPublicationError, pollingIssueID, pollingIssueStatus])

  function replaceIssue(next: BulletinIssue) {
    setIssues((current) => current.map((issue) => issue.id === next.id ? next : issue))
    setSelectedID(next.id)
  }

  async function createIssue(event: React.FormEvent) {
    event.preventDefault()
    if (!canWrite || !issueDate) return
    setSaving(true)
    setError(null)
    try {
      const created = await cmsApi.createBulletin(issueDate, uniqueKey())
      updateSearchParams({ page: 1 })
      setIssues((current) => [created, ...current.filter((issue) => issue.id !== created.id)])
      setSelectedID(created.id)
      setTotal((current) => current + (issues.some((issue) => issue.id === created.id) ? 0 : 1))
      setIssueDate('')
      setCreateOpen(false)
      setMessage(messages.issueCreated)
    } catch {
      setError(messages.createIssueError)
    } finally {
      setSaving(false)
    }
  }

  function openUpload(issue: BulletinIssue, locale: BulletinLocale) {
    const version = issue.versions.find((item) => item.locale === locale)
    setUploadDialog({ issue, locale })
    setUploadTitle(version?.title ?? '')
    setUploadFile(null)
    setMessage(null)
  }

  async function attachUpload(event: React.FormEvent) {
    event.preventDefault()
    if (!canUpload || !uploadDialog || !uploadFile || !uploadTitle.trim()) return
    if (uploadFile.type !== 'application/pdf' || uploadFile.size <= 0 || uploadFile.size > MAX_PDF_SIZE) {
      setError(messages.pdfValidationError)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const checksum = await sha256(uploadFile)
      const created = await cmsApi.createBulletinUpload(uploadDialog.issue.id, {
        locale: uploadDialog.locale,
        fileName: uploadFile.name,
        mimeType: 'application/pdf',
        sizeBytes: uploadFile.size,
      }, uniqueKey())
      await cmsApi.uploadFile(created.uploadTarget, uploadFile)
      const updated = await cmsApi.completeBulletinUpload(uploadDialog.issue.id, created.asset.id, uploadDialog.issue.version, {
        locale: uploadDialog.locale,
        title: uploadTitle.trim(),
        fileName: uploadFile.name,
        mimeType: 'application/pdf',
        sizeBytes: uploadFile.size,
        checksumSha256: checksum,
      })
      replaceIssue(updated)
      setUploadDialog(null)
      setMessage(messages.pdfAttached)
    } catch {
      setError(messages.uploadPdfError)
    } finally {
      setSaving(false)
    }
  }

  async function changePublication() {
    if (!canPublish || !publicationDialog) return
    const { issue, locale, action } = publicationDialog
    setSaving(true)
    setError(null)
    try {
      if (action === 'publish') {
        await cmsApi.publishBulletin(issue.id, issue.version, locale)
      } else {
        await cmsApi.unpublishBulletin(issue.id, issue.version, locale)
      }
      replaceIssue(await cmsApi.getBulletin(issue.id))
      setPublicationDialog(null)
      setMessage(action === 'publish' ? messages.publicationStarted : messages.unpublishingStarted)
    } catch {
      setError(action === 'publish' ? messages.publishBulletinError : messages.unpublishBulletinError)
    } finally {
      setSaving(false)
    }
  }

  async function changeArchive(action: 'archive' | 'restore') {
    if (!canWrite || !selected) return
    setSaving(true)
    setError(null)
    try {
      const next = action === 'archive'
        ? await cmsApi.archiveBulletin(selected.id, selected.version)
        : await cmsApi.restoreBulletin(selected.id, selected.version)
      replaceIssue(next)
      setMessage(action === 'archive' ? messages.issueArchived : messages.issueRestored)
    } catch {
      setError(action === 'archive' ? messages.archiveIssueError : messages.restoreIssueError)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="page-stack">
      <header className="page-header">
        <h1>{messages.weeklyBulletins}</h1>
        {canWrite ? <div className="page-actions">
          <Button onPress={() => setCreateOpen(true)}><Plus size={17} />{messages.createIssue}</Button>
        </div> : null}
      </header>

      <div className="toolbar">
        <SharedSelect
          label={messages.status}
          items={[
            { id: 'all', label: messages.allStatuses },
            ...(['draft', 'publishing', 'published', 'unpublishing', 'unpublish_failed', 'unpublished', 'archived'] as BulletinStatus[]).map((value) => ({ id: value, label: bulletinStatusLabel(value, messages) })),
          ]}
          selectedKey={status ?? 'all'}
          onSelectionChange={(key) => updateSearchParams({ status: key === 'all' ? '' : key, page: 1 })}
        />
        <SharedSelect
          label={messages.rowsPerPage}
          items={PAGE_SIZES.map((size) => ({ id: String(size), label: String(size) }))}
          selectedKey={String(pageSize)}
          onSelectionChange={(key) => updateSearchParams({ pageSize: Number(key), page: 1 })}
        />
      </div>

      {message ? <p className="notice">{message}</p> : null}
      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => setReloadKey((key) => key + 1)}>{messages.retry}</Button></div> : null}

      <div className="cms-split-view">
        <Card className="table-card cms-issue-list">
          <Card.Header>
            <Card.Title>{messages.weeklyBulletins}</Card.Title>
            <Card.Description>{isLoading ? messages.loadingIssues : `${total} ${messages.issues}`}</Card.Description>
          </Card.Header>
          <Card.Content>
            <div className="cms-table-scroll">
              <table className="data-table">
                <thead><tr><th>{messages.date}</th><th>{messages.languages}</th><th>{messages.status}</th></tr></thead>
                <tbody>
                  {issues.map((issue) => (
                    <tr key={issue.id} className={selected?.id === issue.id ? 'is-selected' : ''}>
                      <td><button className="table-row-action" type="button" onClick={() => setSelectedID(issue.id)} aria-label={formatMessage(messages.viewBulletin, { date: issue.issueDate })}><strong>{issue.issueDate}</strong></button></td>
                      <td>{issue.versions.length}/3</td>
                      <td><IssueStatus status={issue.status} label={bulletinStatusLabel(issue.status, messages)} /></td>
                    </tr>
                  ))}
                  {!isLoading && issues.length === 0 ? <tr><td className="empty-table-cell" colSpan={3}>{messages.createFirstIssue}</td></tr> : null}
                </tbody>
              </table>
            </div>
            <SharedPagination
              page={page}
              totalPages={Math.max(1, Math.ceil(total / pageSize))}
              onPageChange={(nextPage) => updateSearchParams({ page: nextPage })}
              labels={{ previous: messages.previous, next: messages.next }}
            />
          </Card.Content>
        </Card>

        <Card className="inspector-card cms-inspector">
          <Card.Header>
            <Card.Title>{selected?.issueDate ?? messages.noIssueSelected}</Card.Title>
            {selected ? <IssueStatus status={selected.status} label={bulletinStatusLabel(selected.status, messages)} /> : null}
          </Card.Header>
          <Card.Content>
            {selected ? (
              <>
                <div className="cms-locale-list">
                {locales.map((locale) => {
                  const language = bulletinLocaleLabel(locale, messages)
                  const version = selected.versions.find((item) => item.locale === locale)
                  return (
                    <section className="cms-locale-row" key={locale}>
                      <div className="cms-locale-copy">
                        <div><strong>{language}</strong>{version ? <IssueStatus status={version.status} label={bulletinStatusLabel(version.status, messages)} /> : <StatusBadge>{messages.notUploaded}</StatusBadge>}</div>
                        <span>{version?.pdfFileName ?? messages.noPdfAttached}</span>
                        {version?.workflowStatus === 'failed' ? <span className="form-error">{version.workflowError || messages.publicationFailed}</span> : null}
                      </div>
                      <div className="cms-locale-actions">
                        {canUpload ? <Button size="sm" variant="outline" isDisabled={isPublicationPending(selected.status)} aria-label={formatMessage(messages.uploadPdfFor, { language })} onPress={() => openUpload(selected, locale)}><Upload size={15} />{version ? messages.replace : messages.upload}</Button> : null}
                        {canPublish && (version?.status === 'published' || version?.status === 'unpublish_failed') ? (
                          <Button size="sm" variant="danger" aria-label={`${version.status === 'unpublish_failed' ? messages.retryUnpublish : messages.unpublish} ${language}`} onPress={() => setPublicationDialog({ issue: selected, locale, action: 'unpublish' })}>{version.status === 'unpublish_failed' ? messages.retryUnpublish : messages.unpublish}</Button>
                        ) : canPublish && version ? (
                          <Button size="sm" aria-label={`${messages.publish} ${language}`} isDisabled={isPublicationPending(selected.status)} onPress={() => setPublicationDialog({ issue: selected, locale, action: 'publish' })}>{messages.publish}</Button>
                        ) : null}
                      </div>
                    </section>
                  )
                })}
                </div>
                <div className="content-editor-actions">
                {canWrite && (selected.status === 'draft' || selected.status === 'unpublished') ? (
                  <AlertDialog
                    trigger={<Button variant="danger">{messages.archiveIssue}</Button>}
                    title={messages.archiveWeeklyTitle}
                    description={messages.archiveWeeklyDescription}
                    confirmLabel={messages.archive}
                    cancelLabel={messages.cancel}
                    confirmVariant="danger"
                    onConfirm={() => changeArchive('archive')}
                  />
                ) : null}
                {canWrite && selected.status === 'archived' ? (
                  <AlertDialog
                    trigger={<Button variant="secondary">{messages.restoreIssue}</Button>}
                    title={messages.restoreWeeklyTitle}
                    description={messages.restoreWeeklyDescription}
                    confirmLabel={messages.restore}
                    cancelLabel={messages.cancel}
                    confirmVariant="primary"
                    onConfirm={() => changeArchive('restore')}
                  />
                ) : null}
                </div>
              </>
            ) : <p className="cms-empty-detail">{messages.selectIssueHint}</p>}
          </Card.Content>
        </Card>
      </div>

      <Modal isOpen={isCreateOpen} onOpenChange={setCreateOpen}>
        <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
          <Modal.Header><Modal.Heading>{messages.createWeeklyTitle}</Modal.Heading></Modal.Header>
          <Form onSubmit={(event) => void createIssue(event)}>
            <Modal.Body className="modal-form-grid"><TextField isRequired value={issueDate} onChange={setIssueDate}><Label>{messages.issueDate}</Label><Input autoFocus type="date" /></TextField></Modal.Body>
            <Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary">{messages.cancel}</Button><Button type="submit" isPending={isSaving}>{messages.create}</Button></Modal.Footer>
          </Form>
        </Modal.Dialog></Modal.Container></Modal.Backdrop>
      </Modal>

      <Modal isOpen={Boolean(uploadDialog)} onOpenChange={(open) => !open && setUploadDialog(null)}>
        <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
          <Modal.Header><Modal.Heading>{messages.uploadWeeklyTitle}</Modal.Heading></Modal.Header>
          <Form onSubmit={(event) => void attachUpload(event)}>
            <Modal.Body className="modal-form-grid">
              <TextField isRequired value={uploadTitle} onChange={setUploadTitle}><Label>{messages.title}</Label><Input autoFocus /></TextField>
              <label className="cms-file-field"><span>{messages.pdfFile}</span><input aria-label={messages.pdfFile} accept="application/pdf,.pdf" type="file" onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)} /><span className="cms-file-picker"><FileText size={17} />{uploadFile?.name ?? messages.choosePdf}</span></label>
              {isSaving ? <ProgressBar isIndeterminate aria-label={messages.uploadingPdf} size="sm"><ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track></ProgressBar> : null}
            </Modal.Body>
            <Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary">{messages.cancel}</Button><Button type="submit" isPending={isSaving} isDisabled={!uploadFile || !uploadTitle.trim()}>{messages.uploadAndAttach}</Button></Modal.Footer>
          </Form>
        </Modal.Dialog></Modal.Container></Modal.Backdrop>
      </Modal>

      <Modal isOpen={Boolean(publicationDialog)} onOpenChange={(open) => !open && setPublicationDialog(null)}>
        <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
          <Modal.Header><Modal.Heading>{publicationDialog ? formatMessage(publicationDialog.action === 'publish' ? messages.publishBulletinTitle : messages.unpublishBulletinTitle, { language: bulletinLocaleLabel(publicationDialog.locale, messages) }) : ''}</Modal.Heading></Modal.Header>
          <Modal.Body className="modal-form-grid"><p className="modal-copy">{publicationDialog?.action === 'publish' ? messages.publishBulletinDescription : messages.unpublishBulletinDescription}</p></Modal.Body>
          <Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary">{messages.cancel}</Button><Button variant={publicationDialog?.action === 'unpublish' ? 'danger' : 'primary'} isPending={isSaving} onPress={() => void changePublication()}>{publicationDialog?.action === 'unpublish' ? messages.unpublish : messages.publish}</Button></Modal.Footer>
        </Modal.Dialog></Modal.Container></Modal.Backdrop>
      </Modal>
    </section>
  )
}

function positiveInteger(value: string | null, fallback: number) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function isBulletinStatus(value: string | null): value is BulletinStatus {
  return value === 'draft' || value === 'publishing' || value === 'published' || value === 'unpublishing' || value === 'unpublish_failed' || value === 'unpublished' || value === 'archived'
}

function setOptionalParam(params: URLSearchParams, key: string, value: string) {
  if (value) params.set(key, value)
  else params.delete(key)
}

function IssueStatus({ status, label }: { status: BulletinStatus; label: string }) {
  const tone = status === 'published' ? 'success' : isPublicationPending(status) ? 'warning' : status === 'unpublished' || status === 'unpublish_failed' ? 'danger' : 'neutral'
  return <StatusBadge tone={tone}>{label}</StatusBadge>
}
function isPublicationPending(status: BulletinStatus) { return status === 'publishing' || status === 'unpublishing' }
function bulletinLocaleLabel(locale: BulletinLocale, messages: ReturnType<typeof useLocale>['messages']) {
  return locale === 'zh-Hant' ? messages.traditionalChinese : locale === 'zh-Hans' ? messages.simplifiedChinese : messages.english
}
function bulletinStatusLabel(status: BulletinStatus, messages: ReturnType<typeof useLocale>['messages']) {
  return {
    draft: messages.draftStatus,
    publishing: messages.publishingStatus,
    published: messages.publishedStatus,
    unpublishing: messages.unpublishingStatus,
    unpublish_failed: messages.unpublishFailedStatus,
    unpublished: messages.unpublishedStatus,
    archived: messages.archivedStatus,
  }[status]
}
function uniqueKey() { return globalThis.crypto.randomUUID() }
function isAbortError(error: unknown) { return error instanceof DOMException && error.name === 'AbortError' }
function formatMessage(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template)
}
async function sha256(file: File) {
  const bytes = await file.arrayBuffer()
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('')
}

import { AlertDialog, Button, Card, Form, Input, Label, Modal, ProgressBar, TextField } from '@hallelujahhomechurch/ui'
import { FileText, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { StatusBadge } from '../components/StatusBadge'
import { hasPermission } from '../lib/access-control'
import { startBoundedPolling } from '../lib/bounded-polling'
import type { AssetStatus, BulletinIssue, BulletinLocale, BulletinStatus } from '../lib/cms-api'
import { useLocale } from '../preferences/locale-context'

const MAX_PDF_SIZE = 20 << 20
const locales: BulletinLocale[] = ['zh-Hant', 'zh-Hans', 'en']
type UploadDialog = { locale: BulletinLocale } | null
type PublicationDialog = { locale: BulletinLocale; action: 'publish' | 'unpublish' } | null

export function BulletinDetailPage() {
  const { issueId } = useParams<{ issueId: string }>()
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const canWrite = hasPermission(profile, 'cms:write')
  const canUpload = canWrite && hasPermission(profile, 'assets:write')
  const canPublish = hasPermission(profile, 'cms:publish')
  const [issue, setIssue] = useState<BulletinIssue | null>(null)
  const [isLoading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [uploadDialog, setUploadDialog] = useState<UploadDialog>(null)
  const [publicationDialog, setPublicationDialog] = useState<PublicationDialog>(null)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [isSaving, setSaving] = useState(false)
  const [assetStatuses, setAssetStatuses] = useState<Record<string, AssetStatus>>({})
  const [assetStatusError, setAssetStatusError] = useState<string | null>(null)
  const [assetPollingRevision, setAssetPollingRevision] = useState(0)
  const pollingIssueID = issue?.id
  const pollingIssueStatus = issue?.status
  const assetPollingKey = issue?.versions.map((version) => version.pdfAssetId).filter(Boolean).sort().join(',') ?? ''

  useEffect(() => {
    if (!issueId) { setError(messages.loadBulletinsError); setLoading(false); return }
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void cmsApi.getBulletin(issueId, controller.signal).then(setIssue).catch(() => {
      if (!controller.signal.aborted) setError(messages.loadBulletinsError)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, issueId, messages.loadBulletinsError, reloadKey])

  useEffect(() => {
    if (!pollingIssueID || !pollingIssueStatus || !isPublicationPending(pollingIssueStatus)) return
    return startBoundedPolling({
      poll: async (signal) => {
        const next = await cmsApi.getBulletin(pollingIssueID, signal)
        setIssue(next)
        setError((current) => current === messages.refreshPublicationError ? null : current)
        return isPublicationPending(next.status)
      },
      onError: () => setError(messages.refreshPublicationError),
      onTimeout: () => setError(messages.refreshPublicationError),
    })
  }, [cmsApi, messages.refreshPublicationError, pollingIssueID, pollingIssueStatus])

  useEffect(() => {
    if (!issueId || !assetPollingKey) { setAssetStatuses({}); return }
    const assetIds = assetPollingKey.split(',')
    return startBoundedPolling({
      poll: async (signal) => {
        const values = await Promise.all(assetIds.map((assetId) => cmsApi.getBulletinAssetStatus(issueId, assetId, signal)))
        setAssetStatuses(Object.fromEntries(values.map((value) => [value.id, value])))
        setAssetStatusError(null)
        return values.some(isAssetActive)
      },
      onError: () => setAssetStatusError(messages.assetStatusError),
      onTimeout: () => setAssetStatusError(messages.assetStatusError),
    })
  }, [assetPollingKey, assetPollingRevision, cmsApi, issueId, messages.assetStatusError])

  function openUpload(locale: BulletinLocale) {
    const version = issue?.versions.find((item) => item.locale === locale)
    setUploadDialog({ locale })
    setUploadTitle(version?.title ?? '')
    setUploadFile(null)
    setMessage(null)
  }

  async function attachUpload(event: React.FormEvent) {
    event.preventDefault()
    if (!canUpload || !issue || !uploadDialog || !uploadFile || !uploadTitle.trim()) return
    if (uploadFile.type !== 'application/pdf' || uploadFile.size <= 0 || uploadFile.size > MAX_PDF_SIZE) { setError(messages.pdfValidationError); return }
    setSaving(true)
    setError(null)
    try {
      const created = await cmsApi.createBulletinUpload(issue.id, { locale: uploadDialog.locale, fileName: uploadFile.name, mimeType: 'application/pdf', sizeBytes: uploadFile.size }, crypto.randomUUID())
      await cmsApi.uploadFile(created.uploadTarget, uploadFile)
      const updated = await cmsApi.completeBulletinUpload(issue.id, created.asset.id, issue.version, { locale: uploadDialog.locale, title: uploadTitle.trim(), fileName: uploadFile.name, mimeType: 'application/pdf', sizeBytes: uploadFile.size, checksumSha256: await sha256(uploadFile) })
      setIssue(updated)
      setUploadDialog(null)
      setMessage(messages.pdfAttached)
    } catch {
      setError(messages.uploadPdfError)
    } finally {
      setSaving(false)
    }
  }

  async function changePublication() {
    if (!canPublish || !issue || !publicationDialog) return
    const { locale, action } = publicationDialog
    setSaving(true)
    setError(null)
    try {
      if (action === 'publish') await cmsApi.publishBulletin(issue.id, issue.version, locale)
      else await cmsApi.unpublishBulletin(issue.id, issue.version, locale)
      setIssue(await cmsApi.getBulletin(issue.id))
      setPublicationDialog(null)
      setMessage(action === 'publish' ? messages.publicationStarted : messages.unpublishingStarted)
    } catch {
      setError(action === 'publish' ? messages.publishBulletinError : messages.unpublishBulletinError)
    } finally {
      setSaving(false)
    }
  }

  async function changeArchive(action: 'archive' | 'restore') {
    if (!canWrite || !issue) return
    setSaving(true)
    setError(null)
    try {
      const next = action === 'archive' ? await cmsApi.archiveBulletin(issue.id, issue.version) : await cmsApi.restoreBulletin(issue.id, issue.version)
      setIssue(next)
      setMessage(action === 'archive' ? messages.issueArchived : messages.issueRestored)
    } catch {
      setError(action === 'archive' ? messages.archiveIssueError : messages.restoreIssueError)
    } finally {
      setSaving(false)
    }
  }

  async function retryAssetScan(assetId: string) {
    if (!canUpload || !issue) return
    try {
      const status = await cmsApi.retryBulletinAssetScan(issue.id, assetId)
      setAssetStatuses((current) => ({ ...current, [assetId]: status }))
      setAssetStatusError(null)
      setAssetPollingRevision((value) => value + 1)
    } catch {
      setAssetStatusError(messages.assetStatusError)
    }
  }

  return (
    <section className="page-stack">
      <header className="page-header"><h1>{issue?.issueDate ?? messages.weeklyBulletins}</h1>{issue ? <IssueStatus status={issue.status} label={bulletinStatusLabel(issue.status, messages)} /> : null}</header>
      {message ? <p className="notice">{message}</p> : null}
      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => setReloadKey((key) => key + 1)}>{messages.retry}</Button></div> : null}

      {isLoading ? <p>{messages.loadingIssues}</p> : issue ? (
        <Card>
          <Card.Content>
            {assetStatusError ? <p className="form-error" role="alert">{assetStatusError}</p> : null}
            <div className="cms-locale-list">
              {locales.map((locale) => {
                const language = bulletinLocaleLabel(locale, messages)
                const version = issue.versions.find((item) => item.locale === locale)
                const assetStatus = version?.pdfAssetId ? assetStatuses[version.pdfAssetId] : undefined
                const canPublishVersion = assetStatus?.scanStatus === 'clean' && (assetStatus.processingStatus === 'ready' || assetStatus.processingStatus === 'not_required')
                return (
                  <section className="cms-locale-row" key={locale}>
                    <div className="cms-locale-copy">
                      <div><strong>{language}</strong>{version ? <IssueStatus status={version.status} label={bulletinStatusLabel(version.status, messages)} /> : <StatusBadge>{messages.notUploaded}</StatusBadge>}</div>
                      <span>{version?.pdfFileName ?? messages.noPdfAttached}</span>
                      {assetStatus ? <span>{assetStatusLabel(assetStatus, messages)}</span> : version ? <span>{messages.checkingAssetStatus}</span> : null}
                      {version?.workflowStatus === 'failed' ? <span className="form-error">{version.workflowError || messages.publicationFailed}</span> : null}
                    </div>
                    <div className="cms-locale-actions">
                      {canUpload ? <Button size="sm" variant="outline" isDisabled={isPublicationPending(issue.status)} aria-label={formatMessage(messages.uploadPdfFor, { language })} onPress={() => openUpload(locale)}><Upload size={15} aria-hidden="true" />{version ? messages.replace : messages.upload}</Button> : null}
                      {canUpload && version?.pdfAssetId && assetStatus?.retryable ? <Button size="sm" variant="outline" onPress={() => void retryAssetScan(version.pdfAssetId!)}>{messages.retry}</Button> : null}
                      {canPublish && (version?.status === 'published' || version?.status === 'unpublish_failed') ? <Button size="sm" variant="danger" aria-label={formatMessage(version.status === 'unpublish_failed' ? messages.retryUnpublishBulletinFor : messages.unpublishBulletinFor, { language })} onPress={() => setPublicationDialog({ locale, action: 'unpublish' })}>{version.status === 'unpublish_failed' ? messages.retryUnpublish : messages.unpublish}</Button> : canPublish && version ? <Button size="sm" aria-label={formatMessage(messages.publishBulletinFor, { language })} isDisabled={isPublicationPending(issue.status) || !canPublishVersion} onPress={() => setPublicationDialog({ locale, action: 'publish' })}>{messages.publish}</Button> : null}
                    </div>
                  </section>
                )
              })}
            </div>
            <div className="content-editor-actions">
              {canWrite && (issue.status === 'draft' || issue.status === 'unpublished') ? <AlertDialog trigger={<Button variant="danger">{messages.archiveIssue}</Button>} title={messages.archiveWeeklyTitle} description={messages.archiveWeeklyDescription} confirmLabel={messages.archive} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => changeArchive('archive')} /> : null}
              {canWrite && issue.status === 'archived' ? <AlertDialog trigger={<Button variant="secondary">{messages.restoreIssue}</Button>} title={messages.restoreWeeklyTitle} description={messages.restoreWeeklyDescription} confirmLabel={messages.restore} cancelLabel={messages.cancel} confirmVariant="primary" onConfirm={() => changeArchive('restore')} /> : null}
            </div>
          </Card.Content>
        </Card>
      ) : null}

      <Modal isOpen={Boolean(uploadDialog)} onOpenChange={(open) => !open && setUploadDialog(null)}>
        <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
          <Modal.Header><Modal.Heading>{messages.uploadWeeklyTitle}</Modal.Heading></Modal.Header>
          <Form onSubmit={(event) => void attachUpload(event)}>
            <Modal.Body className="modal-form-grid">
              <TextField isRequired value={uploadTitle} onChange={setUploadTitle}><Label>{messages.title}</Label><Input autoFocus /></TextField>
              <label className="cms-file-field"><span>{messages.pdfFile}</span><input aria-label={messages.pdfFile} accept="application/pdf,.pdf" type="file" onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)} /><span className="cms-file-picker"><FileText size={17} aria-hidden="true" />{uploadFile?.name ?? messages.choosePdf}</span></label>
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

function IssueStatus({ status, label }: { status: BulletinStatus; label: string }) {
  const tone = status === 'published' ? 'success' : isPublicationPending(status) ? 'warning' : status === 'unpublished' || status === 'unpublish_failed' ? 'danger' : 'neutral'
  return <StatusBadge tone={tone}>{label}</StatusBadge>
}
function isPublicationPending(status: BulletinStatus) { return status === 'publishing' || status === 'unpublishing' }
function isAssetActive(status: AssetStatus) { return status.scanStatus === 'pending' || (status.scanStatus === 'clean' && status.processingStatus === 'pending') }
function assetStatusLabel(status: AssetStatus, messages: ReturnType<typeof useLocale>['messages']) { return status.scanStatus === 'pending' ? messages.scanPending : status.scanStatus === 'clean' && status.processingStatus === 'pending' ? messages.processingPending : status.scanStatus === 'clean' ? messages.scanClean : status.scanStatus === 'infected' ? messages.scanInfected : messages.scanFailed }
function bulletinLocaleLabel(locale: BulletinLocale, messages: ReturnType<typeof useLocale>['messages']) { return locale === 'zh-Hant' ? messages.traditionalChinese : locale === 'zh-Hans' ? messages.simplifiedChinese : messages.english }
function bulletinStatusLabel(status: BulletinStatus, messages: ReturnType<typeof useLocale>['messages']) { return { draft: messages.draftStatus, publishing: messages.publishingStatus, published: messages.publishedStatus, unpublishing: messages.unpublishingStatus, unpublish_failed: messages.unpublishFailedStatus, unpublished: messages.unpublishedStatus, archived: messages.archivedStatus }[status] }
function formatMessage(template: string, values: Record<string, string>) { return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template) }
async function sha256(file: File) { const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('') }

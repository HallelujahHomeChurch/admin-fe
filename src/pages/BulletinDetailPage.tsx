import {BulletinNotificationStatus} from './BulletinNotificationStatus'
import {BulletinWatermarkLookup} from './BulletinWatermarkLookup'
import { accessCopy, useBulletinAccess } from './bulletin-access'
import { IconButton, AlertDialog, Button, DatePicker, Dialog, Form, Input, Label, Modal, ProgressBar, StatusBadge, Switch, TextField, useToast } from '@hallelujahhomechurch/ui'
import { ArrowLeft, CloudOff, Send, FileText, RotateCcw, Save, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker, useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import { startBoundedPolling } from '../lib/bounded-polling'
import { type AssetStatus, type BulletinIssue, type BulletinRevision, type BulletinStatus } from '../lib/cms-api'
import { fillBlankZhHans } from '../lib/zh-hans'
import { useLocale } from '../preferences/locale-context'
import { bulletinEditions, isBulletinEdition, localeMetadata, type BulletinEdition } from '../preferences/preferences'

const MAX_PDF_SIZE = 20 << 20
const API_UPLOAD_TIMEOUT_MS = 15_000
const FILE_UPLOAD_TIMEOUT_MS = 120_000
type UploadDialog = { locale: BulletinEdition } | null
type PublicationDialog = { locale: BulletinEdition; action: 'publish' | 'unpublish' } | null
type UploadStage = 'idle' | 'preparing' | 'uploading' | 'attaching'

export function BulletinDetailPage() {
  const { issueId } = useParams<{ issueId: string }>()
  const navigate = useNavigate()
  const { cmsApi, profile } = useAuth()
  const { messages, locale: uiLocale } = useLocale()
  const access = useBulletinAccess()
  const toast = useToast()
  const canWrite = hasPermission(profile, 'cms:write')
  const canUpload = canWrite && hasPermission(profile, 'assets:write')
  const canPublish = hasPermission(profile, 'cms:publish')
  const [issue, setIssue] = useState<BulletinIssue | null>(null)
  const [isLoading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [confirmReload, setConfirmReload] = useState(false)
  const [uploadDialog, setUploadDialog] = useState<UploadDialog>(null)
  const [publicationDialog, setPublicationDialog] = useState<PublicationDialog>(null)
  const [notifySubscribers, setNotifySubscribers] = useState(true)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadSubtitle, setUploadSubtitle] = useState('')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadStage, setUploadStage] = useState<UploadStage>('idle')
  const [isSaving, setSaving] = useState(false)
  const [titles, setTitles] = useState<Partial<Record<BulletinEdition, string>>>({})
  const [subtitles, setSubtitles] = useState<Partial<Record<BulletinEdition, string>>>({})
  const [issueNumber, setIssueNumber] = useState('')
  const [issueDate, setIssueDate] = useState<string | null>(null)
  const [revisions, setRevisions] = useState<BulletinRevision[]>([])
  const [isLoadingRevisions, setLoadingRevisions] = useState(false)
  const [assetStatuses, setAssetStatuses] = useState<Record<string, AssetStatus>>({})
  const [assetStatusError, setAssetStatusError] = useState<string | null>(null)
  const [assetPollingRevision, setAssetPollingRevision] = useState(0)
  const allowNavigation = useRef(false)
  const pollingIssueID = issue?.id
  const pollingIssueStatus = issue?.status
  const assetPollingKey = issue?.versions.filter((version) => isBulletinEdition(version.locale)).map((version) => version.pdfAssetId).filter(Boolean).sort().join(',') ?? ''
  const metadataDirty = Boolean(issue && issueDate && (Number(issueNumber) !== issue.issueNumber || issueDate !== issue.issueDate))
  const versionsDirty = issue?.versions.some((version) => isBulletinEdition(version.locale) && ((titles[version.locale]?.trim() ?? '') !== version.title || (subtitles[version.locale]?.trim() ?? '') !== version.subtitle)) ?? false
  const hasLegacyEditions = issue?.versions.some((version) => !isBulletinEdition(version.locale)) ?? false
  const isDirty = useMemo(() => metadataDirty || bulletinEditions.some((locale) => {
    const version = issue?.versions.find((item) => item.locale === locale)
    return (titles[locale] ?? '') !== (version?.title ?? '') || (subtitles[locale] ?? '') !== (version?.subtitle ?? '')
  }), [issue, metadataDirty, subtitles, titles])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !allowNavigation.current && isDirty && currentLocation.pathname !== nextLocation.pathname)

  useEffect(() => {
    if (!issueId) { setError(messages.loadBulletinsError); setLoading(false); return }
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    allowNavigation.current = false
    void cmsApi.getBulletin(issueId, controller.signal).then(replaceIssue).catch(() => {
      if (!controller.signal.aborted) setError(messages.loadBulletinsError)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, issueId, messages.loadBulletinsError, reloadKey])

  useEffect(() => {
    if (!isDirty) return
    const preventDataLoss = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', preventDataLoss)
    return () => window.removeEventListener('beforeunload', preventDataLoss)
  }, [isDirty])

  useEffect(() => {
    if (!pollingIssueID || !pollingIssueStatus || !isPublicationPending(pollingIssueStatus)) return
    return startBoundedPolling({
      poll: async (signal) => {
        const next = await cmsApi.getBulletin(pollingIssueID, signal)
        replaceIssue(next)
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

  function openUpload(locale: BulletinEdition) {
    const version = issue?.versions.find((item) => item.locale === locale)
    const source = { title: titles['zh-Hant'] ?? issue?.versions.find((item) => item.locale === 'zh-Hant')?.title ?? '', subtitle: subtitles['zh-Hant'] ?? issue?.versions.find((item) => item.locale === 'zh-Hant')?.subtitle ?? '' }
    const metadata = locale === 'zh-Hans' ? fillBlankZhHans(source, { title: titles[locale] ?? version?.title ?? '', subtitle: subtitles[locale] ?? version?.subtitle ?? '' }, ['title', 'subtitle']) : { title: titles[locale] ?? version?.title ?? '', subtitle: subtitles[locale] ?? version?.subtitle ?? '' }
    setUploadDialog({ locale })
    setUploadTitle(metadata.title)
    setUploadSubtitle(metadata.subtitle)
    setUploadFile(null)
    setUploadStage('idle')
  }

  async function attachUpload(event: React.FormEvent) {
    event.preventDefault()
    if (!canUpload || !issue || !uploadDialog || !uploadFile || !uploadTitle.trim()) return
    if (uploadFile.type !== 'application/pdf' || uploadFile.size <= 0 || uploadFile.size > MAX_PDF_SIZE) { setError(messages.pdfValidationError); return }
    setUploadStage('preparing')
    setError(null)
    try {
      const checksumSha256 = await sha256(uploadFile)
      const source = { title: titles['zh-Hant'] ?? issue.versions.find((item) => item.locale === 'zh-Hant')?.title ?? '', subtitle: subtitles['zh-Hant'] ?? issue.versions.find((item) => item.locale === 'zh-Hant')?.subtitle ?? '' }
      const metadata = uploadDialog.locale === 'zh-Hans' ? fillBlankZhHans(source, { title: uploadTitle, subtitle: uploadSubtitle }, ['title', 'subtitle']) : { title: uploadTitle, subtitle: uploadSubtitle }
      const input = { locale: uploadDialog.locale, title: metadata.title.trim(), subtitle: metadata.subtitle.trim(), fileName: uploadFile.name, mimeType: 'application/pdf' as const, sizeBytes: uploadFile.size, checksumSha256 }
      const created = await cmsApi.createBulletinUpload(issue.id, { locale: uploadDialog.locale, fileName: uploadFile.name, mimeType: 'application/pdf', sizeBytes: uploadFile.size }, crypto.randomUUID(), AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
      setUploadStage('uploading')
      await cmsApi.uploadFile(created.uploadTarget, uploadFile, AbortSignal.timeout(FILE_UPLOAD_TIMEOUT_MS))
      setUploadStage('attaching')
      let updated: BulletinIssue
      try {
        updated = await cmsApi.completeBulletinUpload(issue.id, created.asset.id, issue.version, input, AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
      } catch (nextError) {
        if (!isVersionConflict(nextError)) throw nextError
        const latest = await cmsApi.getBulletin(issue.id, AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
        updated = await cmsApi.completeBulletinUpload(issue.id, created.asset.id, latest.version, input, AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
      }
      replaceIssue(updated, { preserveDraft: true, resetLocale: uploadDialog.locale })
      setUploadDialog(null)
      toast.add({ message: messages.pdfAttached, tone: 'success' })
    } catch (nextError) {
      setError(isTimeoutError(nextError) ? messages.uploadPdfTimeout : messages.uploadPdfError)
    } finally {
      setUploadStage('idle')
    }
  }

  async function changePublication() {
    if (!canPublish || !access.stable || !issue || !publicationDialog || isDirty) return
    const { locale, action } = publicationDialog
    setSaving(true)
    setError(null)
    try {
      const shouldNotify = action === 'publish' && notifySubscribers
      if (action === 'publish') await cmsApi.publishBulletin(issue.id, issue.version, locale, { notifySubscribers: shouldNotify })
      else await cmsApi.unpublishBulletin(issue.id, issue.version, locale)
      replaceIssue(await cmsApi.getBulletin(issue.id))
      setPublicationDialog(null)
      toast.add({ message: action === 'publish' ? (shouldNotify ? messages.publicationStartedWithNotification : messages.publicationStarted) : messages.unpublishingStarted, tone: 'success' })
    } catch {
      setError(action === 'publish' ? messages.publishBulletinError : messages.unpublishBulletinError)
    } finally {
      setSaving(false)
    }
  }

  function openPublication(locale: BulletinEdition, action: 'publish' | 'unpublish') {
    if (isDirty) return
    setNotifySubscribers(action === 'publish' && (issue?.notificationStatus === 'not_requested' || issue?.notificationStatus === 'failed'))
    setPublicationDialog({ locale, action })
  }

  async function saveDraft() {
    if (!canWrite || !issue) return
    setSaving(true)
    setError(null)
    try {
      let next = issue
      const number = Number(issueNumber)
      if (Number.isInteger(number) && number > 0 && issueDate && (number !== issue.issueNumber || issueDate !== issue.issueDate)) {
        next = await cmsApi.updateBulletin(issue.id, next.version, number, issueDate)
      }
      for (const version of issue.versions) {
        if (!isBulletinEdition(version.locale)) continue
        const source = { title: titles['zh-Hant'] ?? '', subtitle: subtitles['zh-Hant'] ?? '' }
        const metadata = version.locale === 'zh-Hans' ? fillBlankZhHans(source, { title: titles[version.locale] ?? '', subtitle: subtitles[version.locale] ?? '' }, ['title', 'subtitle']) : { title: titles[version.locale] ?? '', subtitle: subtitles[version.locale] ?? '' }
        const title = metadata.title.trim()
        const subtitle = metadata.subtitle.trim()
        if (title && (title !== version.title || subtitle !== version.subtitle)) next = await cmsApi.updateBulletinVersion(issue.id, version.locale, next.version, title, subtitle)
      }
      replaceIssue(next)
      toast.add({ message: messages.saveDraftSuccess, tone: 'success' })
    } catch {
      setError(messages.saveDraftError)
    } finally {
      setSaving(false)
    }
  }

  async function deleteVersion(locale: BulletinEdition) {
    if (!access.stable || !canWrite || !issue) return
    try {
      replaceIssue(await cmsApi.deleteBulletinVersion(issue.id, locale, issue.version), { preserveDraft: true, resetLocale: locale })
      toast.add({ message: messages.pdfRemoved, tone: 'success' })
    } catch { setError(messages.removePdfError) }
  }

  async function deleteIssue() {
    if (!access.stable || !canWrite || !issue || hasLegacyEditions) return
    try {
      await cmsApi.deleteBulletin(issue.id, issue.version)
      toast.add({ message: messages.issueDeleted, tone: 'success' })
      allowNavigation.current = true
      navigate('/content/bulletins', { replace: true })
    } catch { setError(messages.deleteIssueError) }
  }

  async function loadRevisions() {
    if (!issue) return
    setLoadingRevisions(true)
    try { setRevisions(await cmsApi.listBulletinRevisions(issue.id)) }
    catch { setError(messages.loadRevisionError) }
    finally { setLoadingRevisions(false) }
  }

  async function restoreRevision(revision: BulletinRevision) {
    if (!access.stable || !issue || !canWrite || isDirty || hasLegacyEditions || revision.snapshot.versions.some((version) => !isBulletinEdition(version.locale))) return
    try {
      replaceIssue(await cmsApi.restoreBulletinRevision(issue.id, revision.version, issue.version))
      toast.add({ message: formatMessage(messages.revisionRestored, { version: String(revision.version) }), tone: 'success' })
    } catch { setError(messages.restoreRevisionError) }
  }

  function replaceIssue(next: BulletinIssue, { preserveDraft = false, resetLocale }: { preserveDraft?: boolean; resetLocale?: BulletinEdition } = {}) {
    setIssue(next)
    const saved = Object.fromEntries(next.versions.map((version) => [version.locale, version]))
    const preserveLocale = (locale: BulletinEdition) => preserveDraft && locale !== resetLocale
    setTitles((current) => Object.fromEntries(bulletinEditions.map((locale) => [locale, preserveLocale(locale) ? current[locale] ?? saved[locale]?.title ?? '' : saved[locale]?.title ?? ''])))
    setSubtitles((current) => Object.fromEntries(bulletinEditions.map((locale) => [locale, preserveLocale(locale) ? current[locale] ?? saved[locale]?.subtitle ?? '' : saved[locale]?.subtitle ?? ''])))
    if (!preserveDraft) {
      setIssueNumber(next.issueNumber ? String(next.issueNumber) : '')
      setIssueDate(next.issueDate)
    }
    if (preserveDraft) return
  }

  function reloadTranslationSource() {
    setConfirmReload(false)
    setReloadKey((key) => key + 1)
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

  const hasPublishedVersion = issue?.versions.some((version) => version.status === 'published') ?? false
  const canEditMetadata = canWrite && !hasPublishedVersion && !isPublicationPending(issue?.status ?? 'draft')
  const canSave = Boolean(issue && Number.isInteger(Number(issueNumber)) && Number(issueNumber) > 0 && issueDate && (metadataDirty || versionsDirty))

  return (
    <section className="page-stack">
      {access.error ? <p role="alert">{accessCopy[uiLocale].error} <Button onPress={access.refresh}>{accessCopy[uiLocale].retry}</Button></p> : access.state && !access.state.effectiveEnabled ? <p role="status">{access.state.status === 'disabled' ? (access.state.membershipEnabled ? accessCopy[uiLocale].paused : uiLocale === 'en' ? 'Bulletin downloads are closed.' : uiLocale === 'zh-Hans' ? '周报下载已关闭。' : '週報下載已關閉。') : access.state.status === 'failed' ? accessCopy[uiLocale].failed : accessCopy[uiLocale].progress} <Button variant="ghost" onPress={() => navigate('/content/bulletins')}>{messages.weeklyBulletins}</Button></p> : null}
      <header className="editor-page-header"><Button aria-label={messages.back} className="mobile-icon-action" variant="ghost" onPress={() => navigate('/content/bulletins')}><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Button><div className="editor-title-group"><h1>{issue?.issueNumber ? formatMessage(messages.issueNumberTitle, { number: String(issue.issueNumber) }) : issue?.issueDate ?? messages.weeklyBulletins}</h1>{issue ? <IssueStatus status={issue.status} label={bulletinStatusLabel(issue.status, messages)} /> : null}</div><div className="editor-header-actions">{issue ? <Dialog trigger={<span title={messages.revisions}><IconButton aria-label={messages.revisions}  variant="outline" onPress={() => void loadRevisions()} icon={<RotateCcw size={16} aria-hidden="true" />} /></span>} title={messages.revisionHistory}>{isLoadingRevisions ? <p>{messages.loadingRevisions}</p> : revisions.length ? revisions.map((revision) => { const hasLegacyRevision = revision.snapshot.versions.some((version) => !isBulletinEdition(version.locale)); return <div className="revision-row" key={revision.version}><span>{messages.version} {revision.version}</span>{hasLegacyRevision ? <StatusBadge tone="warning">{messages.legacyBulletinEditionsFound}</StatusBadge> : null}<Button variant="secondary" isDisabled={!access.stable || isDirty || hasLegacyEditions || hasLegacyRevision} onPress={() => void restoreRevision(revision)}>{messages.restore}</Button></div> }) : <p>{messages.noRevisions}</p>}</Dialog> : null}{issue && canWrite ? <span title={messages.saveDraft}><IconButton aria-label={messages.saveDraft}  isDisabled={isSaving || !canSave} onPress={() => void saveDraft()} icon={<Save size={16} aria-hidden="true" />} /></span> : null}</div></header>
      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => isDirty ? setConfirmReload(true) : reloadTranslationSource()}>{messages.retry}</Button></div> : null}

      {issue ? <BulletinNotificationStatus key={issue.id} issueId={issue.id} version={issue.version} pending={issue.notificationStatus === 'pending' || issue.notificationStatus === 'queued'} /> : null}
      <BulletinWatermarkLookup key={`${profile?.id}:${profile?.permissions?.join(',')}`} />
      {isLoading ? <p>{messages.loadingIssues}</p> : issue ? (
        <div className="bulletin-editor-body">
          {hasLegacyEditions ? <div className="error-notice" role="alert">{messages.legacyBulletinEditionsWarning}</div> : null}
          <section className="bulletin-editor-section" aria-labelledby="bulletin-basics-title">
            <h2 id="bulletin-basics-title">{messages.basicSettings}</h2>
            {canEditMetadata ? <div className="bulletin-basic-fields">
              <TextField isRequired value={issueNumber} onChange={setIssueNumber}><Label>{messages.issueNumber}</Label><Input inputMode="numeric" pattern="[0-9]*" /></TextField>
              <DatePicker label={messages.issueDate} value={issueDate} onChange={setIssueDate} isRequired labels={{ calendar: messages.issueDate, previous: messages.previous, next: messages.next }} />
            </div> : <dl className="bulletin-basic-summary">
              <div><dt>{messages.issueNumber}</dt><dd>{issue.issueNumber ?? messages.none}</dd></div>
              <div><dt>{messages.issueDate}</dt><dd>{issue.issueDate}</dd></div>
            </dl>}
          </section>
          <section className="bulletin-editor-section" aria-labelledby="bulletin-versions-title">
            <h2 id="bulletin-versions-title">{messages.pdfVersions}</h2>
            {assetStatusError ? <p className="form-error" role="alert">{assetStatusError}</p> : null}
            <div className="cms-locale-list">
              {bulletinEditions.map((locale) => {
                const language = bulletinLocaleLabel(locale, messages)
                const version = issue.versions.find((item) => item.locale === locale)
                const assetStatus = version?.pdfAssetId ? assetStatuses[version.pdfAssetId] : undefined
                const canPublishVersion = assetStatus?.scanStatus === 'clean' && (assetStatus.processingStatus === 'ready' || assetStatus.processingStatus === 'not_required')
                return (
                  <section className="cms-locale-row" key={locale}>
                    <div className="cms-locale-heading">
                      <strong>{language}</strong>
                      {version ? <IssueStatus status={version.status} label={bulletinStatusLabel(version.status, messages)} /> : <StatusBadge>{messages.notUploaded}</StatusBadge>}
                    </div>
                    <div className="cms-locale-main">
                      <div className="cms-locale-fields"><label className="content-field"><span>{messages.title}</span><input value={titles[locale] ?? ''} disabled={!version || !canWrite || isPublicationPending(issue.status)} placeholder={messages.optional} onChange={(event) => setTitles((current) => ({ ...current, [locale]: event.target.value }))} /></label><label className="content-field"><span>{messages.subtitle}</span><input value={subtitles[locale] ?? ''} disabled={!version || !canWrite || isPublicationPending(issue.status)} placeholder={messages.optional} onChange={(event) => setSubtitles((current) => ({ ...current, [locale]: event.target.value }))} /></label></div>
                      <div className="cms-file-meta">
                        <FileText size={16} aria-hidden="true" />
                        <span className="cms-file-name" title={version?.pdfFileName}>{version?.pdfFileName ?? messages.noPdfAttached}</span>
                        {assetStatus ? <StatusBadge tone={assetStatusTone(assetStatus)}>{assetStatusLabel(assetStatus, messages)}</StatusBadge> : version ? <span>{messages.checkingAssetStatus}</span> : null}
                      </div>
                      {assetStatus && isAssetActive(assetStatus) ? <span className="cms-file-status-hint">{messages.scanUsuallyCompletesSoon}</span> : null}
                    </div>
                    <div className="cms-locale-actions">
                      {canUpload ? <Button size="sm" variant="outline" isDisabled={isPublicationPending(issue.status)} aria-label={formatMessage(messages.uploadPdfFor, { language })} onPress={() => openUpload(locale)}><Upload size={15} aria-hidden="true" />{version ? messages.replace : messages.upload}</Button> : null}
                      {canWrite && version && version.status !== 'published' && !isPublicationPending(version.status) ? <AlertDialog trigger={<Button size="sm" variant="danger" isDisabled={!access.stable}>{messages.remove}</Button>} title={messages.removePdfTitle} description={messages.removePdfDescription} confirmLabel={messages.remove} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => deleteVersion(locale)} /> : null}
                      {canUpload && version?.pdfAssetId && assetStatus?.retryable ? <Button size="sm" variant="outline" onPress={() => void retryAssetScan(version.pdfAssetId!)}>{messages.retry}</Button> : null}
                      {canPublish && (version?.status === 'published' || version?.status === 'unpublish_failed') ? <IconButton icon={<CloudOff size={16} aria-hidden="true" />} size="sm" variant="danger" aria-label={formatMessage(version.status === 'unpublish_failed' ? messages.retryUnpublishBulletinFor : messages.unpublishBulletinFor, { language })} isDisabled={!access.stable || isDirty} onPress={() => openPublication(locale, 'unpublish')} /> : canPublish && version ? <IconButton icon={<Send size={16} aria-hidden="true" />} size="sm" aria-label={formatMessage(messages.publishBulletinFor, { language })} isDisabled={!access.stable || isDirty || isPublicationPending(issue.status) || !canPublishVersion} onPress={() => openPublication(locale, 'publish')} /> : null}
                    </div>
                  </section>
                )
              })}
            </div>
          </section>
          <div className="content-editor-actions">
            {canWrite && !hasLegacyEditions && !hasPublishedVersion && !isPublicationPending(issue.status) ? <AlertDialog trigger={<Button variant="danger" isDisabled={!access.stable}>{messages.delete}</Button>} title={messages.deleteIssueTitle} description={messages.deleteIssueDescription} confirmLabel={messages.delete} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={deleteIssue} /> : null}
          </div>
        </div>
      ) : null}

      <Modal isOpen={Boolean(uploadDialog)} onOpenChange={(open) => !open && setUploadDialog(null)}>
        <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
          <Modal.Header><Modal.Heading>{messages.uploadWeeklyTitle}</Modal.Heading></Modal.Header>
          <Form onSubmit={(event) => void attachUpload(event)}>
            <Modal.Body className="modal-form-grid">
              <TextField isRequired value={uploadTitle} onChange={setUploadTitle}><Label>{messages.title}</Label><Input autoFocus /></TextField>
              <TextField value={uploadSubtitle} onChange={setUploadSubtitle}><Label>{messages.subtitle}</Label><Input /></TextField>
              <label className="cms-file-field"><span>{messages.pdfFile}</span><input aria-label={messages.pdfFile} accept="application/pdf,.pdf" type="file" onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)} /><span className="cms-file-picker"><FileText size={17} aria-hidden="true" />{uploadFile?.name ?? messages.choosePdf}</span></label>
              {uploadStage !== 'idle' ? <div className="upload-progress"><ProgressBar isIndeterminate aria-label={uploadStageLabel(uploadStage, messages)} size="sm"><ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track></ProgressBar><span>{uploadStageLabel(uploadStage, messages)}</span></div> : null}
            </Modal.Body>
            <Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary" isDisabled={uploadStage !== 'idle'}>{messages.cancel}</Button><Button type="submit" isPending={uploadStage !== 'idle'} isDisabled={!uploadFile || !uploadTitle.trim()}>{messages.uploadAndAttach}</Button></Modal.Footer>
          </Form>
        </Modal.Dialog></Modal.Container></Modal.Backdrop>
      </Modal>

      <Modal isOpen={Boolean(publicationDialog)} onOpenChange={(open) => !open && setPublicationDialog(null)}>
        <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
          <Modal.Header><Modal.Heading>{publicationDialog ? formatMessage(publicationDialog.action === 'publish' ? messages.publishBulletinTitle : messages.unpublishBulletinTitle, { language: bulletinLocaleLabel(publicationDialog.locale, messages) }) : ''}</Modal.Heading></Modal.Header>
          <Modal.Body className="modal-form-grid">
            <p className="modal-copy">{publicationDialog?.action === 'publish' ? messages.publishBulletinDescription : messages.unpublishBulletinDescription}</p>
            {publicationDialog?.action === 'publish' ? issue?.notificationStatus === 'skipped' ? <p className="modal-copy">{accessCopy[uiLocale].skipped}</p> : issue?.notificationStatus === 'queued' || issue?.notificationStatus === 'pending'
              ? <p className="modal-copy">{messages.bulletinNotificationAlreadyQueued}</p>
              : <Switch label={messages.notifySubscribers} description={issue?.notificationStatus === 'failed' ? messages.retryBulletinNotificationDescription : messages.notifySubscribersDescription} isSelected={notifySubscribers} onChange={setNotifySubscribers} />
              : null}
          </Modal.Body>
          <Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary">{messages.cancel}</Button><Button variant={publicationDialog?.action === 'unpublish' ? 'danger' : 'primary'} isPending={isSaving} onPress={() => void changePublication()}>{publicationDialog?.action === 'unpublish' ? messages.unpublish : messages.publish}</Button></Modal.Footer>
        </Modal.Dialog></Modal.Container></Modal.Backdrop>
      </Modal>
      <AlertDialog
        isOpen={blocker.state === 'blocked'}
        onOpenChange={(isOpen) => { if (!isOpen && blocker.state === 'blocked') blocker.reset() }}
        title={messages.discardChangesTitle}
        description={messages.unsavedChangesDescription}
        confirmLabel={messages.discardChanges}
        cancelLabel={messages.keepEditing}
        confirmVariant="danger"
        onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed() }}
      />
      <AlertDialog isOpen={confirmReload} onOpenChange={setConfirmReload} title={messages.discardChangesTitle} description={messages.unsavedChangesDescription} confirmLabel={messages.discardChanges} cancelLabel={messages.keepEditing} confirmVariant="danger" onConfirm={reloadTranslationSource} />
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
function assetStatusTone(status: AssetStatus) { return status.scanStatus === 'clean' && status.processingStatus !== 'pending' ? 'success' as const : status.scanStatus === 'infected' || status.scanStatus === 'failed' ? 'danger' as const : 'warning' as const }
function bulletinLocaleLabel(locale: BulletinEdition, _messages: ReturnType<typeof useLocale>['messages']) { return localeMetadata.find((item) => item.code === locale)!.nativeLabel }
function bulletinStatusLabel(status: BulletinStatus, messages: ReturnType<typeof useLocale>['messages']) { return { draft: messages.draftStatus, publishing: messages.publishingStatus, published: messages.publishedStatus, unpublishing: messages.unpublishingStatus, unpublish_failed: messages.unpublishFailedStatus, unpublished: messages.unpublishedStatus }[status] }
function formatMessage(template: string, values: Record<string, string>) { return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template) }
async function sha256(file: File) { const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('') }
function isVersionConflict(error: unknown) { return typeof error === 'object' && error !== null && 'status' in error && error.status === 409 }
function isTimeoutError(error: unknown) { return error instanceof DOMException && error.name === 'TimeoutError' }
function uploadStageLabel(stage: Exclude<UploadStage, 'idle'>, messages: ReturnType<typeof useLocale>['messages']) { return stage === 'preparing' ? messages.preparingPdf : stage === 'uploading' ? messages.uploadingPdf : messages.attachingPdf }

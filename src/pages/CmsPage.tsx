import { NoFilterMatches } from '../components/patterns/NoFilterMatches'
import {useOnlineCopy} from './bulletins/online-copy'
import {bulletinChecksum,validBulletinPDF} from './bulletins/bulletin-file'
import {writePendingUpload,clearPendingUpload,type PendingBulletinUpload} from './bulletins/pending-bulletin-upload'
import {bulletinDeleteError} from './bulletins/bulletin-deletion'
import { AlertDialog, Button, DataTableFrame, DatePicker, Form, Input, Label, Modal, PaginationBar, Select, SortableColumnHeader, StatusBadge, TextField, useToast } from '@hallelujahhomechurch/ui'
import { Pencil, Plus, ScanSearch, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { AdminListPageLayout } from '../components/patterns'
import { hasPermission } from '../lib/access-control'
import type { BulletinIssue, BulletinStatus } from '../lib/cms-api'
import { useUnsavedChanges } from '../lib/use-unsaved-changes'
import { useLocale } from '../preferences/locale-context'
import { isBulletinEdition } from '../preferences/preferences'
import {BulletinLearningRules} from './bulletins/BulletinLearningRules'

const DEFAULT_PAGE_SIZE = 20
const PAGE_SIZES = [20, 50, 100]
const bulletinStatuses: BulletinStatus[] = ['draft', 'publishing', 'published', 'unpublishing', 'unpublish_failed', 'unpublished']
type BulletinSort = 'issueNumber' | 'date' | 'title' | 'languages' | 'status' | 'updated'

export function CmsPage() {
  const { cmsApi, profile } = useAuth()
  const { messages, locale } = useLocale()
  const onlineCopy=useOnlineCopy()
  const toast = useToast()
  const navigate = useNavigate()
  const canWrite = hasPermission(profile, 'cms:bulletins:write')
  const canInvestigate = hasPermission(profile, 'cms:bulletins:investigate')
  const [searchParams, setSearchParams] = useSearchParams()
  const page = positiveInteger(searchParams.get('page'), 1)
  const requestedPageSize = positiveInteger(searchParams.get('page_size'), DEFAULT_PAGE_SIZE)
  const pageSize = PAGE_SIZES.includes(requestedPageSize) ? requestedPageSize : DEFAULT_PAGE_SIZE
  const requestedStatus = searchParams.get('status')
  const status = isBulletinStatus(requestedStatus) ? requestedStatus : undefined
  const query = searchParams.get('q')?.trim() ?? ''
  const sort = bulletinSort(searchParams.get('sort'))
  const direction = searchParams.get('direction') === 'asc' ? 'asc' : 'desc'
  const [issues, setIssues] = useState<BulletinIssue[]>([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [isCreateOpen, setCreateOpen] = useState(false)
  const [issueDate, setIssueDate] = useState<string | null>(null)
  const [issueNumber, setIssueNumber] = useState('')
  const [pdf,setPdf]=useState<File|null>(null)
  const [title,setTitle]=useState('')
  const [subtitle,setSubtitle]=useState('')
  const [automatic,setAutomatic]=useState(true)
  const creationKey=useRef(crypto.randomUUID())
  const [createdDraft,setCreatedDraft]=useState<BulletinIssue|null>(null)
  const [retryAttachment,setRetryAttachment]=useState<PendingBulletinUpload|null>(null)
  const [isSaving, setSaving] = useState(false)
  const [learningBusy,setLearningBusy]=useState(false)
  const number = positiveInteger(issueNumber, 0)
  const requiresPdf = number >= 1739
  const requiresPdfMetadata = requiresPdf || pdf !== null
  const canCreate = Boolean(issueDate && number && (!requiresPdf || pdf) && (!requiresPdfMetadata || title.trim()))
  const { dialog, confirmDiscard, allowNavigation } = useUnsavedChanges(
    isCreateOpen && (issueDate !== null || issueNumber !== '' || pdf !== null || title !== '' || subtitle !== ''),
    learningBusy || isSaving,
  )
  function resetCreate() {
    setCreateOpen(false)
    setIssueDate(null)
    setIssueNumber('')
    setPdf(null)
    setTitle('')
    setSubtitle('')
    setCreatedDraft(null)
    setRetryAttachment(null)
    creationKey.current = crypto.randomUUID()
  }
  function closeCreate() {
    if (isSaving) return
    confirmDiscard(resetCreate)
  }
  const requestSequence = useRef(0)
  const updateSearchParams = useCallback((updates: { page?: number; pageSize?: number; status?: string; sort?: BulletinSort; direction?: 'asc' | 'desc' }) => {
    const next = new URLSearchParams(searchParams)
    if (updates.page !== undefined) setOptionalParam(next, 'page', updates.page === 1 ? '' : String(updates.page))
    if (updates.pageSize !== undefined) setOptionalParam(next, 'page_size', updates.pageSize === DEFAULT_PAGE_SIZE ? '' : String(updates.pageSize))
    if (updates.status !== undefined) setOptionalParam(next, 'status', updates.status)
    if (updates.sort !== undefined) setOptionalParam(next, 'sort', updates.sort === 'issueNumber' ? '' : updates.sort)
    if (updates.direction !== undefined) setOptionalParam(next, 'direction', updates.direction === 'desc' ? '' : updates.direction)
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])
  const changeSort = (key: BulletinSort, firstDirection: 'asc' | 'desc' = 'asc') => updateSearchParams({ sort: key, direction: sort === key ? (direction === 'asc' ? 'desc' : 'asc') : firstDirection, page: 1 })

  useEffect(() => {
    const controller = new AbortController()
    const sequence = ++requestSequence.current
    setIsLoading(true)
    setError(null)
    void cmsApi.listBulletins({ page, pageSize, status, query: query || undefined, sort, direction, signal: controller.signal }).then((response) => {
      if (sequence !== requestSequence.current) return
      setIssues(response.data)
      setTotal(response.meta.total)
      const lastPage = Math.max(1, Math.ceil(response.meta.total / pageSize))
      if (page > lastPage) updateSearchParams({ page: lastPage })
    }).catch((nextError: unknown) => {
      if (sequence === requestSequence.current && !isAbortError(nextError)) setError(messages.loadBulletinsError)
    }).finally(() => {
      if (sequence === requestSequence.current && !controller.signal.aborted) setIsLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, direction, messages.loadBulletinsError, page, pageSize, query, reloadKey, sort, status, updateSearchParams])

  async function createIssue(event: React.FormEvent) {
    event.preventDefault()
    if (!canWrite || isSaving || !issueDate || !canCreate) return
    if(pdf&&!validBulletinPDF(pdf)){setError(messages.pdfValidationError);return}
    setSaving(true)
    let created:BulletinIssue|undefined
    let pending:PendingBulletinUpload|undefined
    let attachmentSent=false
    try {
      setError(null)
      created = createdDraft??await cmsApi.createBulletin(number, issueDate, creationKey.current)
      setCreatedDraft(created)
      if(retryAttachment){
        pending=retryAttachment;attachmentSent=true
        setRetryAttachment(pending)
        await cmsApi.completeBulletinUpload(pending.issueId,pending.assetId,pending.version,pending.input,AbortSignal.timeout(15_000))
      }else if(pdf){
        const input = {
          series: 'general' as const,
          locale: 'zh-Hant' as const,
          title: title.trim(),
          subtitle: subtitle.trim(),
          fileName: pdf.name,
          mimeType: 'application/pdf' as const,
          sizeBytes: pdf.size,
          checksumSha256: await bulletinChecksum(pdf),
          autoPublish: requiresPdf && automatic && hasPermission(profile, 'cms:bulletins:publish'),
          notifySubscribers: false,
        }
        const upload=await cmsApi.createBulletinUpload(created.id,{series:input.series,locale:input.locale,fileName:pdf.name,mimeType:input.mimeType,sizeBytes:pdf.size},crypto.randomUUID(),AbortSignal.timeout(15_000))
        await cmsApi.uploadFile(upload.uploadTarget,pdf,AbortSignal.timeout(120_000))
        pending={accountId:profile?.id??'',issueId:created.id,assetId:upload.asset.id,version:created.version,input}
        if(input.autoPublish&&!writePendingUpload(pending))throw new Error('request persistence unavailable')
        attachmentSent=true
        setRetryAttachment(pending)
        await cmsApi.completeBulletinUpload(created.id,upload.asset.id,created.version,input,AbortSignal.timeout(15_000))
        clearPendingUpload(pending)
      }
      const id=created.id
      resetCreate()
      allowNavigation(() => navigate(`/content/bulletins/${id}`))
    } catch {
      if(created){
        const id=created.id
        if(attachmentSent&&pending?.input.autoPublish)allowNavigation(()=>navigate(`/content/bulletins/${id}`))
        else setError(locale==='en'?'Upload not completed. Your details are kept here; please retry.':'上傳尚未完成，已保留填寫內容，請重試。')
      }else toast.add({ message: messages.createIssueError, tone: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  async function deleteIssue(issue: BulletinIssue) {
    if (issue.versions.some((version) => !isBulletinEdition(version))) return
    try {
      const sequence = requestSequence.current
      await cmsApi.deleteBulletin(issue.id, issue.version)
      if (sequence === requestSequence.current) {
        const lastPage = Math.max(1, Math.ceil((total - 1) / pageSize))
        // Drop the deleted row even if refreshing fails. Fill its gap from the next page.
        setIssues(current => current.filter(value => value.id !== issue.id))
        setTotal(current => Math.max(0, current - 1))
        if (page > lastPage) updateSearchParams({ page: lastPage })
        else if (page * pageSize < total) setReloadKey(key => key + 1)
      }
      toast.add({ message: messages.issueDeleted, tone: 'success' })
    } catch (error) {
      toast.add({ message: bulletinDeleteError(error,locale), tone: 'danger' })
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <>
      {dialog}
      <AdminListPageLayout
        className="bulletin-list-page"
        title={messages.weeklyBulletins}
        countLabel={`${total} ${messages.issues}`}
        headerActions={(
          <>
            <BulletinLearningRules onBusyChange={setLearningBusy}/>
            {canInvestigate ? <Button aria-label={messages.investigate} className="mobile-icon-action" variant="secondary" onPress={() => navigate('/content/bulletins/investigations')}><ScanSearch size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.investigate}</span></Button> : null}
            {canWrite ? <Button aria-label={messages.createIssue} className="mobile-icon-action" onPress={() => setCreateOpen(true)}><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.create}</span></Button> : null}
          </>
        )}
        toolbarLeft={(
          <>
            <Select label={messages.status} hideLabel items={[{ id: 'all', label: messages.allStatuses }, ...bulletinStatuses.map((value) => ({ id: value, label: bulletinStatusLabel(value, messages) }))]} selectedKey={status ?? 'all'} onSelectionChange={(key) => updateSearchParams({ status: key === 'all' ? '' : key, page: 1 })} />
            <Select label={messages.rowsPerPage} hideLabel items={PAGE_SIZES.map((size) => ({ id: String(size), label: String(size) }))} selectedKey={String(pageSize)} onSelectionChange={(key) => updateSearchParams({ pageSize: Number(key), page: 1 })} />
          </>
        )}
        notices={error && !isCreateOpen ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => setReloadKey((key) => key + 1)}>{messages.retry}</Button></div> : null}
      >
        <DataTableFrame className="cms-list-frame" footer={<PaginationBar countLabel={`${total} ${messages.issues}`} page={page} totalPages={totalPages} onPageChange={(nextPage) => updateSearchParams({ page: nextPage })} labels={{ previous: messages.previous, next: messages.next }} />}>
          <table className="data-table" aria-busy={isLoading}><thead><tr><SortableColumnHeader direction={sort === 'issueNumber' ? direction : undefined} onSort={() => changeSort('issueNumber', 'desc')}>{messages.issueNumber}</SortableColumnHeader><SortableColumnHeader direction={sort === 'date' ? direction : undefined} onSort={() => changeSort('date', 'desc')}>{messages.date}</SortableColumnHeader><SortableColumnHeader direction={sort === 'title' ? direction : undefined} onSort={() => changeSort('title')}>{messages.title}</SortableColumnHeader><SortableColumnHeader direction={sort === 'languages' ? direction : undefined} onSort={() => changeSort('languages', 'desc')}>{messages.languages}</SortableColumnHeader><SortableColumnHeader direction={sort === 'status' ? direction : undefined} onSort={() => changeSort('status')}>{messages.status}</SortableColumnHeader><SortableColumnHeader direction={sort === 'updated' ? direction : undefined} onSort={() => changeSort('updated', 'desc')}>{messages.recentlyUpdated}</SortableColumnHeader><th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{messages.selectItem}</span></th></tr></thead><tbody>
            {issues.map((issue) => { const title = issue.versions.find((version) => version.series === 'general' && version.locale === 'zh-Hant')?.title ?? issue.versions.find((version) => version.series === 'children' && version.locale === 'zh-Hant')?.title ?? ''; const hasLegacyEditions = issue.versions.some((version) => !isBulletinEdition(version)); const generalCount = issue.versions.filter((version) => isBulletinEdition(version) && version.series === 'general').length; const childrenCount = issue.versions.filter((version) => isBulletinEdition(version) && version.series === 'children').length; const canDelete = canWrite && !hasLegacyEditions && (issue.deletion?.allowed ?? (!issue.versions.some((version) => version.status === 'published') && !isPublicationPending(issue.status))); return <tr key={issue.id}><td><strong>{issue.issueNumber ?? messages.none}</strong></td><td>{issue.issueDate}</td><td data-column-kind="primary">{title}</td><td>{messages.generalBulletin} {generalCount}/3 · {messages.childrenBulletin} {childrenCount}/2{hasLegacyEditions ? <StatusBadge tone="warning">{messages.legacyBulletinEditionsFound}</StatusBadge> : null}</td><td><IssueStatus status={issue.status} label={issue.publicationOutcome?.status==='preparing'?(locale==='en'?'Preparing':'製作中'):issue.publicationOutcome?.status==='needs_attention'?(locale==='en'?'Needs attention':'需要處理'):issue.publicationOutcome?.status==='published'?messages.publishedStatus:issue.publicationOutcome?.status==='withdrawn'?messages.unpublishedStatus:bulletinStatusLabel(issue.status, messages)} /></td><td>{issue.updatedAt.slice(0, 10)}</td><td className="data-table-actions"><div className="table-row-actions"><Link className="table-icon-action" to={`/content/bulletins/${issue.id}`} aria-label={formatMessage(messages.viewBulletin, { date: issue.issueDate })}><Pencil size={16} aria-hidden="true" /></Link>{canDelete ? <AlertDialog trigger={<Button aria-label={messages.delete} className="table-icon-action table-icon-action--danger" size="sm" type="button" variant="ghost"><Trash2 size={16} aria-hidden="true" /></Button>} title={messages.deleteIssueTitle} description={messages.deleteIssueDescription} confirmLabel={messages.delete} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => deleteIssue(issue)} /> : null}</div></td></tr> })}
            {!isLoading && !error && !total && issues.length === 0 ? <tr><td className="empty-table-cell" colSpan={7}>{query || status ? <NoFilterMatches filters={['q','status']} /> : canWrite ? messages.createFirstIssue : messages.noContent}</td></tr> : null}
          </tbody></table>
        </DataTableFrame>
      </AdminListPageLayout>
      <Modal isOpen={isCreateOpen} onOpenChange={(open) => { if (open) setCreateOpen(true); else closeCreate() }}>
        <Modal.Backdrop className="modal-backdrop">
          <Modal.Container className="modal-container" placement="center">
            <Modal.Dialog className="modal-dialog">
              <Modal.Header><Modal.Heading>{messages.createWeeklyTitle}</Modal.Heading></Modal.Header>
              <Form onSubmit={(event) => void createIssue(event)}>
                <Modal.Body className="modal-form-grid">
                  <TextField isRequired isDisabled={isSaving || Boolean(createdDraft)} value={issueNumber} onChange={setIssueNumber}>
                    <Label>{messages.issueNumber}</Label>
                    <Input inputMode="numeric" pattern="[0-9]*" />
                  </TextField>
                  <DatePicker label={messages.issueDate} isDisabled={isSaving || Boolean(createdDraft)} value={issueDate} onChange={setIssueDate} isRequired labels={{ calendar: messages.issueDate, previous: messages.previous, next: messages.next }} />
                  {(requiresPdfMetadata || !number) && <>
                    <TextField isRequired isDisabled={isSaving || Boolean(retryAttachment)} value={title} onChange={setTitle}>
                      <Label>{messages.title}</Label>
                      <Input maxLength={200} />
                    </TextField>
                    <TextField isDisabled={isSaving || Boolean(retryAttachment)} value={subtitle} onChange={setSubtitle}>
                      <Label>{messages.subtitle}</Label>
                      <Input maxLength={300} />
                    </TextField>
                  </>}
                  <label className="content-field">
                    <span>{messages.pdfFile}</span>
                    <input type="file" accept="application/pdf,.pdf" disabled={isSaving || Boolean(retryAttachment)} aria-required={requiresPdf} onChange={event => setPdf(event.target.files?.[0] ?? null)} />
                  </label>
                  {requiresPdf && hasPermission(profile, 'cms:bulletins:publish') && <><label className="content-checkbox">
                    <input type="checkbox" aria-describedby="new-bulletin-auto-upload-hint" checked={automatic} disabled={isSaving || Boolean(retryAttachment)} onChange={event => setAutomatic(event.target.checked)} />
                    {onlineCopy.autoUpload}
                  </label><p id="new-bulletin-auto-upload-hint" className="cms-file-status-hint">{automatic?onlineCopy.autoUploadHint:onlineCopy.manualUploadHint}</p></>}
                  {error && <p role="alert">{error}</p>}
                </Modal.Body>
                <Modal.Footer className="modal-actions">
                  <Button variant="tertiary" isDisabled={isSaving} onPress={closeCreate}>{messages.cancel}</Button>
                  <Button type="submit" isPending={isSaving} isDisabled={!canCreate}>{pdf ? messages.upload : messages.create}</Button>
                </Modal.Footer>
              </Form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  )
}

function positiveInteger(value: string | null, fallback: number) { const parsed = Number(value); return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback }
function isBulletinStatus(value: string | null): value is BulletinStatus { return bulletinStatuses.some((status) => status === value) }
function bulletinSort(value: string | null): BulletinSort { return ['date', 'title', 'languages', 'status', 'updated'].includes(value ?? '') ? value as BulletinSort : 'issueNumber' }
function setOptionalParam(params: URLSearchParams, key: string, value: string) { if (value) params.set(key, value); else params.delete(key) }
function IssueStatus({ status, label }: { status: BulletinStatus; label: string }) { const tone = status === 'published' ? 'success' : isPublicationPending(status) ? 'warning' : status === 'unpublished' || status === 'unpublish_failed' ? 'danger' : 'neutral'; return <StatusBadge tone={tone}>{label}</StatusBadge> }
function isPublicationPending(status: BulletinStatus) { return status === 'publishing' || status === 'unpublishing' }
function bulletinStatusLabel(status: BulletinStatus, messages: ReturnType<typeof useLocale>['messages']) { return { draft: messages.draftStatus, publishing: messages.publishingStatus, published: messages.publishedStatus, unpublishing: messages.unpublishingStatus, unpublish_failed: messages.unpublishFailedStatus, unpublished: messages.unpublishedStatus }[status] }
function isAbortError(error: unknown) { return error instanceof DOMException && error.name === 'AbortError' }
function formatMessage(template: string, values: Record<string, string>) { return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template) }

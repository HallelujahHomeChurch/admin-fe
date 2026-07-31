import { Button, Card, Form, Input, Label, Modal, Pagination, Select, TextField } from '@hallelujahhomechurch/ui'
import { Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { StatusBadge } from '../components/StatusBadge'
import { hasPermission } from '../lib/access-control'
import type { BulletinStatus } from '../lib/cms-api'
import { useLocale } from '../preferences/locale-context'

const DEFAULT_PAGE_SIZE = 20
const PAGE_SIZES = [20, 50, 100]

export function CmsPage() {
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const navigate = useNavigate()
  const canWrite = hasPermission(profile, 'cms:write')
  const [searchParams, setSearchParams] = useSearchParams()
  const page = positiveInteger(searchParams.get('page'), 1)
  const requestedPageSize = positiveInteger(searchParams.get('page_size'), DEFAULT_PAGE_SIZE)
  const pageSize = PAGE_SIZES.includes(requestedPageSize) ? requestedPageSize : DEFAULT_PAGE_SIZE
  const requestedStatus = searchParams.get('status')
  const status = isBulletinStatus(requestedStatus) ? requestedStatus : undefined
  const [issues, setIssues] = useState<Awaited<ReturnType<typeof cmsApi.listBulletins>>['data']>([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [isCreateOpen, setCreateOpen] = useState(false)
  const [issueDate, setIssueDate] = useState('')
  const [isSaving, setSaving] = useState(false)
  const requestSequence = useRef(0)
  const updateSearchParams = useCallback((updates: { page?: number; pageSize?: number; status?: string }) => {
    const next = new URLSearchParams(searchParams)
    if (updates.page !== undefined) setOptionalParam(next, 'page', updates.page === 1 ? '' : String(updates.page))
    if (updates.pageSize !== undefined) setOptionalParam(next, 'page_size', updates.pageSize === DEFAULT_PAGE_SIZE ? '' : String(updates.pageSize))
    if (updates.status !== undefined) setOptionalParam(next, 'status', updates.status)
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  useEffect(() => {
    const controller = new AbortController()
    const sequence = ++requestSequence.current
    setIsLoading(true)
    setError(null)
    void cmsApi.listBulletins({ page, pageSize, status, signal: controller.signal }).then((response) => {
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
  }, [cmsApi, messages.loadBulletinsError, page, pageSize, reloadKey, status, updateSearchParams])

  async function createIssue(event: React.FormEvent) {
    event.preventDefault()
    if (!canWrite || !issueDate) return
    setSaving(true)
    setError(null)
    try {
      const created = await cmsApi.createBulletin(issueDate, crypto.randomUUID())
      setCreateOpen(false)
      setIssueDate('')
      navigate(`/content/bulletins/${created.id}`)
    } catch {
      setError(messages.createIssueError)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="page-stack">
      <header className="page-header">
        <h1>{messages.weeklyBulletins}</h1>
        {canWrite ? <div className="page-actions"><Button onPress={() => setCreateOpen(true)}><Plus size={17} aria-hidden="true" />{messages.createIssue}</Button></div> : null}
      </header>

      <div className="toolbar">
        <Select
          label={messages.status}
          items={[{ id: 'all', label: messages.allStatuses }, ...(['draft', 'publishing', 'published', 'unpublishing', 'unpublish_failed', 'unpublished', 'archived'] as BulletinStatus[]).map((value) => ({ id: value, label: bulletinStatusLabel(value, messages) }))]}
          selectedKey={status ?? 'all'}
          onSelectionChange={(key) => updateSearchParams({ status: key === 'all' ? '' : key, page: 1 })}
        />
        <Select
          label={messages.rowsPerPage}
          items={PAGE_SIZES.map((size) => ({ id: String(size), label: String(size) }))}
          selectedKey={String(pageSize)}
          onSelectionChange={(key) => updateSearchParams({ pageSize: Number(key), page: 1 })}
        />
      </div>

      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => setReloadKey((key) => key + 1)}>{messages.retry}</Button></div> : null}

      <Card className="table-card">
        <Card.Header>
          <Card.Title>{messages.weeklyBulletins}</Card.Title>
          <Card.Description>{isLoading ? messages.loadingIssues : `${total} ${messages.issues}`}</Card.Description>
        </Card.Header>
        <Card.Content>
          <div className="cms-table-scroll">
            <table className="data-table">
              <thead><tr><th>{messages.date}</th><th>{messages.languages}</th><th>{messages.status}</th><th className="data-table-actions"><span className="sr-only">{messages.selectItem}</span></th></tr></thead>
              <tbody>
                {issues.map((issue) => (
                  <tr key={issue.id}>
                    <td><strong>{issue.issueDate}</strong></td>
                    <td>{issue.versions.length}/3</td>
                    <td><IssueStatus status={issue.status} label={bulletinStatusLabel(issue.status, messages)} /></td>
                    <td className="data-table-actions"><Link className="table-edit-action" to={`/content/bulletins/${issue.id}`} aria-label={formatMessage(messages.viewBulletin, { date: issue.issueDate })}>{messages.selectItem}</Link></td>
                  </tr>
                ))}
                {!isLoading && issues.length === 0 ? <tr><td className="empty-table-cell" colSpan={4}>{messages.createFirstIssue}</td></tr> : null}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={Math.max(1, Math.ceil(total / pageSize))} onPageChange={(nextPage) => updateSearchParams({ page: nextPage })} labels={{ previous: messages.previous, next: messages.next }} />
        </Card.Content>
      </Card>

      <Modal isOpen={isCreateOpen} onOpenChange={setCreateOpen}>
        <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
          <Modal.Header><Modal.Heading>{messages.createWeeklyTitle}</Modal.Heading></Modal.Header>
          <Form onSubmit={(event) => void createIssue(event)}>
            <Modal.Body className="modal-form-grid"><TextField isRequired value={issueDate} onChange={setIssueDate}><Label>{messages.issueDate}</Label><Input autoFocus type="date" /></TextField></Modal.Body>
            <Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary">{messages.cancel}</Button><Button type="submit" isPending={isSaving}>{messages.create}</Button></Modal.Footer>
          </Form>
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
function setOptionalParam(params: URLSearchParams, key: string, value: string) { if (value) params.set(key, value); else params.delete(key) }
function IssueStatus({ status, label }: { status: BulletinStatus; label: string }) {
  const tone = status === 'published' ? 'success' : status === 'publishing' || status === 'unpublishing' ? 'warning' : status === 'unpublished' || status === 'unpublish_failed' ? 'danger' : 'neutral'
  return <StatusBadge tone={tone}>{label}</StatusBadge>
}
function bulletinStatusLabel(status: BulletinStatus, messages: ReturnType<typeof useLocale>['messages']) {
  return { draft: messages.draftStatus, publishing: messages.publishingStatus, published: messages.publishedStatus, unpublishing: messages.unpublishingStatus, unpublish_failed: messages.unpublishFailedStatus, unpublished: messages.unpublishedStatus, archived: messages.archivedStatus }[status]
}
function isAbortError(error: unknown) { return error instanceof DOMException && error.name === 'AbortError' }
function formatMessage(template: string, values: Record<string, string>) { return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template) }
